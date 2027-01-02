#if canImport(Darwin)
import SignalKCore

extension Session {
    /// Has a plugin answer for the past, for everyone on the boat.
    public func choose(historyProvider id: String) async throws {
        let link = try reachable()
        let events = housekeeping.historyEvents
        let answer = try await link.json("/signalk/v2/api/history/_providers/_default/\(id.asPathPart)", method: "POST")
        guard answer["state"]?.string == "COMPLETED" else { throw ServerError(status: nil, message: "The server answered with something else.") }
        keepHouse(link) { $0.chose(historyProvider: id, after: events) }
    }
}
#endif
