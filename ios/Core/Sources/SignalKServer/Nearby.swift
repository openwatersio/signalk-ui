#if canImport(Darwin)
import Foundation
import Network
import Observation
import SignalKCore
import dnssd

/// Boats that announce themselves on this network.
@MainActor @Observable
public final class Nearby {
    public struct Boat: Identifiable, Sendable, Equatable {
        public let id: String
        public let name: String
        /// The boat's own ID, when it is announced.
        public let vessel: String?
        let service: Service
        /// Where it is, once it has been looked up.
        public internal(set) var address: String?
    }

    struct Service: Sendable, Equatable {
        let name: String
        let type: String
        let domain: String
    }

    public private(set) var boats: [Boat] = []
    /// The device's owner hasn't let this app use the local network.
    public private(set) var isNotAllowed = false

    @ObservationIgnored private var browsers: [NWBrowser] = []
    @ObservationIgnored private var found: [String: [Boat]] = [:]
    @ObservationIgnored private var lookups: [String: (service: Service, task: Task<Void, Never>)] = [:]

    public init() {}

    public func start() {
        guard browsers.isEmpty else { return }
        browsers = ["_signalk-https._tcp", "_signalk-http._tcp"].map { type in
            let browser = NWBrowser(for: .bonjourWithTXTRecord(type: type, domain: nil), using: .tcp)
            browser.browseResultsChangedHandler = { [weak self] results, _ in
                let boats = results.compactMap(Self.boat)
                Task { @MainActor in self?.take(boats, from: type) }
            }
            browser.stateUpdateHandler = { [weak self] state in
                let isDenied =
                    switch state {
                    case .waiting(.dns(let code)), .failed(.dns(let code)): code == kDNSServiceErr_PolicyDenied
                    default: false
                    }
                Task { @MainActor in self?.isNotAllowed = isDenied }
            }
            browser.start(queue: .main)
            return browser
        }
    }

    public func stop() {
        browsers.forEach { $0.cancel() }
        browsers = []
        found = [:]
        lookups.values.forEach { $0.task.cancel() }
        lookups = [:]
        boats = []
    }

    /// A server that offers both is listed once.
    private func take(_ boats: [Boat], from type: String) {
        guard !browsers.isEmpty else { return }
        found[type] = boats
        let known = Dictionary(self.boats.map { ($0.id, $0) }) { first, _ in first }
        var seen: Set<String> = []
        self.boats = ["_signalk-https._tcp", "_signalk-http._tcp"].flatMap { found[$0] ?? [] }
            .filter { seen.insert($0.id).inserted }
            .sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
            .map { boat in
                var boat = boat
                if let last = known[boat.id], last.service == boat.service { boat.address = last.address }
                return boat
            }
        for id in lookups.keys where !seen.contains(id) { lookups.removeValue(forKey: id)?.task.cancel() }
        // Every boat that comes or goes ends up here, so one that didn't answer isn't asked again.
        for boat in self.boats where boat.address == nil && lookups[boat.id]?.service != boat.service { lookUp(boat) }
    }

    private func lookUp(_ boat: Boat) {
        lookups[boat.id]?.task.cancel()
        let task = Task {
            let address = await Self.address(of: boat)
            guard !Task.isCancelled, let index = boats.firstIndex(where: { $0.id == boat.id && $0.service == boat.service }) else { return }
            boats[index].address = address
        }
        lookups[boat.id] = (boat.service, task)
    }

    /// The boat an announcement is for, as the server names it on the live connection. A server with no id of its own
    /// announces none.
    nonisolated static func vessel(announced text: [String: String]) -> String? {
        guard let id = text["self"], !id.isEmpty else { return nil }
        return id.hasPrefix("vessels.") ? id : "vessels.\(id)"
    }

    private nonisolated static func boat(_ result: NWBrowser.Result) -> Boat? {
        guard case .service(let name, let type, let domain, _) = result.endpoint else { return nil }
        var text: [String: String] = [:]
        if case .bonjour(let record) = result.metadata { text = record.dictionary }
        let vessel = vessel(announced: text)
        return Boat(
            id: vessel ?? name, name: text["vname"].flatMap { $0.isEmpty ? nil : $0 } ?? name, vessel: vessel,
            service: Service(name: name, type: type, domain: domain))
    }

