import Foundation
import SignalKCore

/// An address where Signal K answered, and the boat it belongs to.
public struct Arrival: Sendable, Equatable {
    public let address: String
    /// The boat's own ID, such as vessels.urn:mrn:signalk:uuid:…
    public let vessel: String
}

/// A server as this device remembers it. Tokens are secrets, and kept apart.
public struct SavedServer: Codable, Sendable, Equatable, Identifiable {
    public let id: UUID
    /// What it's called here: the boat's name, or what someone called it instead.
    public var name: String
    public var isRenamed = false
    /// The boat's own ID, which tells it from another boat at the same address.
    public var vessel: String
    /// Where it has answered. The one that answered last is first.
    public var addresses: [String]
    /// Fingerprints of the certificates someone chose to believe, by address.
    public var certificates: [String: String] = [:]
    /// Access this device has asked for and not heard about.
    public var asked: AskedAccess?
    /// Someone has signed in here and not signed out since, whatever became of the sign-in.
    public var hasSignedIn = false

    /// The app came with it, so it isn't anyone's own boat.
    public private(set) var isDemo = false
    /// The problems someone dismissed here, for a server with security off, which keeps nothing for apps.
    public var dismissed: Set<String> = []
    /// The dashboards someone arranged here who can't save them on the server, as the web keeps them in the browser.
    public var dashboards: String?
    /// What someone chose here to have behind Home, kept for the same reason.
    public var background: String?

    public init(name: String, arrival: Arrival, certificate: String? = nil) {
        id = UUID()
        self.name = name
        vessel = arrival.vessel
        addresses = [arrival.address]
        certificates[arrival.address] = certificate
    }

    /// The Signal K project's public server, which a new install starts with. It keeps this name, so nobody takes it for
    /// their own boat.
    public static var demo: SavedServer {
        var demo = SavedServer(name: "Demo boat", arrival: Arrival(address: "https://demo.signalk.org", vessel: "vessels.urn:mrn:imo:mmsi:244999000"))
        demo.isRenamed = true
        demo.isDemo = true
        return demo
    }

    /// Whether the boat that answered is this one. A boat of someone's own can have the demo's ID, and its alarms matter.
    public func matches(_ arrival: Arrival) -> Bool {
        vessel == arrival.vessel && (!isDemo || addresses.contains(arrival.address))
    }

    /// Reads what an older version of the app saved too, which can lack some of this.
    public init(from decoder: any Decoder) throws {
        let saved = try decoder.container(keyedBy: CodingKeys.self)
        id = try saved.decode(UUID.self, forKey: .id)
        vessel = try saved.decode(String.self, forKey: .vessel)
        addresses = try saved.decode([String].self, forKey: .addresses)
        name = try saved.decodeIfPresent(String.self, forKey: .name) ?? "Boat"
        isRenamed = try saved.decodeIfPresent(Bool.self, forKey: .isRenamed) ?? false
        isDemo = try saved.decodeIfPresent(Bool.self, forKey: .isDemo) ?? false
        hasSignedIn = try saved.decodeIfPresent(Bool.self, forKey: .hasSignedIn) ?? false
        certificates = try saved.decodeIfPresent([String: String].self, forKey: .certificates) ?? [:]
        dismissed = try saved.decodeIfPresent(Set<String>.self, forKey: .dismissed) ?? []
        dashboards = try saved.decodeIfPresent(String.self, forKey: .dashboards)
        background = try saved.decodeIfPresent(String.self, forKey: .background)
        asked = try? saved.decodeIfPresent(AskedAccess.self, forKey: .asked)
    }

    /// The servers in what was saved, and each entry that can't be read. One of those can come from a newer version of the
    /// app, so it's kept for that version, and doesn't take the others with it.
    public static func all(in saved: Data) -> (servers: [SavedServer], unread: [Data]) {
        var servers: [SavedServer] = []
        var unread: [Data] = []
        for entry in (try? JSONSerialization.jsonObject(with: saved)) as? [Any] ?? [] {
            guard let data = try? JSONSerialization.data(withJSONObject: entry, options: .fragmentsAllowed) else { continue }
            if let server = try? JSONDecoder().decode(SavedServer.self, from: data) { servers.append(server) } else { unread.append(data) }
        }
        return (servers, unread)
    }

    /// What to save: the servers, and the entries that couldn't be read as they were.
    public static func data(for servers: [SavedServer], unread: [Data]) -> Data {
        let entries = servers.compactMap { try? JSONEncoder().encode($0) } + unread
        return Data("[".utf8) + entries.joined(separator: Data(",".utf8)) + Data("]".utf8)
    }

    /// Puts an address first, and says whether it could. A host is reached one way: https takes the place of plain HTTP
    /// there, and never the other way around, since a bare name typed in tries plain HTTP first.
    @discardableResult
    public mutating func add(_ address: String, certificate: String? = nil) -> Bool {
        let url = URL(string: address)
        let others = addresses.filter {
            guard let other = URL(string: $0) else { return false }
            return other.host() == url?.host() && other.scheme != url?.scheme
        }
        if !others.isEmpty, url?.scheme != "https" { return false }
        for other in others {
            addresses.removeAll { $0 == other }
            certificates[other] = nil
            if asked?.address == other { asked = nil }
        }
        addresses.removeAll { $0 == address }
        addresses.insert(address, at: 0)
        if let certificate { certificates[address] = certificate }
        return true
    }
}

public struct AskedAccess: Codable, Sendable, Equatable {
    /// Where it was asked, and the only place an answer is taken from.
    let address: String
    /// Where the server says how it stands.
    let href: String
    /// What an admin sees the request as.
    public let device: String
}

/// Where tokens are kept, one for each address someone signed in at. A boat announces its ID to everyone nearby, so a new
/// address with the same ID could be anyone's, and it never gets a token that came from somewhere else.
public protocol Secrets: Sendable {
    func token(for server: UUID, at address: String) -> String?
    func setToken(_ token: String?, for server: UUID, at address: String)
    /// Forgets the tokens of every address.
    func forget(_ server: UUID)
}
