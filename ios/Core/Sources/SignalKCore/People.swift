import Foundation

extension Permission {
    /// What to call a permission by the server's word for it, which is shown as it is when it is one this app doesn't know.
    public static func title(of value: String) -> String { Permission(rawValue: value)?.title ?? value }
}

/// Someone who signs in to the boat with a user name and a password.
public struct BoatUser: Sendable, Hashable, Identifiable {
    /// Their user name.
    public let id: String
    /// What they may do, in the server's word.
    public let type: String
    /// Whether they sign in through another site, and so have no password here.
    public let isOIDC: Bool

    public init(id: String, type: String, isOIDC: Bool = false) {
        self.id = id
        self.type = type
        self.isOIDC = isOIDC
    }

    public init?(_ json: JSON) {
        guard let id = json["userId"]?.string else { return nil }
        self.init(id: id, type: json["type"]?.string ?? "", isOIDC: json["isOIDC"]?.bool == true)
    }

    /// Everyone in the server's list by name, or nothing for something that isn't one.
    public static func all(_ json: JSON) -> [BoatUser]? {
        json.array?.compactMap(BoatUser.init).sorted { $0.id.localizedCompare($1.id) == .orderedAscending }
    }

    public var isAdmin: Bool { type == Permission.admin.rawValue }

    /// Their name in the list, which says who is looking at it.
    public func title(me: String?) -> String { id == me ? "\(id) (you)" : id }

    /// Why they can't be removed or lose admin, or nothing when they can. The server allows both, and signing everyone out of
    /// admin can only be undone by editing its files.
    public func whyKeep(among users: [BoatUser], me: String?) -> String? {
        if id == me { return "This is you. Sign in as another admin to change it." }
        if isAdmin, users.count(where: \.isAdmin) == 1 { return "This is the only admin. Make someone else an admin first." }
        return nil
    }

    /// What is wrong with a name for someone new, or nothing. The web UI has its page for adding one at "new".
    public static func problem(withName name: String) -> String? {
        if name.isEmpty { return "Enter a username" }
        if name.lowercased() == "new" || name.contains("/") || name.contains("\\") { return "Use a name other than “new”, without slashes" }
        return nil
    }

    public static func problem(withPassword password: String) -> String? { password.isEmpty ? "Enter a password" : nil }
}

/// A display, app or other server that an admin let in when it asked for access.
public struct AccessDevice: Sendable, Hashable, Identifiable {
    /// What the server knows it by.
    public let id: String
    /// What it may do, in the server's word.
    public let permissions: String
    /// What it calls itself. It can say anything when it asks for access, and the server keeps that unchecked.
    public let description: String?
    /// When its access ends, in seconds since 1970, or nothing when it never does.
    public let expiry: Double?

    public init(id: String, permissions: String, description: String? = nil, expiry: Double? = nil) {
        self.id = id
        self.permissions = permissions
        self.description = description
        self.expiry = expiry
    }

    public init?(_ json: JSON) {
        guard let id = json["clientId"]?.string else { return nil }
        self.init(id: id, permissions: json["permissions"]?.string ?? "", description: json["description"]?.string, expiry: json["tokenExpiry"]?.number)
    }

    /// Every device in the server's list by name, or nothing for something that isn't one.
    public static func all(_ json: JSON) -> [AccessDevice]? {
        json.array?.compactMap(AccessDevice.init).sorted { $0.name.localizedCompare($1.name) == .orderedAscending }
    }

    public var name: String {
        let said = description?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return said.isEmpty ? id : said
    }

    /// When its access ends, or ended.
    public func accessUntil(now: Date = Date()) -> String {
        guard let expiry, expiry != 0 else { return "Never expires" }
        let date = Date(timeIntervalSince1970: expiry)
        let text = date.formatted(date: .abbreviated, time: .omitted)
        return date < now ? "Expired \(text)" : "Expires \(text)"
    }

    /// What it may do and for how long, under its name in the list.
    public func line(now: Date = Date()) -> String { "\(Permission.title(of: permissions)) · \(accessUntil(now: now))" }
}
