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

    public init(name: String, arrival: Arrival, certificate: String? = nil) {
        id = UUID()
        self.name = name
        vessel = arrival.vessel
        addresses = [arrival.address]
        certificates[arrival.address] = certificate
    }

    /// Reads what an older version of the app saved too, which can lack some of this.
    public init(from decoder: any Decoder) throws {
        let saved = try decoder.container(keyedBy: CodingKeys.self)
        id = try saved.decode(UUID.self, forKey: .id)
        vessel = try saved.decode(String.self, forKey: .vessel)
        addresses = try saved.decode([String].self, forKey: .addresses)
        name = try saved.decodeIfPresent(String.self, forKey: .name) ?? "Boat"
        isRenamed = try saved.decodeIfPresent(Bool.self, forKey: .isRenamed) ?? false
        certificates = try saved.decodeIfPresent([String: String].self, forKey: .certificates) ?? [:]
        asked = try? saved.decodeIfPresent(AskedAccess.self, forKey: .asked)
    }

    /// The servers in what was saved. One that can't be read is left out, and doesn't take the others with it.
    ///
    /// - Returns: The servers, and whether that is every one there was.
    public static func all(in saved: Data) -> (servers: [SavedServer], isWhole: Bool) {
        struct Entry: Decodable {
            let server: SavedServer?
            init(from decoder: any Decoder) { server = try? SavedServer(from: decoder) }
        }
        guard let entries = try? JSONDecoder().decode([Entry].self, from: saved) else { return ([], false) }
        let servers = entries.compactMap(\.server)
        return (servers, servers.count == entries.count)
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