    /// Where a boat is, by name, since its number can change every time the network starts. A name that can't be written in
    /// an address, such as one with a space in it, gives way to the number.
    public nonisolated static func address(of boat: Boat) async -> String? {
        guard let found = await resolve(boat.service) else { return nil }
        let isSecure = boat.service.type.hasPrefix("_signalk-https")
        let name = String(found.host.lowercased().trimmingSuffix(while: { $0 == "." }))
        if let address = address(isSecure: isSecure, host: name, port: found.port) { return address }
        return await first { reference, context in
            // On the network the boat answered from: another may have a host of the same name.
            DNSServiceGetAddrInfo(
                reference, 0, found.network, DNSServiceProtocol(kDNSServiceProtocol_IPv4), found.host,
                { _, flags, _, error, _, address, _, context in
                    guard error == kDNSServiceErr_NoError, flags & kDNSServiceFlagsAdd != 0, let address, let context else { return }
                    var text = [CChar](repeating: 0, count: Int(NI_MAXHOST))
                    guard getnameinfo(address, socklen_t(address.pointee.sa_len), &text, socklen_t(text.count), nil, 0, NI_NUMERICHOST) == 0
                    else { return }
                    Unmanaged<Box<String>>.fromOpaque(context).takeUnretainedValue().continuation.yield(String(cString: text))
                }, context)
        } where: { (number: String) in
            address(isSecure: isSecure, host: number, port: found.port)
        }
    }

    /// By the same rules as an address someone types, so one that can't be used isn't tried. Those rules read what follows
    /// a `/`, `?` or `#` as no part of the host, so the address has to come back whole.
    nonisolated static func address(isSecure: Bool, host: String, port: Int) -> String? {
        let scheme = isSecure ? "https" : "http"
        let whole = "\(scheme)://\(host)" + (port == (isSecure ? 443 : 80) ? "" : ":\(port)")
        guard case .tries(let tries) = Address("\(scheme)://\(host):\(port)"), tries == [whole] else { return nil }
        return whole
    }

    /// A service's host, written as DNS writes it, its port, and the network it answered from.
    private nonisolated static func resolve(_ service: Service) async -> Found? {
        await first { reference, context in
            DNSServiceResolve(
                reference, 0, 0, service.name, service.type, service.domain,
                { _, _, network, error, _, host, port, _, _, context in
                    guard error == kDNSServiceErr_NoError, let host, let context else { return }
                    Unmanaged<Box<Found>>.fromOpaque(context).takeUnretainedValue().continuation
                        .yield(Found(host: String(cString: host), port: Int(UInt16(bigEndian: port)), network: network))
                }, context)
        } where: { (found: Found) in found }
    }

    private struct Found: Sendable {
        let host: String
        let port: Int
        let network: UInt32
    }

    /// The first answer of use to a question put to the system's DNS, or nothing when none comes in time.
    private nonisolated static func first<Answer: Sendable, Result>(
        _ ask: (UnsafeMutablePointer<DNSServiceRef?>, UnsafeMutableRawPointer) -> DNSServiceErrorType,
        where use: (Answer) -> Result?
    ) async -> Result? {
        let answers = AsyncStream<Answer> { continuation in
            let box = Unmanaged.passRetained(Box(continuation))
            var reference: DNSServiceRef?
            let error = ask(&reference, box.toOpaque())
            guard error == kDNSServiceErr_NoError, let reference else {
                box.release()
                continuation.finish()
                return
            }
            let queue = DispatchQueue(label: "resolve")
            DNSServiceSetDispatchQueue(reference, queue)
            nonisolated(unsafe) let ending = (reference, box)
            continuation.onTermination = { _ in
                queue.async {
                    DNSServiceRefDeallocate(ending.0)
                    ending.1.release()
                }
            }
            queue.asyncAfter(deadline: .now() + Connection.patience) { continuation.finish() }
        }
        for await answer in answers { if let result = use(answer) { return result } }
        return nil
    }

    private final class Box<Answer: Sendable>: Sendable {
        let continuation: AsyncStream<Answer>.Continuation
        init(_ continuation: AsyncStream<Answer>.Continuation) { self.continuation = continuation }
    }
}

extension StringProtocol {
    fileprivate func trimmingSuffix(while matches: (Character) -> Bool) -> SubSequence {
        var rest = self[...]
        while let last = rest.last, matches(last) { rest.removeLast() }
        return rest
    }
}
#endif
