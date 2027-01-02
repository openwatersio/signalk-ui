import Foundation

/// One installable package, put together from everything the server knows about it: a plugin, a web app or both. The
/// web builds the same in src/plugins/model.ts.
public struct Plugin: Sendable, Equatable, Identifiable {
    /// What is happening to a plugin's package. Everything after `done` needs a restart to take effect.
    public struct Change: Sendable, Equatable {
        public enum Step: Sendable { case waiting, working, done, failed }
        public enum Kind: String, Sendable { case install, update, uninstall }

        public let step: Step
        public let kind: Kind
        /// What is being installed or was, from servers that say.
        public let version: String?

        public init(step: Step, kind: Kind, version: String? = nil) {
            self.step = step
            self.kind = kind
            self.version = version
        }

        /// How a row says it.
        public var words: String {
            switch (step, kind) {
            case (.done, _): "Needs restart"
            case (.waiting, _): "Waiting"
            case (.failed, .install): "Install failed"
            case (.failed, .update): "Update failed"
            case (.failed, .uninstall): "Uninstall failed"
            case (.working, .install): "Installing"
            case (.working, .update): "Updating"
            case (.working, .uninstall): "Uninstalling"
            }
        }

        public var isBusy: Bool { step == .working || step == .waiting }
    }

    /// What a plugin says about how it is doing.
    public struct Status: Sendable, Equatable {
        public let message: String?
        public let isError: Bool
        /// The error before the current message, and when it was reported.
        public let lastError: String?
        public let lastErrorTime: String?
    }

    /// `setup` is one with settings that has never been set up or turned on.
    public enum State: Sendable { case on, off, setup }
    public enum Kind: Sendable { case plugin, app, both }

    /// The plugin a package holds, as the server runs it.
    public struct Running: Sendable, Equatable {
        /// The plugin's own ID, which its package doesn't share.
        public let id: String
        public let name: String
        public let isEnabled: Bool
        /// Everything the server lists for it, with its settings and what describes them.
        public let json: JSON
    }

    public struct Installed: Sendable, Equatable {
        public let version: String
        public let isBundled: Bool
        public let plugin: Running?
        /// Where its own page is, when it has one and is on.
        public let open: String?
        /// Only plugins turn on and off.
        public let state: State?
        /// A WebAssembly plugin on a server with WebAssembly turned off.
        public let cantRun: Bool
        public var status: Status?
        public let update: String?
        /// A newer version the server has been told not to offer.
        public let blockedUpdate: String?
    }

    /// Package name.
    public let id: String
    public let name: String
    /// What it does, under its name. Empty for one that only says its name again.
    public let line: String
    /// Which of the starter set's categories it is in.
    public let category: Int?
    public let inStarterSet: Bool
    /// An address on the boat, or anywhere.
    public let icon: String?
    public let version: String
    public let author: String
    public let about: String
    public let keywords: [String]
    public let updated: String?
    public let screenshots: [String]
    public let website: String?
    /// Its page on npm.
    public let npm: String?
    /// The catalog's own categories, which are not the ones this app browses by.
    public let categories: [String]
    public let kind: Kind?
    /// A plugin built as WebAssembly.
    public let isWasm: Bool
    public let isDeprecated: Bool
    /// What its author says about giving it up.
    public let deprecation: String?
    /// False for one the server's store doesn't list, such as one installed by hand.
    public let isListed: Bool
    /// Other plugins it can't work without. Installing it installs them.
    public let requires: [String]
    public let recommends: [String]
    public let downloads: Double
    public let stars: Double
    /// From the registry's own tests: whether it installs, loads and starts. Missing when not checked.
    public let starts: Bool?
    public var installed: Installed?
    public internal(set) var change: Change?

    // MARK: - What is wrong

    /// An install, update or removal that failed, a plugin that can't run here, or an error that it reports.
    public enum Problem: Sendable { case change, cantRun, error }

    /// What is wrong with it that someone can do something about.
    public var problems: [Problem] {
        var problems: [Problem] = []
        if change?.step == .failed { problems.append(.change) }
        if installed?.cantRun == true { problems.append(.cantRun) }
        if installed?.status?.isError == true { problems.append(.error) }
        return problems
    }

    public var needsAttention: Bool { !problems.isEmpty }

    /// Being given up on by its author counts: it is something to know before installing or keeping a plugin.
    public var hasProblem: Bool { needsAttention || isDeprecated }

