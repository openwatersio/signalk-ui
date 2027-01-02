#if canImport(Darwin)
import Foundation
import SignalKCore

/// A plugin that can't start until someone fills in its settings.
public struct NeedsSettings: Error, Sendable, Equatable {}

extension Session {
    private static let pluginsPath = "/skServer/plugins"

    /// Enables or disables a plugin, and leaves the rest of what is saved for it as it is by now.
    ///
    /// - Parameter id: The plugin's own ID, not its package's.
    /// - Throws: `NeedsSettings` when it has never been set up and its defaults aren't enough to start with.
    public func setEnabled(_ isEnabled: Bool, plugin id: String) async throws {
        try await change(plugin: id) { options, now in
            options["enabled"] = .bool(isEnabled)
            if isEnabled, (options["configuration"] ?? .null) == .null {
                // Many plugins crash when started without any settings, so a first start gets the defaults.
                guard let configuration = SchemaForm.startingConfiguration(now["schema"]) else { throw NeedsSettings() }
                options["configuration"] = configuration
            }
        }
    }

    /// Saves a plugin's settings, and leaves the rest of what is saved for it as it is by now. One that has never been
    /// set up and isn't enabled is enabled with them, as the web's "Save and enable" does.
    ///
    /// - Parameter configuration: What to save, given the settings the server has by now, which someone else can
    ///   have changed since they were shown.
    public func save(plugin id: String, configuration: (JSON?) -> JSON) async throws {
        try await change(plugin: id) { options, _ in
            let saved = options["configuration"].flatMap { $0 == .null ? nil : $0 }
            if saved == nil, options["enabled"]?.bool != true { options["enabled"] = true }
            options["configuration"] = configuration(saved)
        }
    }

    /// What a plugin records beyond what the server logs anyway.
    public enum Recording: Sendable {
        /// What it says while it works, for reporting a problem.
        case debug(Bool)
        /// Hourly files of its data, which the server only keeps while its settings allow plugins to.
        case dataLog(Bool)
    }

    /// Changes what a plugin records, and leaves the rest of what is saved for it as it is by now.
    public func record(_ recording: Recording, plugin id: String) async throws {
        try await change(plugin: id) { options, _ in
            switch recording {
            case .debug(let isOn): options["enableDebug"] = .bool(isOn)
            case .dataLog(let isOn): options["enableLogging"] = .bool(isOn)
            }
        }
    }

    /// Whether the server's settings let plugins keep data logs. It keeps none while they don't, whatever a plugin's
    /// own switch says.
    ///
    /// - Throws: When the answer isn't the server's settings, which says nothing about what it allows.
    public func allowsDataLogs() async throws -> Bool {
        guard let options = try await reachable().json("/skServer/settings")["options"], options.object != nil else { throw Self.noAnswer }
        return options["enablePluginLogging"] != .bool(false)
    }

    /// A package's name in an address. A scope keeps its slash.
    private static func path(of package: String) -> String {
        package.split(separator: "/", omittingEmptySubsequences: false).map { String($0).asWebPathPart }.joined(separator: "/")
    }

    /// The store can't say what there is to install: the server has no internet, or didn't answer.
    public var isStoreOffline: Bool { plugins.isOffline || storeProblem != nil }

    /// How long the server gets to answer a request to install, in seconds. It looks the package up on npm first,
    /// which a boat's way out can make slow, and lists nothing as changing until it has.
    static let installAnswer: TimeInterval = 120

