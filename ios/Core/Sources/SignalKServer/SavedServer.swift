#if canImport(Darwin)
import Foundation
import SignalKCore

/// A server as this device remembers it. The token is a secret, and kept apart.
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
    /// The addresses where someone signed in, and the only ones the token is sent to. A boat announces its ID to everyone
    /// nearby, so a new address with the same ID could be anyone's.
    public var signedInAt: Set<String> = []
    /// Access this device has asked for and not heard about.
    public var asked: AskedAccess?

    public init(name: String, arrival: Arrival, certificate: String? = nil) {
        id = UUID()
        self.name = name
        vessel = arrival.vessel
        addresses = [arrival.address]
        certificates[arrival.address] = certificate
    }

    public mutating func add(_ address: String, certificate: String? = nil) {
        addresses.removeAll { $0 == address }
        addresses.insert(address, at: 0)
        if let certificate { certificates[address] = certificate }
    }
}

public struct AskedAccess: Codable, Sendable, Equatable {
    /// Where the server says how it stands.
    let href: String
    /// What an admin sees the request as.
    public let device: String
}

/// Where tokens are kept.
public protocol Secrets: Sendable {
    func token(for server: UUID) -> String?
    func setToken(_ token: String?, for server: UUID)
}
#endif
