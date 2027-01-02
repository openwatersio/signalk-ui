#if canImport(Darwin)
import SignalKCore

extension Session {
    /// Has a plugin answer for the past, for everyone on the boat.
    public func choose(historyProvider id: String) async throws {
        let link = try reachable()
        let before = housekeeping.historyProviders
        let answer = try await link.json("/signalk/v2/api/history/_providers/_default/\(id.asPathPart)", method: "POST")
        guard answer.object != nil else { throw ServerError(status: nil, message: "The server answered with something else.") }
        // The server also says so in an event, which can be a moment behind, and then the old choice would show again.
        keepHouse(link) { if $0.historyProviders == before { $0.chose(historyProvider: id) } }
    }
}
#endif
