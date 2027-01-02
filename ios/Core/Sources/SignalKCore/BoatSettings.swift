/// The boat's settings, as an admin sees them listed. The web's `settingsGroups` lists the same ones, and the contract compares them.
public enum BoatSettings {
    public struct Group: Sendable, Equatable {
        public let title: String?
        /// Starts with Signal K's version and with restarting it.
        public let hasVersion: Bool
        public let pages: [Page]
    }

    /// A page the web UI has. The app opens it there, unless it draws it itself.
    public struct Page: Sendable, Equatable {
        public let title: String
        public let address: String
    }

    /// The pages the app has one of its own for, by their address in the web UI. It also draws the ones in `SettingsFile.drawn`.
    public enum OwnPage: String, CaseIterable, Sendable {
        case users = "/settings/users"
        case devices = "/settings/devices"
        case priority = "/settings/priority"
        case units = "/settings/units"
        case connections = "/settings/connections"
    }

    /// Whether the boat has the web UI.
    public enum WebUI: Sendable, CaseIterable {
        /// It is still being asked.
        case waiting
        case there, missing
        /// It was asked and gave no answer.
        case unanswered
    }

    /// An installed plugin, by its package name and the name it is shown by.
    public struct Plugin: Sendable, Equatable {
        public let id: String
        public let name: String
    }

    /// Where the web UI has Signal K's version and its update.
    public static let versionPage = "/settings/server?setting=version"

    /// - Parameters:
    ///   - version: Signal K's, once it is known.
    ///   - plugins: the installed ones, in the order they are listed.
    ///   - webUI: nothing is listed while it is being asked about, so that no row moves once the answer comes. Without it there
    ///     are only the pages that the app draws itself, which need nothing installed on the boat.
    public static func groups(isSecure: Bool, version: String?, plugins: [Plugin] = [], webUI: WebUI = .there) -> [Group] {
        let all = allGroups(isSecure: isSecure, version: version, plugins: plugins)
        switch webUI {
        case .waiting: return []
        case .there: return all
        case .missing, .unanswered: break
        }
        return all.map { group in
            Group(title: group.title, hasVersion: false, pages: group.pages.filter { OwnPage(rawValue: $0.address) != nil || SettingsFile.drawn(at: $0.address) != nil })
        }.filter { !$0.pages.isEmpty }
    }

    private static func allGroups(isSecure: Bool, version: String?, plugins: [Plugin]) -> [Group] {
        func group(_ title: String?, hasVersion: Bool = false, _ pages: [(String, String)]) -> Group {
            Group(title: title, hasVersion: hasVersion, pages: pages.map { Page(title: $0, address: "/settings/\($1)") })
        }
        return [
            group(nil, [("Boat", "boat"), ("GPS antennas", "antennas")] + (isSecure ? [("Background", "background")] : [])),
            group("People and devices", (isSecure ? [("Users", "users"), ("Devices", "devices")] : []) + [("Security", "security")]),
            group(
                "Data",
                [("Connections", "connections"), ("Source priority", "priority"), ("Data timeouts", "timeouts"), ("Units", "units")]
                    + (saysWhoKeepsHistory(version) ? [("History", "history")] : [])),
            group(
                "Server", hasVersion: true,
                [("Network", "network"), ("Server log", "server-log"), ("Data logs", "data-logs"), ("Backups", "backups"), ("Server features", "features")])
        ] + (plugins.isEmpty ? [] : [Group(title: "Plugins", hasVersion: false, pages: plugins.map { Page(title: $0.name, address: "/plugins/\($0.id.asWebPathPart)") })])
    }

    /// Signal K says which plugins keep history since 2.31, its test versions included.
    private static func saysWhoKeepsHistory(_ version: String?) -> Bool {
        let numbers = (version ?? "").split(separator: ".").prefix(2).compactMap { Int($0) }
        return numbers.count < 2 || (numbers[0], numbers[1]) >= (2, 31)
    }
}
