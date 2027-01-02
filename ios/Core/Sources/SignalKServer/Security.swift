#if canImport(Darwin)
import Foundation
import SignalKCore

/// The requests behind the Security page, and the look at the server that comes before any change to security.
@MainActor struct SecurityRequests {
    /// One request to the boat: its path, how, and what goes with it.
    typealias Ask = @MainActor (_ path: String, _ method: String, _ body: JSON?) async throws -> JSON
    let ask: Ask
    /// Makes sure that the right boat is still at the address, before a password or the admin's token is sent there.
    let confirm: @MainActor () async throws -> Void

    private static let otherAnswer = ServerError(status: nil, message: "The server answered with something else.")

    init(confirm: @escaping @MainActor () async throws -> Void = {}, ask: @escaping Ask) { (self.confirm, self.ask) = (confirm, ask) }
    init(_ link: Connection) { self.init { path, method, body in try await link.json(path, method: method, body: body) } }

    func people() async throws -> People {
        guard let users = BoatUser.all(try await ask("/skServer/security/users", "GET", nil)) else { throw Self.otherAnswer }
        return People(users: users, isTurningOff: users.isEmpty ? try await hasBackup() == true : false)
    }

    /// Whether the server kept the users and devices from before security was disabled. Nothing from one older than 2.25,
    /// which has no such address and can't disable security either.
    func hasBackup() async throws -> Bool? {
        do {
            guard let hasBackup = try await ask("/skServer/security/hasBackup", "GET", nil)["hasBackup"]?.bool else { throw Self.otherAnswer }
            return hasBackup
        } catch let error as ServerError where error.status == 404 { return nil }
    }

    /// - Parameter me: The user name of who is signed in.
    func security(isOpen: Bool, me: String?) async throws -> BoatSecurity {
        if isOpen {
            let login = try await ask("/skServer/loginStatus", "GET", nil)
            guard Access.isAnswer(login) else { throw Self.otherAnswer }
            let now = BoatSecurity(login: login, hasBackup: nil)
            return now == .turningOn ? now : BoatSecurity(login: login, hasBackup: try await hasBackup())
        }
        let people = try await people()
        // Asking again could fail, and the page would then offer a change that stops Signal K.
        if people.isTurningOff { return .turningOff }
        let config = try await ask("/skServer/security/config", "GET", nil)
        guard config.object != nil else { throw Self.otherAnswer }
        return BoatSecurity(users: people.users, config: config, hasBackup: try? await hasBackup(), me: me)
    }

    /// A page that was already open may not know that security was disabled, and a change to it then would stop Signal K
    /// from answering anyone.
    @discardableResult func checkStillOn() async throws -> People {
        let people = try await people()
        if people.isTurningOff { throw ServerError(status: nil, message: "Signal K has to restart first.") }
        return people
    }

    func enable(with admin: SecurityAdmin) async throws {
        try await confirm()
        _ = try await ask("/skServer/enableSecurity", "POST", admin.body)
    }

    func disable(as name: String, password: String) async throws {
        // Twice, because the look at the users already carries the admin's token, and takes time.
        try await confirm()
        try await checkStillOn()
        try await confirm()
        _ = try await ask("/skServer/disableSecurity", "POST", .object(["username": .string(name), "password": .string(password)]))
    }
}

extension Session {
    /// What a restart is asked for under.
    private static let securityRestart = "Security"

    private func securityRequests() throws -> (SecurityRequests, Connection) {
        let link = try reachable()
        // A connection that dropped or went to another boat in the meantime takes no change meant for this one.
        let requests = SecurityRequests { [weak self] in
            _ = try await self?.confirmed(at: link.address)
        } ask: { [weak self] path, method, body in
            guard self?.link === link else { throw ServerError(status: nil, message: "Can’t reach the server.") }
            return try await link.json(path, method: method, body: body)
        }
        return (requests, link)
    }

    public func security() async throws -> BoatSecurity {
        let (requests, link) = try securityRequests()
        let now = try await requests.security(isOpen: access?.isOpen == true, me: access?.name)
        // The reply to enabling it can get lost, and then only this tells that a restart is waited for.
        if now == .turningOn { keepHouse(link) { $0.needsRestart(for: Self.securityRestart) } }
        return now
    }

    /// Takes effect when Signal K next starts, which it can't do by itself until then.
    public func enableSecurity(with admin: SecurityAdmin) async throws {
        let (requests, link) = try securityRequests()
        try await requests.enable(with: admin)
        keepHouse(link) { $0.needsRestart(for: Self.securityRestart) }
    }

    /// Takes effect when Signal K restarts. The server asks for the password of whoever is signed in.
    public func disableSecurity(password: String) async throws {
        let (requests, link) = try securityRequests()
        try await requests.disable(as: access?.name ?? "", password: password)
        keepHouse(link) { $0.needsRestart(for: Self.securityRestart) }
    }
}
#endif
