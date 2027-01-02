/// The boat's settings, as an admin sees them listed. The web's `settingsGroups` lists the same ones, and the contract compares them.
public enum BoatSettings {
    public struct Group: Sendable, Equatable {
        public let title: String?
        /// Starts with Signal K's version and with restarting it.
        public let hasVersion: Bool
        public let pages: [Page]
    }

    /// A page the web UI has. The app opens it there.
    public struct Page: Sendable, Equatable {
        public let title: String
        public let address: String
    }

    /// Where the web UI has Signal K's version and its update.
    public static let versionPage = "/settings/server?setting=version"

    /// Where the web UI has the choice of who keeps history.
    public static let historyPage = "/settings/history"

    /// - Parameter version: Signal K's, once it is known.
    public static func groups(isSecure: Bool, version: String?) -> [Group] {
        func group(_ title: String?, hasVersion: Bool = false, _ pages: [(String, String)]) -> Group {
            Group(title: title, hasVersion: hasVersion, pages: pages.map { Page(title: $0, address: "/settings/\($1)") })
        }
        return [
            group(nil, [("Boat", "boat"), ("GPS antennas", "antennas")] + (isSecure ? [("Home background", "background")] : [])),
            group("People and devices", (isSecure ? [("Users", "users"), ("Devices", "devices")] : []) + [("Security", "security")]),
            group(
                "Data",
                [("Connections", "connections"), ("Source priority", "priority"), ("Data timeouts", "timeouts"), ("Units", "units")]
                    + (saysWhoKeepsHistory(version) ? [("History", "history")] : [])),
            group(
                "Server", hasVersion: true,
                [("Network", "network"), ("Server log", "server-log"), ("Data logs", "data-logs"), ("Backups", "backups"), ("Server features", "features")])
        ]
    }

    /// Signal K says which plugins keep history since 2.31, its test versions included.
    public static func saysWhoKeepsHistory(_ version: String?) -> Bool {
        let numbers = (version ?? "").split(separator: ".").prefix(2).compactMap { Int($0) }
        return numbers.count < 2 || (numbers[0], numbers[1]) >= (2, 31)
    }
}
