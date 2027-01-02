#if canImport(Darwin)
import Foundation
import SignalKCore

/// The requests behind the Security page, and the look at the server that comes before any change to security.
@MainActor struct SecurityRequests {
    /// One request to the boat: its path, how, and what goes with it.
    typealias Ask = @MainActor (_ path: String, _ method: String, _ body: JSON?) async throws -> JSON
    let ask: Ask

    private static let otherAnswer = ServerError(status: nil, message: "The server answered with something else.")

    init(ask: @escaping Ask) { self.ask = ask }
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
        let users = try await people().users
        let config = try await ask("/skServer/security/config", "GET", nil)
        guard config.object != nil else { throw Self.otherAnswer }
        return BoatSecurity(users: users, config: config, hasBackup: try? await hasBackup(), me: me)
    }

    /// A page that was already open may not know that security was disabled, and a change to it then would stop Signal K
    /// from answering anyone.
    @discardableResult func checkStillOn() async throws -> People {
        let people = try await people()
        if people.isTurningOff { throw ServerError(status: nil, message: "Signal K has to restart first.") }
        return people
    }

    func enable(with admin: SecurityAdmin) async throws { _ = try await ask("/skServer/enableSecurity", "POST", admin.body) }

    func disable(as name: String, password: String) async throws {
        try await checkStillOn()
        _ = try await ask("/skServer/disableSecurity", "POST", .object(["username": .string(name), "password": .string(password)]))
    }
}

extension Session {
    private func securityRequests() throws -> (SecurityRequests, Connection) {
        let link = try reachable()
        // A connection that dropped or went to another boat in the meantime takes no change meant for this one.
        let requests = SecurityRequests { [weak self] path, method, body in
            guard self?.link === link else { throw ServerError(status: nil, message: "Can’t reach the server.") }
            return try await link.json(path, method: method, body: body)
        }
        return (requests, link)
    }

    public func security() async throws -> BoatSecurity {
        try await securityRequests().0.security(isOpen: access?.isOpen == true, me: access?.name)
    }

    /// Takes effect when Signal K next starts, which it can't do by itself until then.
    public func enableSecurity(with admin: SecurityAdmin) async throws {
        let (requests, link) = try securityRequests()
        try await requests.enable(with: admin)
        keepHouse(link) { $0.needsRestart(for: "Security") }
    }

    /// Takes effect when Signal K restarts. The server asks for the password of whoever is signed in.
    public func disableSecurity(password: String) async throws {
        let (requests, link) = try securityRequests()
        try await requests.disable(as: access?.name ?? "", password: password)
        keepHouse(link) { $0.needsRestart(for: "Security") }
    }
}
#endif