    /// A newer version that isn't on its way yet. One that failed can be tried again.
    public var hasUpdate: Bool { installed?.update != nil && (change.map { $0.step == .failed } ?? true) }

    // MARK: - What a row says

    /// The line under its name among the installed ones. What a plugin says about itself matters most when it's a problem.
    public var statusLine: (words: String, isWrong: Bool) {
        if installed?.cantRun == true { return ("WebAssembly is disabled", true) }
        if let status = installed?.status, status.isError, let message = status.message { return (message, true) }
        return (line, false)
    }

    /// What ends its row among the installed ones: what is happening to it, or that it is off.
    public var mark: String? { change?.words ?? (installed?.state == .off ? "Disabled" : nil) }

    /// Where an update goes from and to. Until a restart, what is installed says the version it had before.
    public var versions: String? {
        guard let installed else { return nil }
        // Trying again after a failure goes to the newest.
        let to = change?.step == .failed ? updateVersion : change?.version ?? installed.update
        if let to { return "\(installed.version) to \(to)" }
        // Only the server knows what it installed, and an old one doesn't say.
        return change?.step == .done ? nil : installed.version
    }

    /// Whether a plugin brings a settings screen of its own, which is shown in place of a form made from its schema.
    public var hasOwnScreen: Bool {
        installed?.plugin?.json["keywords"]?.array?.contains("signalk-plugin-configurator") == true
    }
}

// MARK: - The list

extension Plugin {
    /// The store lists Signal K's own update among what it installs. It is no plugin, and is updated from Settings.
    public static let serverPackage = "signalk-server"
    /// The server lists this UI as an app too, but opening it from itself leads nowhere new.
    static let thisUI = "signalk-ui"
    private static let hidden: Set = ["@signalk/server-admin-ui", serverPackage]
    /// The server reports which plugins it comes with, but not web apps.
    private static let bundledWebapps: Set = ["@signalk/instrumentpanel"]

    /// Only the catalog's specific categories match one of ours. The rest, such as "Utility", say nothing useful.
    private static let catalogCategories: [String: Int] = [
        "Chart Plotters": 0, "Plotter Extensions": 0, "AIS": 2, "Weather": 3, "Instruments": 4, "Cloud": 7, "Notifications": 8,
        "Digital Switching": 8, "NMEA 2000": 9, "NMEA 0183": 9, "Database & History": 9
    ]

