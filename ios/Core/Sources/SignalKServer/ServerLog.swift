#if canImport(Darwin)
import Foundation
import SignalKCore

/// What Signal K logs. Nothing is kept here: a page hears it while it is open.
extension Session {
    private static let settingsPath = "/skServer/settings"

    /// Tells what the server logs and which parts log more, until the task is cancelled or the connection ends.
    ///
    /// The server says both only on a stream of its own kind, so one is open while a page shows them. With `lines` it starts
    /// with the lines the server still has, after `.cleared` once the server first says anything: what a page has from the
    /// connection before stays until this one has taken its place.
    public func hearServerLog(lines: Bool, _ hear: (ServerLog.Event) -> Void) async throws {
        let socket = try reachable().stream("sendCachedValues=false&serverevents=all")
        socket.resume()
        let checking = Task { try await keepAlive(socket) }
        defer {
            checking.cancel()
            socket.cancel(with: .goingAway, reason: nil)
        }
        if lines {
            let ask = JSON.object(["context": "vessels.self", "subscribe": .array([.object(["path": "log"])])])
            try await socket.send(.string(ask.text))
        }
        var isOpen = false
        try await withTaskCancellationHandler {
            while !Task.isCancelled {
                guard let message = try await socket.next() else { continue }
                if lines, !isOpen { hear(.cleared) }
                isOpen = true
                if let event = ServerLog.Event(message) { hear(event) }
            }
        } onCancel: { socket.cancel(with: .goingAway, reason: nil) }
    }

    /// Every part of Signal K that can log more.
    public func debugParts() async throws -> [String] {
        guard let parts = try await reachable().json("/skServer/debugKeys").array else {
            throw ServerError(status: nil, message: "The server answered with something else.")
        }
        return parts.compactMap(\.string)
    }

    /// Replaces the whole list. The server answers on its stream.
    public func setDebug(_ body: JSON) async throws { _ = try await reachable().data("/skServer/debug", method: "POST", body: body) }

    public func rememberDebug(_ remembers: Bool) async throws {
        _ = try await reachable().data("/skServer/rememberDebug", method: "POST", body: .object(["value": .bool(remembers)]))
    }

    public func clearServerLog() async throws { _ = try await reachable().data("/skServer/log", method: "DELETE") }

    /// Whether each request from a page or app is logged. It is unless someone turned it off.
    public func logsRequests() async throws -> Bool {
        let settings = try await reachable().json(Self.settingsPath)
        guard settings.object != nil else { throw ServerError(status: nil, message: "The server answered with something else.") }
        return settings["options"]?["accessLogging"]?.bool != false
    }

    /// Takes effect when Signal K restarts.
    public func logRequests(_ logs: Bool) async throws {
        let link = try reachable()
        _ = try await link.data(Self.settingsPath, method: "PUT", body: .object(["options": .object(["accessLogging": .bool(logs)])]))
        keepHouse(link) { $0.needsRestart(for: "Server log") }
    }
}
#endif
