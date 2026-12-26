import Foundation

/// What someone may do on the boat, as an admin gives it.
public enum Permission: String, Sendable, CaseIterable {
    case admin, readwrite, readonly

    public var title: String {
        switch self {
        case .admin: "Admin"
        case .readwrite: "Read and write"
        case .readonly: "Read only"
        }
    }

    /// What it allows, in a sentence.
    public var line: String {
        switch self {
        case .admin: "Can change everything, including settings and plugins"
        case .readwrite: "Can see the boat’s data and change it, such as steering"
        case .readonly: "Can see the boat’s data"
        }
    }
}

/// How long a device that is let in stays in.
public enum Expiration: String, Sendable, CaseIterable {
    case never = "NEVER"
    case day = "1d"
    case week = "7d"
    case month = "30d"
    case year = "1y"

    public var title: String {
        switch self {
        case .never: "Never expires"
        case .day: "Expires after a day"
        case .week: "Expires after a week"
        case .month: "Expires after 30 days"
        case .year: "Expires after a year"
        }
    }
}

/// Someone or something asking an admin for access. A person's comes with their password, which isn't kept.
public struct AccessRequest: Sendable, Hashable, Identifiable {
    /// Tells it from every other one, also from an earlier one by the same device.
    public let id: String
    /// Who or what it's from, which is where the answer goes.
    public let identifier: String
    /// A person asks for an account, and a device for access.
    public let isPerson: Bool
    /// The permission a device named, if it did.
    public let wanted: Permission?
    /// What it gets unless an admin chooses something else.
    public let permission: Permission
    public let date: String?
    private let description: String?
    private let address: String?

    /// Reads one, or nothing when it says neither who asks nor which one it is.
    public init?(_ json: JSON) {
        guard let id = json["requestId"]?.string, let identifier = json["accessIdentifier"]?.string else { return nil }
        self.id = id
        self.identifier = identifier
        let asked = json["clientRequest"]?["accessRequest"]
        // The server takes one that gives both for a device, whatever it calls itself.
        isPerson = asked?["clientId"]?.string?.isEmpty != false && asked?["userId"]?.string?.isEmpty == false
        let given = json["permissions"]?.string.flatMap(Permission.init)
        wanted = json["requestedPermissions"]?.bool == true ? given : nil
        permission = given ?? .readonly
        date = json["date"]?.string
        // A device can describe itself with anything, and the server passes it on unchecked.
        let said = json["accessDescription"]?.string?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        description = said.isEmpty ? nil : said
        address = json["ip"]?.string.flatMap { $0.isEmpty ? nil : $0.hasPrefix("::ffff:") ? String($0.dropFirst(7)) : $0 }
    }

    /// Whether a path is where the server says that one was made or answered.
    public static func isAbout(_ path: String) -> Bool { path.hasPrefix("notifications.security.accessRequest.") }

    /// Everything a list has that can be answered, or nothing for something that isn't one.
    public static func all(_ json: JSON) -> [AccessRequest]? { json.array?.compactMap(AccessRequest.init) }

    /// How many in a list have a name, also those too broken to show, since the server can still pick one of them.
    public static func count(named identifier: String, in json: JSON) -> Int {
        json.array?.count { $0["accessIdentifier"]?.string == identifier } ?? 0
    }

    /// "Galley tablet wants access", or "anna wants an account".
    public var title: String { isPerson ? "\(identifier) wants an account" : "\(description ?? identifier) wants access" }

    /// Where it came from, to tell one device from another that says the same.
    public var origin: String { [address.map { "From \($0)" }, isPerson ? nil : identifier].compactMap(\.self).joined(separator: " · ") }
}