    /// Every package, by name, with what each plugin said when it was listed.
    ///
    /// - Parameters:
    ///   - plugins: The server's list of plugins.
    ///   - webapps: Its list of web apps.
    ///   - store: What its store has, is installing and can update.
    public static func all(plugins: JSON? = nil, webapps: JSON? = nil, store: JSON? = nil, starters: StarterSet = .shared) -> [Plugin] {
        func named(_ list: JSON?, by key: String) -> [(id: String, json: JSON)] {
            (list?.array ?? []).compactMap { one in one[key]?.string.map { ($0, one) } }
        }
        var entries: [String: JSON.Object] = [:]
        var order: [String] = []
        for list in ["available", "installed", "installing"] {
            for (id, entry) in named(store?[list], by: "name") {
                guard let entry = entry.object else { continue }
                if entries[id] == nil { order.append(id) }
                entries[id] = entries[id]?.merging(entry) ?? entry
            }
        }
        let updates = Dictionary(named(store?["updates"], by: "name").map { ($0.id, $0.json) }) { $1 }
        let changing = Dictionary(named(store?["installing"], by: "name").map { ($0.id, $0.json) }) { $1 }
        let onServer = Dictionary(named(store?["installed"], by: "name").map { ($0.id, $0.json) }) { $1 }
        let listed = named(plugins, by: "packageName")
        let pluginOf = Dictionary(listed.map { ($0.id, $0.json) }) { $1 }
        let apps = named(webapps, by: "name")
        let webappOf = Dictionary(apps.map { ($0.id, $0.json) }) { $1 }

        var seen: Set<String> = []
        let ids = (listed.map(\.id) + apps.map(\.id) + order).filter { seen.insert($0).inserted && !hidden.contains($0) }
        let all = ids.map { id -> Plugin in
            let entry = entries[id].map(JSON.object)
            let plugin = pluginOf[id]
            let webapp = webappOf[id]
            let starter = starters.entries[id]
            func text(_ value: JSON?) -> String? { value?.string.flatMap { $0.isEmpty ? nil : $0 } }
            func texts(_ value: JSON?) -> [String] { value?.array?.compactMap(\.string) ?? [] }
            let about = text(entry?["description"]) ?? text(plugin?["description"]) ?? text(webapp?["description"]) ?? ""
            let given = text(entry?["displayName"]) ?? text(webapp?["signalk"]?["displayName"])
            let name = starter?.name ?? given.map(withoutPrefix) ?? text(plugin?["name"]) ?? nameFromPackage(id)
            let checks = ["compatible", "loads", "activates"].map { check in
                entry?["indicators"]?["checks"]?.array?.first { $0["id"]?.string == check }?["status"]?.string
            }
            let installedVersion = text(plugin?["version"]) ?? text(webapp?["version"]) ?? text(onServer[id]?["installedVersion"])
            let isOn = plugin?["data"]?["enabled"]?.bool == true
            let isOpenable = webapp != nil && id != thisUI && (plugin == nil || isOn)
            let update = updates[id]
            let isUpdateBlocked = update?["updateDisabled"]?.bool == true
            let isPlugin = plugin != nil || entry?["isPlugin"]?.bool == true
            let isApp = webapp != nil || entry?["isWebapp"]?.bool == true
            let categories = texts(entry?["categories"])
            let metrics = entry?["indicators"]?["rawMetrics"]
            return Plugin(
                id: id, name: name, line: starter?.line ?? lineOf(about, name),
                category: starter?.category ?? categories.lazy.compactMap { catalogCategories[$0] }.first,
                inStarterSet: starter != nil,
                // The server only serves a plugin's own files once it has started with it.
                icon: (installedVersion == nil ? nil : text(entry?["installedIconUrl"])) ?? webapp.flatMap(iconOf) ?? text(entry?["appIcon"]),
                version: text(entry?["version"]) ?? installedVersion ?? "",
                author: authorOf(text(entry?["author"]) ?? ""),
                about: about, keywords: texts(entry?["keywords"]).filter { !$0.hasPrefix("signalk-") }, updated: text(entry?["updated"]),
                screenshots: texts(entry?["screenshots"]),
                website: webAddress(entry?["githubUrl"]?.string) ?? webAddress(entry?["npmUrl"]?.string),
                npm: webAddress(entry?["npmUrl"]?.string), categories: categories,
                kind: isPlugin && isApp ? .both : isPlugin ? .plugin : isApp ? .app : nil,
                isWasm: plugin?["type"]?.string == "wasm" || entry?["isWasm"]?.bool == true,
                isDeprecated: entry?["deprecated"]?.bool == true, deprecation: text(entry?["deprecationMessage"]), isListed: entry != nil,
                requires: texts(entry?["requires"]), recommends: texts(entry?["recommends"]),
                downloads: metrics?["downloadsPerWeek"]?.number ?? 0, stars: metrics?["stars"]?.number ?? 0,
                starts: checks.allSatisfy { $0 == "ok" } ? true : checks.contains("fail") ? false : nil,
                installed: installedVersion.map { version in
                    Installed(
                        version: version, isBundled: plugin?["bundled"]?.bool ?? bundledWebapps.contains(id),
                        plugin: plugin.flatMap { plugin in
                            plugin["id"]?.string.map { Running(id: $0, name: text(plugin["name"]) ?? $0, isEnabled: isOn, json: plugin) }
                        },
                        open: isOpenable ? webapp.map(openAddress) : nil, state: plugin.map(stateOf),
                        cantRun: plugin?["type"]?.string == "wasm" && plugin?["state"]?.string == "disabled",
                        status: text(plugin?["statusMessage"]).map { Status(message: $0, isError: false, lastError: nil, lastErrorTime: nil) },
                        update: isUpdateBlocked ? nil : text(update?["version"]), blockedUpdate: isUpdateBlocked ? text(update?["version"]) : nil)
                },
                change: changing[id].map { changeOf($0, isInstalled: installedVersion != nil) })
        }
        return inOrder(all)
    }

    /// By name. Names that differ only by capitals or accents go by their package, so the order is the same on every
    /// device. The store has hundreds, and a name is compared many times over.
    static func inOrder(_ plugins: [Plugin]) -> [Plugin] {
        plugins.map { (name: plain($0.name), plugin: $0) }
            .sorted { $0.name == $1.name ? inCodeOrder($0.plugin.id, $1.plugin.id) : $0.name < $1.name }
            .map(\.plugin)
    }

