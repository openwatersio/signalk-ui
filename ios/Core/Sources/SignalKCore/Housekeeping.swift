import Foundation

/// What Signal K itself needs an admin for, worked out from what the server says.
public struct Housekeeping: Sendable, Equatable {
    /// One thing to deal with, and the web page where that happens.
    public struct Notice: Sendable, Hashable, Identifiable {
        public enum Kind: String, Sendable { case installs, failing, updates, history }

        public let id: String
        public let kind: Kind
        public let title: String
        public let line: String?
        /// The web UI's address for it.
        public let page: String

        /// Whether an admin can take it out of sight. The others go once they are dealt with.
        public var canDismiss: Bool { kind == .installs || kind == .failing }
    }

    /// Each is missing until the server has said.
    private var listed: [Listed]?
    private var webapps: [String: Webapp]?
    private var store: Store?
    private(set) var statuses: [Status]?
    private var history: History?
    /// How many times the server has said who keeps history, so that an answer can tell whether it was overtaken.
    public private(set) var historyEvents = 0
    /// What admins have dismissed, by the names their notices go by.
    public private(set) var dismissed: Set<String>?
    /// The store was asked and couldn't say, so nothing waits for its answer.
    private var isStoreMissing = false
    private var watch: FailureWatch?
    private var packages: [Package] = []

    public init() {}

    // MARK: - What the server says

    public mutating func hear(plugins: JSON) {
        listed = (plugins.array ?? []).compactMap(Listed.init)
        build()
    }

    public mutating func hear(webapps: JSON) {
        self.webapps = Dictionary((webapps.array ?? []).compactMap(Webapp.init).map { ($0.id, $0) }) { $1 }
        build()
    }

    /// The whole store, or nothing when it couldn't be read.
    public mutating func hear(store answer: JSON?) {
        if let answer { store = Store(answer) } else if store == nil { isStoreMissing = true }
        build()
    }

    /// An event from the server.
    public mutating func hear(event: JSON) {
        guard let data = event["data"] else { return }
        switch event["type"]?.string {
        case "PROVIDERSTATUS":
            let heard = (data.array ?? []).compactMap(Status.init)
            if heard == statuses { return }
            statuses = heard
        case "HISTORYPROVIDERS":
            history = History(data)
            historyEvents += 1
        // It leaves out what can be installed. Before that is known, the answer on its way says all of this too.
        case "APP_STORE_CHANGED": if let before = store { store = Store(data, names: before.names, isOffline: before.isOffline) }
        default: return
        }
        build()
    }

    public mutating func hear(dismissed names: some Sequence<String>) { dismissed = Set(names) }
    public mutating func setDismissed(_ id: String, _ isDismissed: Bool) {
        var names = dismissed ?? []
        if isDismissed { names.insert(id) } else { names.remove(id) }
        dismissed = names
    }

    /// Settings saved here that only take effect when Signal K restarts, by the name the web has for each.
    public private(set) var saved: [String] = []

    public mutating func needsRestart(for name: String) {
        saved = saved.filter { $0 != name } + [name]
    }

    /// Signal K has started again, which finished every change that waited for it.
    public mutating func restarted() {
        saved = []
        store?.changing = [:]
        build()
    }

    // MARK: - Failing plugins

    /// Looks at which plugins fail, which is done every few seconds.
    public mutating func look(at now: Double) {
        guard hasPlugins, let statuses else { return }
        let on = Set(packages.filter { $0.installed?.isOn == true }.compactMap { $0.installed?.plugin })
        watch = FailureWatch(after: watch, statuses: statuses, isOn: on.contains, now: now)
    }

    /// Nobody was watching for a while.
    public mutating func resume(at now: Double) { watch?.resume(at: now) }

    /// What was dismissed and is over, so that the next time is news.
    public func over(at now: Double) -> Set<String> {
        guard hasPlugins, let dismissed else { return [] }
        let recovered = watch?.recovered(at: now) ?? []
        return dismissed.filter { isOver($0, recovered: recovered, hasStore: store.map { !$0.isOffline } ?? false) }
    }