    /// Asks the server to install a version of a package, with the plugins it requires. It looks the package up, which
    /// can take a while, starts npm and answers. How that goes is in what it lists as changing.
    ///
    /// Nothing is asked while the package is in ``installsAsked`` or Signal K is restarting, which would cut it off.
    public func install(_ package: String, version: String) async throws {
        let link = try reachable()
        guard serverRestart?.isUnderWay != true, !installsAsked.contains(package) else { return }
        // Until the connection has said which start of Signal K it is to, a restart couldn't be told later.
        guard let start = serverStart else { throw ServerError(status: nil, message: "Can’t reach the server.") }
        installsAsked.insert(package)
        let (forgotten, askedAt) = (installsForgotten, ContinuousClock.now)
        // What npm said of an earlier try, which Signal K keeps until npm begins again. Without knowing it, what the log
        // says later couldn't be told from that try's, so nothing is asked. Nor is it through a connection since lost.
        let earlier: JSON?
        var isEarlierUnknown = false
        do {
            // A Signal K without logs says so in words that aren't its own, and so can something in between.
            let log: JSON?
            do { log = try await Self.installLog(package, from: link, inItsWords: true) } catch let error as ServerError where error.status == 404 {
                (log, isEarlierUnknown) = (nil, true)
            }
            guard forgotten == installsForgotten else { return }
            // Another id means the request would reach another start of Signal K than the one this hold is for.
            guard self.link === link, serverStart == start else { throw Self.noAnswer }
            earlier = log?.object?.keys.contains("code") == true ? log : nil
        } catch {
            if forgotten == installsForgotten { installsAsked.remove(package) }
            throw error
        }
        // From here on, what the store lists of it counts: Signal K can queue it long before its answer gets here.
        let asked = Install(
            version: version, link: link, start: start, heldAfter: storeReads, askedAt: askedAt, earlier: earlier, isEarlierUnknown: isEarlierUnknown)
        installsHeld[package] = asked
        /// The request this is, with what has been learned of it meanwhile. Nothing when another has its place.
        func held() -> Install? { installsHeld[package].flatMap { $0.askedAt == askedAt && forgotten == installsForgotten ? $0 : nil } }
        /// The answer is here, or is known to be lost. A reading of the store from before it settles nothing, on
        /// whichever connection it is made, so the store is read again on the one there is now.
        func answered(isLost: Bool) async {
            guard var now = held() else { return }
            (now.isAnswered, now.isLost, now.answeredAfter) = (true, isLost, storeReads)
            installsHeld[package] = now
            if let current = self.link { await reloadStore(current) }
        }
        do {
            let answer = try await link.json(
                "/skServer/appstore/install-with-deps", method: "POST", body: .object(["name": .string(package), "version": .string(version)]),
                within: Self.installAnswer)
            // Something else can answer in the server's place, such as a proxy with a page about an error. Signal K
            // says what it queued.
            guard answer["queued"]?.array?.contains(.string(package)) == true else { throw Self.noAnswer }
        } catch {
            guard held() != nil else { throw error }
            // Signal K turns an install away with its reason in an "error" field and has then queued nothing: 400
            // for a version it can't read, 404 for a package it doesn't know, 500 when it can't look the package
            // up, as without the internet. A sign-in that doesn't count never gets that far. Anything else can be
            // from something in between that passed the request on and then gave up, such as a 408 or a 429.
            let refusal = (error as? ServerError).flatMap { problem in
                problem.status.map { [401, 403].contains($0) || ([400, 404, 500].contains($0) && problem.answer?["error"]?.string?.isEmpty == false) }
            }
            if refusal == true {
                // The server refused, and that is the end of it.
                installsAsked.remove(package)
                installsHeld[package] = nil
            } else {
                // Without the server's own answer, as when something in between gave up waiting, the install can be on
                // its way all the same, which only npm's log says.
                await answered(isLost: true)
            }
            throw error
        }
        await answered(isLost: false)
    }

    /// Where Signal K has what npm said about a package.
    static func installLogPath(_ package: String) -> String { "/skServer/appstore/installLog/\(path(of: package))" }

    /// What npm said while a package was last installed or removed, the code it ended with, and the version it was
    /// asked for.
    public func installLog(_ package: String) async throws -> (log: String, code: Int?, version: String?) {
        let answer = try await reachable().json(Self.installLogPath(package))
        guard let log = answer["log"]?.string else { throw Self.noAnswer }
        return (log, answer["code"]?.number.map { Int($0) }, answer["version"]?.string)
    }

    /// What the plugin store knows about one plugin, by its package name.
    public func pluginDetail(_ package: String) async throws -> PluginDetail {
        let path = Self.path(of: package)
        let answer = try await reachable().json("/skServer/appstore/plugin/\(path)")
        guard answer.object != nil else { throw Self.noAnswer }
        return PluginDetail(answer)
    }

    /// How many of the log's lines are kept, as the web keeps.
    private static let logLines = 1000

    /// Keeps the server's recent log in ``log`` until the task is cancelled, the connection is another, or the server
    /// refuses. The server sends it, then each new line, only to a connection that asks, so it is asked for only while
    /// someone looks at it. What was read stays, through a lost connection too, until ``forgetLog(for:)``.
    ///
    /// - Parameter page: Who reads it, for ``forgetLog(for:)``.
    public func keepLog(for page: UUID) async {
        guard let link, access?.isAdmin == true else { return }
        logPages.insert(page)
        logRefusal = nil
        // One reads for every page. A page that begins takes over, and the others read again once it is gone.
        var takesOver = true
        while !Task.isCancelled, self.link === link, logPages.contains(page), logRefusal == nil {
            if takesOver || logReading == nil {
                logSocket?.cancel(with: .goingAway, reason: nil)
                logReader += 1
                let reader = logReader
                (logReading, takesOver) = (reader, false)
                try? await hearLog(link, reader)
                if logReading == reader { logReading = nil }
                if Task.isCancelled { break }
            }
            try? await Task.sleep(for: Self.retry)
        }
    }