    /// The same packages with what each plugin says now.
    ///
    /// - Parameter statuses: What the server's plugins and connections report. A connection can have a plugin's ID.
    public static func withStatuses(_ all: [Plugin], _ statuses: JSON?) -> [Plugin] {
        let said = Dictionary(
            (statuses?.array ?? []).filter { $0["statusType"]?.string == "plugin" }.compactMap { status in status["id"]?.string.map { ($0, status) } }
        ) { $1 }
        if said.isEmpty { return all }
        return all.map { plugin in
            guard let id = plugin.installed?.plugin?.id, let status = said[id] else { return plugin }
            var plugin = plugin
            plugin.installed?.status = Status(
                message: status["message"]?.string, isError: status["type"]?.string == "error", lastError: status["lastError"]?.string,
                lastErrorTime: status["lastErrorTimeStamp"]?.string)
            return plugin
        }
    }

    private static func stateOf(_ plugin: JSON) -> State {
        if plugin["data"]?["enabled"]?.bool == true { return .on }
        let hasSettings = plugin["schema"]?["properties"]?.object?.keys.isEmpty == false
        let isSetUp = (plugin["data"]?["configuration"] ?? .null) != .null
        // What comes with the server is there whether or not anyone means to use it.
        return hasSettings && plugin["bundled"]?.bool != true && !isSetUp ? .setup : .off
    }

    private static func changeOf(_ entry: JSON, isInstalled: Bool) -> Change {
        func `is`(_ field: String) -> Bool { entry[field]?.bool == true }
        let kind: Change.Kind = `is`("isRemove") || `is`("isRemoving") ? .uninstall : isInstalled ? .update : .install
        let version = entry["pendingVersion"]?.string.flatMap { $0.isEmpty ? nil : $0 }
        if `is`("isWaiting") { return Change(step: .waiting, kind: kind, version: version) }
        if `is`("isInstalling") || `is`("isRemoving") { return Change(step: .working, kind: kind, version: version) }
        return Change(step: `is`("installFailed") ? .failed : .done, kind: kind, version: version)
    }

    private static func iconOf(_ webapp: JSON) -> String? {
        guard let name = webapp["name"]?.string, let icon = webapp["signalk"]?["appIcon"]?.string, !icon.isEmpty else { return nil }
        let inside = icon.replacing(/^\.?\//, with: "")
        return "/\(name)/\(inside)"
    }

    /// Web apps made to live inside the stock UI have no page of their own, so they open there.
    private static func openAddress(_ webapp: JSON) -> String {
        let name = webapp["name"]?.string ?? ""
        return webapp["keywords"]?.array?.contains("signalk-webapp") == true ? "/\(name)/" : "/admin/#/e/" + name.replacing(/[-@\/]/, with: "_")
    }

    /// Addresses come from package authors, so only ones a browser opens as a web page count.
    public static func webAddress(_ address: String?) -> String? {
        guard let address, ["http://", "https://"].contains(where: address.lowercased().hasPrefix), !address.contains(where: \.isNewline),
            URL(string: address) != nil
        else { return nil }
        return address
    }

    /// "Signal K plugin that logs trips" becomes "Logs trips". Anything that wouldn't read as a sentence is left alone.
    static func shorten(_ about: String) -> String {
        let about = tidy(about)
        // The store has hundreds of descriptions, and few start by saying that they are one.
        let start = about.prefix(40).lowercased()
        guard ["a ", "an ", "the ", "signal", "node ", "server ", "plugin", "webapp"].contains(where: start.hasPrefix),
            start.contains("plugin") || start.contains("webapp")
        else { return capitalized(withoutPrefix(about)) }
        return capitalized(
            withoutPrefix(about.replacing(/^(?i:(an? |the )?(signal ?k )?(node )?(server )?(plugin|webapp)( (that|to|which))[:\s-]+)/, with: "")))
    }

    /// The name without an address after it, as "Ada Lovelace <ada@example.com>" has one.
    private static func authorOf(_ author: String) -> String {
        guard let end = author.firstIndex(where: { $0 == "<" || $0 == "(" }) else { return author }
        return String(author[..<end].reversed().drop(while: \.isWhitespace).reversed())
    }

    /// What a plugin does, in a line under its name. One that only says the name again says nothing.
    private static func lineOf(_ about: String, _ name: String) -> String {
        let line = shorten(about)
        return bare(line) == bare(name) ? "" : line
    }

    /// Without case, accents, spaces or punctuation, so that "Node-RED" and "Node red." are the same.
    private static func bare(_ text: String) -> String {
        String(text.decomposedStringWithCanonicalMapping.unicodeScalars.filter { $0.properties.generalCategory.isLetterOrNumber }).lowercased()
    }
}

extension Unicode.GeneralCategory {
    fileprivate var isLetterOrNumber: Bool {
        switch self {
        case .uppercaseLetter, .lowercaseLetter, .titlecaseLetter, .modifierLetter, .otherLetter, .decimalNumber, .letterNumber, .otherNumber: true
        default: false
        }
    }
}

// MARK: - Finding one among the installed

/// Which of the installed plugins the list shows.
public enum PluginFilter: String, Sendable, CaseIterable, Identifiable {
    case all, on, off, problems