    func isOver(_ name: String, recovered: Set<String>, hasStore: Bool) -> Bool {
        let parts = name.split(separator: " ", maxSplits: 1).map(String.init)
        let package = packages.first { $0.id == parts.last }
        switch parts.first {
        case "error": return package?.installed.map { $0.plugin.map(recovered.contains) ?? false } ?? true
        case "cantRun": return package?.installed?.cantRun != true
        // Only the store knows of installs, and without the internet it can leave them out.
        default: return hasStore && package?.change?.step != .failed
        }
    }

    /// Whether anything is wrong, dismissed or not, so that a dismissal somewhere else matters here.
    public var hasFailures: Bool { !failures(reported: watch?.failing ?? []).isEmpty }

    // MARK: - What to say

    public var notices: [Notice] { notices(reported: watch?.failing ?? []) }

    func notices(reported: Set<String>) -> [Notice] {
        // Until it is known what was dismissed, it could be all of them.
        let failures = dismissed.map { dismissed in failures(reported: reported).filter { !dismissed.contains($0.id) } } ?? []
        return failures + [serverUpdate, updates, lostHistory].compactMap(\.self)
    }

    private static let serverPage = BoatSettings.versionPage
    private static let serverPackage = "signalk-server"

    private func failures(reported: Set<String>) -> [Notice] {
        packages.flatMap { package in
            let (id, name) = (package.id, package.name)
            let page = id == Self.serverPackage ? Self.serverPage : "/plugins/\(id.asWebPathPart)"
            var found: [Notice] = []
            if let change = package.change, change.step == .failed {
                found.append(
                    id == Self.serverPackage
                        ? Notice(id: "change \(id)", kind: .installs, title: "Couldn’t update Signal K", line: "The server log says why", page: page)
                        : Notice(
                            id: "change \(id)", kind: .installs, title: "Couldn’t \(change.kind.rawValue) \(name)",
                            line: "Its page says what went wrong", page: page))
            }
            if package.installed?.cantRun == true {
                found.append(Notice(id: "cantRun \(id)", kind: .failing, title: "\(name) can’t run", line: "WebAssembly is disabled", page: page))
            }
            if let installed = package.installed, installed.isOn, let plugin = installed.plugin, reported.contains(plugin) {
                let status = statuses?.last { $0.id == plugin && $0.isPlugin }
                // Between two tries it says something else.
                let line = status?.isError == true ? status?.message : status?.lastError
                found.append(Notice(id: "error \(id)", kind: .failing, title: "\(name) has a problem", line: line, page: page))
            }
            return found
        }
    }

    private var serverUpdate: Notice? {
        store?.serverUpdate.map {
            Notice(id: "server", kind: .updates, title: "Signal K has an update", line: "Version \($0)", page: Self.serverPage)
        }
    }

    /// Whether Signal K itself has an update, or how installing it goes. Missing until its store can say.
    public var serverLine: String? {
        guard let store, !store.isOffline else { return nil }
        guard let next = store.serverUpdate else { return "Up to date" }
        return switch packages.first(where: { $0.id == Self.serverPackage })?.change?.step {
        case .waiting, .working: "Updating…"
        case .done: "Version \(next) is installed. Restart Signal K to use it."
        case .failed: "Version \(next) didn’t install. The server log says why."
        case nil where store.canUpdateServer: "Version \(next) is available"
        case nil where store.isInDocker: "Version \(next) is available. Update the Docker image to get it."
        case nil: "Version \(next) is available. Update it the way it was installed."
        }
    }

    private var updates: Notice? {
        // One that failed can be tried again. One on its way, or waiting for a restart, is no longer news.
        let all = packages.filter { $0.installed?.hasUpdate == true && ($0.change.map { $0.step == .failed } ?? true) }.map(\.name)
        guard !all.isEmpty else { return nil }
        return Notice(
            id: "updates", kind: .updates, title: all.count == 1 ? "1 plugin has an update" : "\(all.count) plugins have updates",
            line: listNames(all), page: "/plugins/updates")
    }

    private var lostHistory: Notice? {
        guard let history, let chosen = history.chosen, !history.isChosenAvailable else { return nil }
        let name = { id in packages.first { $0.installed?.plugin == id }?.name }
        // One that was uninstalled isn't coming back. Without the list, a warning about one that is beats silence about it.
        guard let lost = name(chosen) ?? (hasPlugins ? nil : chosen) else { return nil }
        return Notice(
            id: "history", kind: .history, title: "\(lost) isn’t keeping history",
            line: history.inUse.map { "\(name($0) ?? $0) is answering for now" } ?? "Nothing else can answer", page: BoatSettings.historyPage)
    }

