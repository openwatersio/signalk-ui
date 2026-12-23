#if canImport(Darwin)
import Foundation
import SignalKCore

/// An address where Signal K answered, and the boat it belongs to.
public struct Arrival: Sendable, Equatable {
    public let address: String
    /// The boat's own ID, such as vessels.urn:mrn:signalk:uuid:…
    public let vessel: String
}

public enum ReachError: Error, Sendable, Equatable {
    /// Nothing answered, or what did isn't Signal K.
    case unreachable
    /// The device's owner hasn't let this app use the local network.
    case notAllowed
    /// The server vouches for itself, and nobody has said to believe it.
    case unknownCertificate(Certificate, address: String)
    /// It isn't the certificate that was remembered.
    case changedCertificate(Certificate, address: String)
    /// Another boat is at every address that answers.
    case otherBoat
}

/// Finds the boat at one of several addresses, without telling anyone who is asking.
///
/// Many boats use the same address, so one boat's sign-in could go to another. A server names its boat in the first
/// message of the live connection, even to someone it won't let in, so that is read before any token is sent.
///
/// An address with a remembered certificate is always heard first. If its certificate has changed, no plain HTTP address
/// is used in its place, or someone could get around the certificate by blocking it.
///
/// - Parameters:
///   - addresses: The ones to try, best first. All are tried at once.
///   - vessel: The boat to look for, or nothing to take the first that answers.
///   - certificates: The fingerprints remembered, by address.
public func reach(_ addresses: [String], vessel: String? = nil, certificates: [String: String] = [:]) async throws(ReachError) -> Arrival {
    var results: [Int: Result<Arrival, ReachError>] = [:]
    let vouched = addresses.indices.filter { certificates[addresses[$0]] != nil }
    func isAllowed(_ arrival: Arrival) -> Bool {
        if arrival.address.hasPrefix("https:") { return true }
        return vouched.allSatisfy {
            switch results[$0] {
            case nil, .failure(.changedCertificate): false
            default: true
            }
        }
    }
    /// The best address so far, once nothing better can still answer.
    func settled() -> Arrival? {
        for index in addresses.indices {
            guard let result = results[index] else { return nil }
            if case .success(let arrival) = result, vessel == nil || arrival.vessel == vessel {
                return isAllowed(arrival) ? arrival : nil
            }
        }
        return nil
    }
    func best() -> Arrival? {
        addresses.indices.lazy.compactMap { try? results[$0]?.get() }
            .first { (vessel == nil || $0.vessel == vessel) && isAllowed($0) }
    }
    let found = await withTaskGroup(of: (Int, Result<Arrival, ReachError>)?.self) { group -> Arrival? in
        for (index, address) in addresses.enumerated() {
            group.addTask { (index, await probe(address, certificate: certificates[address])) }
        }
        var isHurrying = false
        while let next = await group.next() {
            guard let (index, result) = next else {
                if best() != nil { break }
                continue
            }
            results[index] = result
            if settled() != nil { break }
            // A better address gets a moment more, and then the one that answered will do.
            if best() != nil, !isHurrying {
                isHurrying = true
                group.addTask {
                    try? await Task.sleep(for: .milliseconds(700))
                    return nil
                }
            }
        }
        group.cancelAll()
        return best()
    }
    if let found { return found }
    let failures = addresses.indices.compactMap { index -> ReachError? in
        if case .failure(let error) = results[index] { error } else { nil }
    }
    if let changed = failures.first(where: { if case .changedCertificate = $0 { true } else { false } }) { throw changed }
    if failures.count < results.count { throw .otherBoat }
    // Anything that says more than "no answer" is worth hearing.
    throw failures.first { $0 != .unreachable } ?? .unreachable
}

private func probe(_ address: String, certificate: String?) async -> Result<Arrival, ReachError> {
    let link = Connection(address: address, certificate: certificate)
    do {
        let (data, _) = try await link.fetch("/signalk", within: Connection.patience)
        guard try JSON.parse(data)["endpoints"]?.object != nil else { return .failure(.unreachable) }
        let socket = try link.stream()
        socket.resume()
        defer { socket.cancel(with: .goingAway, reason: nil) }
        let timer = Task {
            try await Task.sleep(for: .seconds(Connection.patience))
            socket.cancel()
        }
        defer { timer.cancel() }
        guard let vessel = try await socket.next()?["self"]?.string else { return .failure(.unreachable) }
        return .success(Arrival(address: address, vessel: vessel))
    } catch {
        if let refused = link.trust.refused {
            return .failure(
                certificate == nil
                    ? .unknownCertificate(refused, address: address) : .changedCertificate(refused, address: address))
        }
        return .failure(isNotAllowed(error) ? .notAllowed : .unreachable)
    }
}

/// The system reports a denied local network as being offline. Only the description of the path says why.
private func isNotAllowed(_ error: any Error) -> Bool {
    let path = (error as NSError).userInfo["_NSURLErrorNWPathKey"]
    return path.map { "\($0)".localizedCaseInsensitiveContains("local network prohibited") } ?? false
}
#endif