    public var id: String { rawValue }

    public var label: String {
        switch self {
        case .all: "All plugins"
        case .on: "Enabled"
        case .off: "Disabled"
        case .problems: "With problems"
        }
    }

    /// What the page says when it has none.
    public var empty: String {
        switch self {
        case .all: ""
        case .on: "Nothing is enabled"
        case .off: "Nothing is disabled"
        case .problems: "No problems"
        }
    }

    public func matches(_ plugin: Plugin) -> Bool {
        switch self {
        case .all: true
        // A plugin with nothing to enable is always working.
        case .on: plugin.installed.map { ($0.state ?? .on) == .on } ?? false
        case .off: plugin.installed?.state.map { $0 != .on } ?? false
        case .problems: plugin.hasProblem
        }
    }
}

extension Plugin {
    /// Looks through names, short lines, descriptions, keywords and authors.
    ///
    /// - Parameters:
    ///   - rank: What to add for each, by package name, so that the popular come first among equals.
    ///   - within: The category every one of them is in, whose name would otherwise match them all.
    public static func search(_ plugins: [Plugin], rank: [String: Double] = [:], within: Int? = nil, starters: StarterSet = .shared) -> TextSearch<Plugin> {
        TextSearch(plugins) { plugin in
            let category = plugin.category == within ? "" : plugin.category.flatMap { starters.categories.indices.contains($0) ? starters.categories[$0] : nil } ?? ""
            return .init(
                name: plugin.name, line: plugin.line, other: ([plugin.id, plugin.about, plugin.author] + plugin.keywords + [category]).joined(separator: " "),
                id: plugin.id)
        } boost: { (rank[$0.id] ?? 0) + ($0.inStarterSet ? 1 : 0) }
    }

    /// The installed page's groups, in order, without the empty ones. One that isn't installed yet is on its way.
    public static func groups(_ found: [Plugin]) -> [(title: String, plugins: [Plugin])] {
        let isNew = { (plugin: Plugin) in plugin.installed == nil }
        let needsSetup = { (plugin: Plugin) in plugin.installed?.state == .setup }
        return [
            ("New", found.filter(isNew)), ("Needs setup", found.filter(needsSetup)),
            ("Installed", found.filter { !isNew($0) && !needsSetup($0) })
        ].filter { !$0.1.isEmpty }
    }
}

// MARK: - What the server has said

/// The packages on the boat and in its store, kept up to date with what the server says.
public struct Plugins: Sendable {
    private var plugins: JSON?
    private var webapps: JSON?
    private var store: JSON?
    private var statuses: JSON?
    /// What was known of each package someone asked to install, when they asked.
    private var held: [String: Plugin?] = [:]
    private var removing: Set<String> = []
    /// Every package, before what each says now. The store has hundreds, and a status can change every second.
    private var listed: [Plugin] = []

    /// Every package the server knows about, installed or not, by name.
    public private(set) var all: [Plugin] = []
    public private(set) var installed: [Plugin] = []
    /// Those being installed, updated or removed, or that were since Signal K started.
    public private(set) var changed: [Plugin] = []