    /// What a restart would finish. One would cut off a change on its way, so there is nothing until all of them are over.
    public var waitingForRestart: String? {
        let changes = packages.compactMap { package in package.change.map { (package, $0.step) } }
        if isChanging { return nil }
        let names = changes.filter { $0.1 == .done }.map { $0.0.id == Self.serverPackage ? "Signal K" : $0.0.name }
            + saved
        if names.isEmpty { return nil }
        return names.count > Self.mostNames
            ? listNames(names.prefix(Self.mostNames - 1) + ["\(names.count - Self.mostNames + 1) more"]) : listNames(names)
    }

    private static let mostNames = 4

    /// Whether something is being installed or removed, or waits its turn.
    public var isChanging: Bool { packages.contains { $0.change?.step == .working || $0.change?.step == .waiting } }

    private var hasPlugins: Bool { listed != nil && webapps != nil }

    /// Signal K hasn't said yet what there is.
    public var isPending: Bool { !hasPlugins || store == nil && !isStoreMissing || dismissed == nil || watch == nil }

    /// The plugins that report an error which hasn't lasted long enough to be a notice.
    public var checking: String? {
        let early = watch?.undecided ?? []
        let names = packages.filter { package in
            guard let installed = package.installed, installed.isOn, let plugin = installed.plugin else { return false }
            return early.contains(plugin) && dismissed?.contains("error \(package.id)") == false
        }.map(\.name)
        return names.isEmpty ? nil : listNames(names)
    }

    /// The plugins that can answer questions about the past. Missing until the server has said which.
    public var historyProviders: HistoryProviders? {
        guard let history else { return nil }
        func provider(_ id: String) -> HistoryProviders.Provider {
            let package = packages.first { $0.installed?.plugin == id }
            // Without the list of what is installed, a warning about one that is beats silence about it.
            return HistoryProviders.Provider(
                id: id, name: package?.name ?? id, isInstalled: package != nil || !hasPlugins, isDisabled: package?.installed?.isOff == true,
                page: package.map { "/plugins/\($0.id.asWebPathPart)" })
        }
        return HistoryProviders(
            all: history.ids.map(provider), isStarting: history.chosen != nil && history.isChosenAvailable && history.ids.isEmpty,
            inUse: history.inUse.map(provider), missing: history.isChosenAvailable ? nil : history.chosen.map(provider))
    }

    /// The server took someone's choice, and its event that says so can still be on its way. One that came since the choice was
    /// sent says what is true by now, which can be another admin's choice.
    /// - Parameter events: What `historyEvents` was when the choice was sent.
    public mutating func chose(historyProvider id: String, after events: Int) {
        guard events == historyEvents, let history, history.ids.contains(id) else { return }
        self.history = History(ids: history.ids, inUse: id, chosen: id, isChosenAvailable: true)
    }

    // MARK: - Packages

    /// Puts together what the server knows about each package it has, or that is changing.
    private mutating func build() {
        let plugins = Dictionary((listed ?? []).map { ($0.package, $0) }) { $1 }
        let ids = Set(plugins.keys).union((webapps ?? [:]).keys).union(store?.installed.keys.map(\.self) ?? []).union(store?.changing.keys.map(\.self) ?? [])
        packages = ids.subtracting(["@signalk/server-admin-ui"]).map { id in
            let plugin = plugins[id]
            let webapp = webapps?[id]
            let version = plugin?.version ?? webapp?.version ?? store?.installed[id].flatMap(\.self)
            let isInstalled = version.map { !$0.isEmpty } ?? false
            let given = store?.names[id].flatMap { $0.isEmpty ? nil : $0 } ?? webapp?.given
            return Package(
                id: id, name: packageName(id, given: given, fallback: plugin?.name),
                installed: isInstalled
                    ? Package.Installed(
                        plugin: plugin?.id, isOn: plugin?.isOn ?? false, isOff: plugin.map { !$0.isOn && !$0.needsSetup } ?? false, cantRun: plugin?.cantRun ?? false,
                        hasUpdate: store?.updates.contains(id) ?? false) : nil,
                change: store?.changing[id].map { change in
                    Package.Change(kind: change.isRemoval ? .uninstall : isInstalled ? .update : .install, step: change.step)
                })
        }.sorted { plain($0.name) == plain($1.name) ? inCodeOrder($0.id, $1.id) : inNameOrder($0.name, $1.name) }
    }

