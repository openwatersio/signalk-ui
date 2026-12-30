#if canImport(Darwin)
import Foundation
import SignalKCore

/// How instruments reach Signal K, and the devices behind each way.
public struct Connections: Sendable {
    public internal(set) var list: Loading<[BoatConnection]> = .waiting
    public internal(set) var sources = Sources()
    /// How many updates come in over each connection every second, by its ID. Said while someone can see it.
    public internal(set) var rates: [String: Double] = [:]

    mutating func hear(statistics: JSON?) {
        guard let all = statistics?["providerStatistics"]?.object else { return }
        let heard = Dictionary(all.entries.compactMap { id, one in one["deltaRate"]?.number.map { (id, $0) } }) { $1 }
        if heard != rates { rates = heard }
    }
}

extension Session {
    private static let connectionsPath = "/skServer/providers"
    private static let namesPath = "/skServer/sourceAliases"
    private static let somethingElse = ServerError(status: nil, message: "The server answered with something else.")

    /// How a connection is doing.
    public func health(of connection: BoatConnection) -> BoatConnection.Health {
        housekeeping.health(of: connection, rate: connections.rates[connection.id])
    }

    /// Reads the connections, and what their devices are called.
    public func loadConnections() async {
        guard let link, access?.isAdmin == true else { return }
        async let names: Void = readSourceNames(link)
        async let tree = link.json("/signalk/v1/api/sources")
        await readConnections(link)
        await names
        if let tree = try? await tree, tree.object != nil, self.link === link { connections.sources.tree = tree }
    }

    private func readConnections(_ link: Connection) async {
        connectionReads += 1
        let read = connectionReads
        do {
            let list = try await Self.connections(on: link)
            if read == connectionReads, self.link === link { connections.list = .loaded(list) }
        } catch is CancellationError {
        } catch {
            guard read == connectionReads, self.link === link, connections.list.value == nil else { return }
            connections.list = .failed((error as? ServerError)?.message ?? "Can’t reach the server.")
        }
    }

    private static func connections(on link: Connection) async throws -> [BoatConnection] {
        guard let list = try await link.json(connectionsPath).array else { throw somethingElse }
        return list.compactMap(BoatConnection.init)
    }

    /// Enables or disables a connection, and leaves the rest of it as it is by now.
    public func setEnabled(_ isEnabled: Bool, connection id: String) async throws {
        try await changeConnections { link in
            // A save replaces the whole connection, and someone else can have changed it since the list was read.
            let now = try await Self.connections(on: link).first { $0.id == id }
            guard let now, now.isEditable else { throw ServerError(status: nil, message: "The connection has changed.") }
            guard self.link === link else { throw CancellationError() }
            let next = now.enabled(isEnabled)
            _ = try await link.json("\(Self.connectionsPath)/\(id.asPathPart)", method: "PUT", body: next.saved)
            return { $0.map { $0.id == id ? next : $0 } }
        }
    }

    public func removeConnection(_ id: String) async throws {
        try await changeConnections { link in
            _ = try await link.json("\(Self.connectionsPath)/\(id.asPathPart)", method: "DELETE")
            return { $0.filter { $0.id != id } }
        }
    }

    /// The change shows even if reading the list again fails, and the list is read again even if the change does.
    private func changeConnections(_ save: (Connection) async throws -> ([BoatConnection]) -> [BoatConnection]) async throws {
        let link = try reachable()
        let result: Result<([BoatConnection]) -> [BoatConnection], any Error>
        do { result = .success(try await save(link)) } catch { result = .failure(error) }
        guard self.link === link else { return _ = try result.get() }
        if case .success(let change) = result, let list = connections.list.value { connections.list = .loaded(change(list)) }
        await readConnections(link)
        _ = try result.get()
    }

    private func readSourceNames(_ link: Connection) async {
        sourceNameReads += 1
        let read = sourceNameReads
        guard let names = try? await link.json(Self.namesPath).object, read == sourceNameReads, self.link === link else { return }
        connections.sources.names = Self.words(in: names)
    }

    /// Names a device for everyone. An empty name goes back to the one Signal K gives it.
    public func name(_ name: String, source: String) async throws {
        let link = try reachable()
        // Saving replaces all the names, and someone else can have given one since they were read.
        guard var names = try await link.json(Self.namesPath).object else { throw Self.somethingElse }
        guard self.link === link else { throw CancellationError() }
        let name = name.trimmingCharacters(in: .whitespacesAndNewlines)
        names[source] = name.isEmpty ? nil : .string(name)
        _ = try await link.json(Self.namesPath, method: "PUT", body: .object(names))
        guard self.link === link else { return }
        // What is still being read can be from before the change.
        sourceNameReads += 1
        connections.sources.names = Self.words(in: names)
    }

    private static func words(in names: JSON.Object) -> [String: String] {
        Dictionary(names.entries.compactMap { source, name in name.string.map { (source, $0) } }) { $1 }
    }
}
#endif