    /// How popular each is, by package name, and the store's two short lists. Only a change of packages changes them.
    public private(set) var rank: [String: Double] = [:]
    public private(set) var popular: [Plugin] = []
    public private(set) var recent: [Plugin] = []
    /// Both, before what is held.
    private var offered: (popular: [Plugin], recent: [Plugin]) = ([], [])

    /// The plugins that can answer questions about the past, by their own IDs, and the one answering now.
    public private(set) var history: (ids: [String], inUse: String?) = ([], nil)

    public init() {}

    /// The store can't say what there is to install, as without the internet.
    public var isOffline: Bool { store?["storeAvailable"]?.bool == false }

    /// The server hasn't said yet what its store has.
    public var isStorePending: Bool { store == nil }

    /// The server hasn't said yet which plugins and web apps it has.
    public var isPending: Bool { plugins == nil || webapps == nil }

    public mutating func hear(plugins: JSON, webapps: JSON) {
        if plugins == self.plugins, webapps == self.webapps { return }
        (self.plugins, self.webapps) = (plugins, webapps)
        list()
    }

    /// What was just saved for a plugin, by its own ID, so that it shows before the server lists its plugins again.
    public mutating func hear(saved options: JSON, plugin id: String) {
        guard let list = plugins?.array else { return }
        plugins = .array(list.map { one in one["id"]?.string == id ? one.writing(options, at: ["data"]) : one })
        self.list()
    }

    public mutating func hear(store: JSON) {
        self.store = store
        list()
    }

    /// The packages someone asked to install here, of which the server hasn't said yet what became. Each counts as
    /// being installed until the store lists it as changing, so that a restart that waits for it has its reason on
    /// screen. One that the store leaves out meanwhile, as a server without the internet does, stays as it was known.
    ///
    /// - Parameter removing: Those of them that are being uninstalled.
    public mutating func hear(held: Set<String>, removing: Set<String> = []) {
        if held == Set(self.held.keys), removing == self.removing { return }
        self.removing = removing
        self.held = Dictionary(uniqueKeysWithValues: held.map { id in (id, self.held[id].flatMap(\.self) ?? listed.first { $0.id == id }) })
        say()
    }

    /// An event from the server. Says whether it changed anything.
    public mutating func hear(event: JSON) -> Bool {
        guard let data = event["data"] else { return false }
        switch event["type"]?.string {
        case "PROVIDERSTATUS":
            if data == statuses { return false }
            statuses = data
            say()
        case "HISTORYPROVIDERS":
            let heard = (data["ids"]?.array?.compactMap(\.string) ?? [], data["defaultId"]?.string.flatMap { $0.isEmpty ? nil : $0 })
            if heard == history { return false }
            history = heard
        case "APP_STORE_CHANGED":
            // It leaves out what can be installed.
            guard var known = store?.object, let heard = data.object else { return false }
            for key in ["installed", "installing", "updates", "serverUpdate", "canUpdateServer"] { known[key] = heard[key] }
            store = .object(known)
            list()
        default: return false
        }
        return true
    }

    private mutating func list() {
        listed = Plugin.all(plugins: plugins, webapps: webapps, store: store)
        rank = Plugin.rank(listed)
        offered = Plugin.offered(listed, rank: rank)
        // The store can leave one out later, and then it stays as it was last listed.
        for plugin in listed where held[plugin.id] != nil { held[plugin.id] = plugin }
        say()
    }

    private mutating func say() {
        all = Plugin.withStatuses(listed, statuses)
        (popular, recent) = offered
        if !held.isEmpty {
            // What the store says of one that waits or is under way comes first. How an earlier try ended doesn't:
            // this one is on its way.
            func underWay(_ plugin: Plugin) -> Plugin {
                guard held[plugin.id] != nil, plugin.change?.step != .working, plugin.change?.step != .waiting else { return plugin }
                var plugin = plugin
                plugin.change = Plugin.Change(step: .working, kind: removing.contains(plugin.id) ? .uninstall : plugin.installed == nil ? .install : .update)
                return plugin
            }
            let known = Set(all.map(\.id))
            let leftOut = held.keys.filter { !known.contains($0) }.compactMap { held[$0]?.map { plugin in var plugin = plugin; plugin.change = nil; return plugin } }
            (all, popular, recent) = (Plugin.inOrder(all + leftOut).map(underWay), popular.map(underWay), recent.map(underWay))
        }
        installed = all.filter { $0.installed != nil }
        changed = all.filter { $0.change != nil }
    }
}