    private struct Package: Equatable {
        struct Installed: Equatable {
            /// The plugin's own ID, which its package doesn't share. Missing for a web app.
            let plugin: String?
            let isOn: Bool
            /// A plugin that is disabled, and not one that waits for its first settings.
            let isOff: Bool
            /// A WebAssembly plugin on a server with WebAssembly turned off.
            let cantRun: Bool
            let hasUpdate: Bool
        }
        struct Change: Equatable {
            enum Kind: String { case install, update, uninstall }
            enum Step { case waiting, working, done, failed }
            let kind: Kind
            let step: Step
        }

        let id: String
        let name: String
        let installed: Installed?
        let change: Change?
    }

    private struct Listed: Equatable {
        let id: String
        let package: String
        let name: String?
        let version: String?
        let isOn: Bool
        /// It has settings, and has never been set up or enabled.
        let needsSetup: Bool
        let cantRun: Bool

        init?(_ plugin: JSON) {
            guard let id = plugin["id"]?.string, let package = plugin["packageName"]?.string else { return nil }
            self.id = id
            self.package = package
            name = plugin["name"]?.string
            version = plugin["version"]?.string
            isOn = plugin["data"]?["enabled"]?.bool == true
            // What comes with the server is there whether or not anyone means to use it.
            needsSetup = !isOn && plugin["bundled"]?.bool != true && plugin["schema"]?["properties"]?.object?.keys.isEmpty == false
                && (plugin["data"]?["configuration"] ?? .null) == .null
            cantRun = plugin["type"]?.string == "wasm" && plugin["state"]?.string == "disabled"
        }
    }

    private struct Webapp: Equatable {
        let id: String
        let version: String?
        let given: String?

        init?(_ webapp: JSON) {
            guard let id = webapp["name"]?.string else { return nil }
            self.id = id
            version = webapp["version"]?.string
            given = webapp["signalk"]?["displayName"]?.string
        }
    }

    /// The parts of the store that notices need. The whole of it is over a megabyte.
    private struct Store: Equatable {
        struct Change: Equatable {
            let isRemoval: Bool
            let step: Package.Change.Step
        }

        /// What each package calls itself.
        var names: [String: String]
        /// The version of each that is installed, from servers that say.
        let installed: [String: String?]
        let updates: Set<String>
        var changing: [String: Change]
        let serverUpdate: String?
        /// Whether Signal K can install that itself.
        let canUpdateServer: Bool
        let isInDocker: Bool
        /// Without the internet it can leave out what is installing.
        let isOffline: Bool

        init(_ store: JSON, names known: [String: String] = [:], isOffline: Bool? = nil) {
            func entries(_ list: String) -> [(id: String, entry: JSON)] {
                (store[list]?.array ?? []).compactMap { entry in entry["name"]?.string.map { ($0, entry) } }
            }
            var names = known
            for (id, entry) in ["available", "installed", "installing"].flatMap(entries) { if let name = entry["displayName"]?.string { names[id] = name } }
            self.names = names
            installed = Dictionary(entries("installed").map { ($0.id, $0.entry["installedVersion"]?.string) }) { $1 }
            updates = Set(entries("updates").filter { $0.entry["updateDisabled"]?.bool != true && $0.entry["version"]?.string?.isEmpty == false }.map(\.id))
            changing = Dictionary(
                entries("installing").map { id, entry in
                    func `is`(_ field: String) -> Bool { entry[field]?.bool == true }
                    let step: Package.Change.Step =
                        `is`("isWaiting") ? .waiting : `is`("isInstalling") || `is`("isRemoving") ? .working : `is`("installFailed") ? .failed : .done
                    return (id, Change(isRemoval: `is`("isRemove") || `is`("isRemoving"), step: step))
                }
            ) { $1 }
            serverUpdate = store["serverUpdate"]?.string.flatMap { $0.isEmpty ? nil : $0 }
            canUpdateServer = store["canUpdateServer"]?.bool == true
            isInDocker = store["isInDocker"]?.bool == true
            self.isOffline = isOffline ?? (store["storeAvailable"]?.bool == false)
        }
    }

