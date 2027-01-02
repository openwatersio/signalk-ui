import Foundation

// What the store offers, as the web puts it in order in src/plugins/catalog.ts. docs/features/plugins.md says why.

extension Plugin {
    /// How many entries a short list has at most.
    static let shortList = 12

    /// Weekly downloads, GitHub stars, and how many other plugins recommend it, weighted equally. Each is on a log scale
    /// and measured against the highest, so one huge number can't decide it.
    public static func rank(_ plugins: [Plugin]) -> [String: Double] {
        var recommendations: [String: Double] = [:]
        for plugin in plugins { for id in plugin.recommends { recommendations[id, default: 0] += 1 } }
        let signals = plugins.map { plugin in [plugin.downloads, plugin.stars, recommendations[plugin.id] ?? 0].map { log2(1 + $0) } }
        // What ships with the server is downloaded along with it, which would flatten everyone else.
        let highest = (0..<3).map { i in
            zip(plugins, signals).filter { $0.0.installed?.isBundled != true }.map { $0.1[i] }.reduce(1, max)
        }
        var rank: [String: Double] = [:]
        for (plugin, signal) in zip(plugins, signals) {
            rank[plugin.id] = zip(signal, highest).reduce(0) { $0 + min(1, $1.0 / $1.1) }
        }
        return rank
    }

    /// The most popular of those that can be installed, then those of the starter set that changed last.
    public static func offered(_ plugins: [Plugin], rank: [String: Double]) -> (popular: [Plugin], recent: [Plugin]) {
        let offered = plugins.filter { $0.installed == nil && !$0.isDeprecated }
        let popular = Array(inOrder(offered) { rank[$0.id] ?? 0 > rank[$1.id] ?? 0 }.prefix(shortList))
        let shown = Set(popular.map(\.id))
        let recent = offered.filter { plugin in
            plugin.inStarterSet && plugin.icon != nil && plugin.starts == true && !shown.contains(plugin.id)
                && (plugin.name + plugin.line).range(of: "beta|experimental", options: [.regularExpression, .caseInsensitive]) == nil
        }
        return (popular, Array(inOrder(recent) { $0.updated ?? "" > $1.updated ?? "" }.prefix(shortList)))
    }

    /// Everything in one of the starter set's categories, installed or not: the starter set's own first, then by rank.
    public static func inCategory(_ category: Int, of plugins: [Plugin], rank: [String: Double]) -> [Plugin] {
        inOrder(plugins.filter { $0.category == category }) {
            $0.inStarterSet != $1.inStarterSet ? $0.inStarterSet : rank[$0.id] ?? 0 > rank[$1.id] ?? 0
        }
    }

    /// Equals stay in the order they came in.
    private static func inOrder(_ plugins: [Plugin], by isBefore: (Plugin, Plugin) -> Bool) -> [Plugin] {
        plugins.enumerated().sorted { isBefore($0.element, $1.element) || (!isBefore($1.element, $0.element) && $0.offset < $1.offset) }
            .map(\.element)
    }

    // MARK: - Installing

    /// What ends its row in the store: what is happening to it, or that the boat has it.
    public var storeMark: String? { change?.words ?? (installed == nil ? nil : "Installed") }

    /// What the server installs first, without asking, by name. One the store doesn't know goes by its package name.
    ///
    /// - Parameter required: What the store's details say it requires. The list of the whole store can leave that out
    ///   until the server has looked each package up, and the server installs by the details.
    public func comesAlong(among plugins: [Plugin], required: [String]? = nil) -> [String] {
        (required ?? requires).compactMap { id in
            let other = plugins.first { $0.id == id }
            return other?.installed == nil ? other?.name ?? id : nil
        }
    }

    /// For the question asked before installing.
    public static func alongWith(_ names: [String]) -> String {
        "It needs \(names.formatted(.list(type: .and).locale(Locale(identifier: "en")))), which \(names.count > 1 ? "are" : "is") installed with it."
    }

    /// The version an update installs: the newer one the store lists, or after a change that failed the newest one,
    /// when that is newer than what is installed. Signal K leaves a plugin out of its updates while it lists it as
    /// changing, a failed change included. An older version is never an update: it is chosen among the versions.
    public var updateVersion: String? {
        if let update = installed?.update { return change.map { $0.step == .failed } ?? true ? update : nil }
        guard let installed, installed.blockedUpdate == nil, let change, change.kind == .update, change.step == .failed else { return nil }
        return PluginVersions.compare(version, installed.version) > 0 ? version : nil
    }

    /// What the button that began a change says while it happens.
    public var changeInProgress: String? {
        guard let change, change.isBusy else { return nil }
        return change.step == .waiting ? "Waiting…" : change.words + "…"
    }
}
