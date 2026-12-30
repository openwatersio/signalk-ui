#if canImport(Darwin)
import Foundation
import SignalKCore

/// Who can sign in to a boat, as its server has them now.
public struct People: Sendable, Equatable {
    public let users: [BoatUser]
    /// Security was disabled and Signal K has yet to restart. The server says so only by having put its users away, and a
    /// change to them now would stop it from answering anyone.
    public let isTurningOff: Bool
}

/// The users and devices an admin lets in. Nothing is kept here: a page reads them, and reads them again after a change.
extension Session {
    private static let security = "/skServer/security"
    private static let otherAnswer = ServerError(status: nil, message: "The server answered with something else.")

    private func reached() throws -> Connection {
        guard let link else { throw ServerError(status: nil, message: "Can’t reach the server.") }
        return link
    }

    public func people() async throws -> People { try await people(on: reached()) }

    private func people(on link: Connection) async throws -> People {
        guard let users = BoatUser.all(try await link.json("\(Self.security)/users")) else { throw Self.otherAnswer }
        guard users.isEmpty else { return People(users: users, isTurningOff: false) }
        // A server older than 2.25 has no such address, and can't disable security either.
        do {
            return People(users: users, isTurningOff: try await link.json("\(Self.security)/hasBackup")["hasBackup"]?.bool == true)
        } catch let error as ServerError where error.status == 404 {
            return People(users: users, isTurningOff: false)
        }
    }

    public func accessDevices() async throws -> [AccessDevice] {
        guard let devices = AccessDevice.all(try await reached().json("\(Self.security)/devices")) else { throw Self.otherAnswer }
        return devices
    }

    public func add(user name: String, password: String, permission: Permission) async throws {
        try await change("users/\(name.asPathPart)", "POST", ["password": .string(password), "type": .string(permission.rawValue)])
    }

    /// - Parameters:
    ///   - permission: What they may do from now on. Without one, it stays as the server has it, whatever someone else made it since.
    ///   - password: Their new one. Without one, theirs stays as it is.
    public func save(user name: String, permission: Permission?, password: String?) async throws {
        let password = password.flatMap { $0.isEmpty ? nil : $0 }
        guard permission != nil || password != nil else { return }
        var body: JSON.Object = [:]
        if let permission { body["type"] = .string(permission.rawValue) }
        if let password { body["password"] = .string(password) }
        try await change("users/\(name.asPathPart)", "PUT", body, keeping: permission == nil || permission == .admin ? nil : name)
    }

    public func remove(user name: String) async throws { try await change("users/\(name.asPathPart)", "DELETE", keeping: name) }

    /// - Parameters:
    ///   - permission: What it may do from now on. Without one, it stays as the server has it.
    ///   - name: What an admin calls it. Without one, it stays as the server has it.
    public func save(device id: String, permission: Permission?, name: String?) async throws {
        let name = name.flatMap { $0.isEmpty ? nil : $0 }
        guard permission != nil || name != nil else { return }
        var body: JSON.Object = [:]
        if let permission { body["permissions"] = .string(permission.rawValue) }
        if let name { body["description"] = .string(name) }
        try await change("devices/\(id.asPathPart)", "PUT", body)
    }

    public func remove(device id: String) async throws { try await change("devices/\(id.asPathPart)", "DELETE") }

    /// Asks the server how it stands right before each change, since a page that was already open may not know that security
    /// was disabled, or that the admins have changed. The server answers a change in plain text.
    ///
    /// - Parameter name: The user who is about to be removed or to lose admin, which the server allows of its last admin too.
    private func change(_ path: String, _ method: String, _ body: JSON.Object? = nil, keeping name: String? = nil) async throws {
        let link = try reached()
        let people = try await people(on: link)
        if people.isTurningOff { throw ServerError(status: nil, message: "Signal K has to restart first.") }
        if let why = people.users.first(where: { $0.id == name })?.whyKeep(among: people.users, me: access?.name) {
            throw ServerError(status: nil, message: why)
        }
        // A connection that dropped or went to another boat in the meantime takes no change meant for this one.
        guard self.link === link else { throw ServerError(status: nil, message: "Can’t reach the server.") }
        _ = try await link.data("\(Self.security)/\(path)", method: method, body: body.map(JSON.object))
    }
}

private extension String {
    /// Itself as one part of an address, whatever it holds.
    var asPathPart: String { addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? self }
}
#endif