    struct Status: Equatable {
        let id: String
        let isPlugin: Bool
        let isConnection: Bool
        let isError: Bool
        let message: String?
        /// The error before what it says now.
        let lastError: String?

        init?(_ status: JSON) {
            guard let id = status["id"]?.string else { return nil }
            self.id = id
            isPlugin = status["statusType"]?.string == "plugin"
            isConnection = status["statusType"]?.string == "provider"
            isError = status["type"]?.string == "error"
            message = status["message"]?.string
            lastError = status["lastError"]?.string
        }
    }

    private struct History: Equatable {
        let ids: [String]
        /// The plugin answering now.
        let inUse: String?
        /// The one an admin chose, which may not be running.
        let chosen: String?
        let isChosenAvailable: Bool

        init(ids: [String], inUse: String?, chosen: String?, isChosenAvailable: Bool) {
            (self.ids, self.inUse, self.chosen, self.isChosenAvailable) = (ids, inUse, chosen, isChosenAvailable)
        }

        init(_ history: JSON) {
            ids = (history["ids"]?.array ?? []).compactMap(\.string)
            inUse = history["defaultId"]?.string.flatMap { $0.isEmpty ? nil : $0 }
            chosen = history["configuredId"]?.string.flatMap { $0.isEmpty ? nil : $0 }
            isChosenAvailable = history["configuredAvailable"]?.bool == true
        }
    }
}

/// Which plugins have failed for long enough to tell someone. The server doesn't say when a failure began, so both that and
/// how long one has worked are timed from when this device first saw it.
struct FailureWatch: Sendable, Equatable {
    /// Starting up and a dropped connection both look like a failure for a moment.
    private static let failingAfter = 60.0
    /// How long it has to work before failing again is news to someone who dismissed it.
    private static let recoveredAfter = 600.0

    private struct Watched: Equatable {
        /// When it was first seen failing. Missing once it has worked for a while.
        var failingSince: Double?
        var isFailing: Bool
        /// When it was first seen working since it last failed.
        var workingSince: Double?
    }
    private var plugins: [String: Watched] = [:]

    /// One that is off is neither failing nor working.
    init(after before: FailureWatch?, statuses: [Housekeeping.Status], isOn: (String) -> Bool, now: Double) {
        for status in statuses where status.isPlugin && isOn(status.id) {
            let last = before?.plugins[status.id]
            if status.isError {
                let since = last?.failingSince ?? now
                plugins[status.id] = Watched(failingSince: since, isFailing: last?.isFailing == true || now - since >= Self.failingAfter)
            } else {
                let since = last?.workingSince ?? now
                // One that keeps trying says it is connecting between failures.
                let isBrief = now - since < Self.failingAfter
                plugins[status.id] = Watched(
                    failingSince: isBrief ? last?.failingSince : nil, isFailing: isBrief && last?.isFailing == true, workingSince: since)
            }
        }
    }

    /// Nobody was watching, so the times start again. What was failing still counts.
    mutating func resume(at now: Double) {
        plugins = plugins.mapValues {
            Watched(failingSince: $0.failingSince == nil ? nil : now, isFailing: $0.isFailing, workingSince: $0.workingSince == nil ? nil : now)
        }
    }

    var failing: Set<String> { Set(plugins.filter(\.value.isFailing).keys) }
    /// Those that reported an error too recently to say whether it lasts, or whether it is over.
    var undecided: Set<String> { Set(plugins.filter { !$0.value.isFailing && $0.value.failingSince != nil }.keys) }
    func recovered(at now: Double) -> Set<String> {
        Set(plugins.filter { $0.value.workingSince.map { now - $0 >= Self.recoveredAfter } ?? false }.keys)
    }
}

/// "A", "A and B" or "A, B, and C", as the web lists them.
func listNames(_ names: some Collection<String>) -> String {
    let all = Array(names)
    return all.count < 3 ? all.joined(separator: " and ") : all.dropLast().joined(separator: ", ") + ", and " + all.last!
}

extension String {
    /// As `encodeURIComponent` writes it.
    public var asWebPathPart: String {
        addingPercentEncoding(withAllowedCharacters: CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.!~*'()")) ?? self
    }
}