    /// Forgets the log once no page reads it. A page that is gone leaves it for the others.
    public func forgetLog(for page: UUID) {
        guard logPages.remove(page) != nil, logPages.isEmpty else { return }
        logSocket?.cancel(with: .goingAway, reason: nil)
        logReader += 1
        (log, logRefusal, logReading, logSocket) = ([], nil, nil, nil)
    }

    private func hearLog(_ link: Connection, _ reader: Int) async throws {
        let socket = try link.stream("sendCachedValues=false")
        socket.resume()
        logSocket = socket
        let checking = Task { try await keepAlive(socket) }
        // The server sends what it has a line at a time, and a page would draw a thousand times.
        var waiting: [LogLine] = []
        var showing: Task<Void, Never>?
        defer {
            checking.cancel()
            showing?.cancel()
            socket.cancel(with: .goingAway, reason: nil)
        }
        try await socket.send(.string(JSON.object(["context": "vessels.self", "subscribe": .array([.object(["path": "log"])])]).text))
        var isFirst = true
        try await withTaskCancellationHandler {
            while self.link === link, logReader == reader, !Task.isCancelled {
                guard let message = try await socket.next() else { continue }
                // Another reader has taken over, and what this one hears is no longer the log on show.
                guard self.link === link, logReader == reader else { return }
                if let refusal = message["errorMessage"]?.string {
                    // It says so once and sends nothing more, and asking again gets the same answer.
                    logRefusal = refusal
                    return
                }
                guard let type = message["type"]?.string, ["LOG", "LOG_CLEARED"].contains(type) else { continue }
                // What was read before stays until the server's log is there to show in its place.
                if type == "LOG_CLEARED" { (log, waiting, isFirst) = ([], [], false) }
                guard type == "LOG", let line = message["data"].flatMap(LogLine.init) else { continue }
                waiting.append(line)
                if showing == nil {
                    showing = Task {
                        try? await Task.sleep(for: .milliseconds(100))
                        showing = nil
                        guard !Task.isCancelled, logReader == reader else { return }
                        log = Array(((isFirst ? [] : log) + waiting).suffix(Self.logLines))
                        (waiting, isFirst) = ([], false)
                    }
                }
            }
        } onCancel: { socket.cancel(with: .goingAway, reason: nil) }
    }

    private func change(plugin id: String, _ change: (inout JSON.Object, JSON) throws -> Void) async throws {
        // One at a time, from its read to its save: two that read the same copy would each undo the other's change.
        let (gate, open) = AsyncStream<Void>.makeStream()
        let earlier = pluginChange
        pluginChange = gate
        defer { open.finish() }
        // In a task of its own, so that a caller that is cancelled still waits its turn.
        if let earlier { await Task { for await _ in earlier {} }.value }
        let link = try reachable()
        // A save replaces everything saved for the plugin, and someone else can have changed it since the list was read.
        // Something else can answer in the server's place, and a save made from that would leave the plugin without its settings.
        // A plugin nobody set up has an empty place for what is saved, and not nothing.
        guard let list = try await link.json(Self.pluginsPath).array, let now = list.first(where: { $0["id"]?.string == id }),
            var options = now["data"]?.object
        else { throw Self.noAnswer }
        guard self.link === link else { throw CancellationError() }
        try change(&options, now)
        // Signal K has an address for each plugin, and matches it as written: a hyphen can't be sent as %2D.
        let answer = try await link.json("\(Self.pluginsPath)/\(id.asWebPathPart)/config", method: "POST", body: .object(options))
        // Signal K says which plugin it saved. A page from something in between says something else, and saved nothing.
        guard let said = answer.string, said.contains(id), !said.contains("<") else { throw Self.noAnswer }
        guard self.link === link else { return }
        // It shows at once, also when a list that was on its way from before the change arrives after it.
        var next = plugins
        next.hear(saved: .object(options), plugin: id)
        plugins = next
        // Turning a plugin on or off changes which web apps the server lists, and Home shows those.
        async let home: Void = loadHome()
        await readLists(link)
        await home
    }
}
#endif
