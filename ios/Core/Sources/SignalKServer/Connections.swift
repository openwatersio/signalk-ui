#if canImport(Darwin)
import Foundation
import SignalKCore

/// How instruments reach Signal K, and the devices behind each way.
public struct Connections: Sendable {
    public internal(set) var list: Loading<[BoatConnection]> = .waiting
    public internal(set) var sources = Sources()
    /// How many updates come in over each connection every second, by its ID. Said while someone can see it.
    public internal(set) var rates: [String: Double] = [:]

    /// What Signal K found on the network in its last search.
    public internal(set) var found: [BoatConnection] = []
    /// Whether what a search finds would be heard. Before that it would be missed.
    public internal(set) var hearsSearches = false
    /// When the last search began.
    public internal(set) var searchedAt: Date?

    /// What was renamed here, from the old ID to the new one.
    var renames: [String: String] = [:]

    /// What a connection goes by, for a page that was opened under the ID it had then.
    public func id(now opened: String) -> String {
        var id = opened, seen: Set<String> = []
        // Another one can have taken the old ID since.
        while list.value?.contains(where: { $0.id == id }) != true, seen.insert(id).inserted, let next = renames[id] { id = next }
        return id
    }

    mutating func hear(statistics: JSON?) {
        guard let all = statistics?["providerStatistics"]?.object else { return }
        let heard = Dictionary(all.entries.compactMap { id, one in one["deltaRate"]?.number.map { (id, $0) } }) { $1 }
        if heard != rates { rates = heard }
    }
}

extension ServerError {
    /// Someone else changed it, in a way that what was entered here can't be saved along with.
    public static let connectionHasChanged = ServerError(status: nil, message: "The connection has changed.")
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
            guard let now, now.isEditable else { throw ServerError.connectionHasChanged }
            guard self.link === link else { throw CancellationError() }
            let next = now.enabled(isEnabled)
            try await Self.send("PUT", id, next.saved, on: link, answer: "Connection updated")
            return { $0.map { $0.id == id ? next : $0 } }
        }
    }

    /// Saves what someone entered in the form for a connection, which has it as it was when they started. What they didn't touch, and
    /// whether it is enabled, stays as it is by now. Signal K then starts that connection again.
    public func save(_ values: JSON, in form: ConnectionForm) async throws {
        guard let started = form.connection else { return }
        try await changeConnections { link in
            let now = try await Self.connections(on: link).first { $0.id == started.id }
            guard let now, now.isEditable else { throw ServerError.connectionHasChanged }
            guard self.link === link else { throw CancellationError() }
            let entered = values
            let values = ConnectionForm.moved(entered, from: started, to: now).writing(now.fields["enabled"], at: ["enabled"])
            // Another type or way of connecting than the one in the form can lack what was entered, which a save would drop.
            // Nor may a token or a password go to a server that whoever is saving hasn't seen it with.
            guard ["type", "kind"].allSatisfy({ values[$0] ?? .null == entered[$0] ?? .null }),
                !ConnectionForm.givesSecretAway(entered, moved: values, to: now)
            else {
                throw ServerError.connectionHasChanged
            }
            let form = ConnectionForm(now, ports: form.ports, hasCanboat: form.hasCanboat)
            // What someone else saved can lack something that what was entered needs. The page has both once the list is read again.
            guard form.schemaForm(for: values).errors(in: values).isEmpty else { throw ServerError.connectionHasChanged }
            let body = form.body(for: values)
            try await Self.send("PUT", now.id, body, on: link, answer: "Connection updated")
            guard let next = BoatConnection(body.writing(nil, at: ["originalId"])) else { return { $0 } }
            if next.id != now.id, self.link === link { connections.renames[now.id] = next.id }
            return { $0.map { $0.id == now.id ? next : $0 } }
        }
    }

    /// The serial ports on Signal K's computer, with the names that stay the same after a restart first.
    public func serialPorts() async throws -> [String] {
        let found = try await reachable().json("/skServer/serialports")
        var seen: Set<String> = []
        let named = ["byOpenPlotter", "byId", "byPath"].flatMap { found[$0]?.array?.compactMap(\.string) ?? [] }
        return (named + (found["serialports"]?.array?.compactMap { $0["path"]?.string } ?? [])).filter { seen.insert($0).inserted }
    }

    /// Whether canboat's programs are on Signal K's computer.
    public func hasCanboat() async throws -> Bool { try await reachable().json("/skServer/hasAnalyzer").bool == true }

    /// Adds a connection with what someone entered in the form for a new one. Signal K then starts it.
    public func addConnection(_ values: JSON, in form: ConnectionForm) async throws {
        try await changeConnections { link in
            let body = form.body(for: values)
            try await Self.send("POST", nil, body, on: link, answer: "Connection added")
            guard let new = BoatConnection(body) else { return { $0 } }
            return { $0.filter { $0.id != new.id } + [new] }
        }
    }

    /// How long Signal K listens for most of what it can find, in seconds. A slower one still joins the list.
    public static let searchLasts: TimeInterval = 10

    /// Has Signal K look for connections on the network. A second search during the first would miss what the first has heard, so
    /// that starts none.
    public func searchForConnections(at now: Date = .now) async throws {
        let link = try reachable()
        if let last = connections.searchedAt, (0..<Self.searchLasts).contains(now.timeIntervalSince(last)) { return }
        connections.searchedAt = now
        connections.found = []
        // Whoever asked can leave before it is sent, and nobody else would ask for a while.
        let answer = try await Task { try await link.json("/skServer/runDiscovery", method: "PUT", within: Self.searchLasts) }.value
        guard answer == "Discovery started" else { throw Self.somethingElse }
    }

    public func removeConnection(_ id: String) async throws {
        try await changeConnections { link in
            try await Self.send("DELETE", id, on: link, answer: "Connection deleted")
            return { $0.filter { $0.id != id } }
        }
    }

    /// A change counts only on Signal K's own answer. Something in between can answer for it, such as a marina's sign-in.
    private static func send(_ method: String, _ id: String?, _ body: JSON? = nil, on link: Connection, answer: String) async throws {
        let path = id.map { "\(connectionsPath)/\($0.asPathPart)" } ?? connectionsPath
        guard try await link.json(path, method: method, body: body) == .string(answer) else { throw somethingElse }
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
