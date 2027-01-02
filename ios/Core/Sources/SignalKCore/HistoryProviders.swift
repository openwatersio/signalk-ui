/// The plugins that can answer questions about the past, by the names people know them by.
public struct HistoryProviders: Sendable, Equatable {
    public struct Provider: Sendable, Equatable, Identifiable {
        public let id: String
        public let name: String
        let isInstalled: Bool
        let isDisabled: Bool
        /// The web UI's address for it.
        let page: String?

        /// One that is enabled can be running and still not keep history.
        fileprivate var away: String { isDisabled ? "isn’t running" : "isn’t keeping history" }
    }

    public let all: [Provider]
    /// The one chosen has just started, or is about to, and the server gives it a moment before it counts as missing.
    let isStarting: Bool
    /// The one answering now.
    public let inUse: Provider?
    /// The one chosen, when it isn't running. It may not be installed any more.
    let missing: Provider?

    /// The one to mark as chosen. One that only stands in for another isn't, so that choosing it is a change too.
    public var chosen: String? { missing == nil ? inUse?.id : nil }
    /// Whether choosing it changes anything, and the server would take it.
    public func canChoose(_ id: String) -> Bool { id != chosen && all.contains { $0.id == id } }
    public var canChange: Bool { all.contains { canChoose($0.id) } }
}

/// What the page for choosing who keeps history shows.
public enum HistoryPage: Sendable, Equatable {
    /// This Signal K doesn't say which plugins keep history.
    case tooOld
    case waiting
    case nothing(Nothing)
    /// - Parameter notice: Why the one in use isn't the one chosen.
    case choice(HistoryProviders, notice: Notice?)

    /// No plugin keeps any, and where that can be changed.
    public struct Nothing: Sendable, Equatable {
        public let title: String
        public let text: String
        public let action: String
        /// The web UI's address for it.
        public let page: String
    }

    public struct Notice: Sendable, Equatable {
        public let text: String
        /// The web UI's address for the plugin it is about, when that has a page.
        public let page: String?
    }

    /// - Parameters:
    ///   - version: Signal K's, once it is known.
    ///   - providers: Missing until the server has said.
    public init(version: String?, providers: HistoryProviders?) {
        guard BoatSettings.saysWhoKeepsHistory(version) else { self = .tooOld; return }
        guard let providers, !providers.isStarting else { self = .waiting; return }
        let missing = providers.missing
        if providers.all.isEmpty {
            let lost = missing.flatMap { $0.isInstalled ? $0 : nil }
            self = .nothing(
                Nothing(
                    title: lost.map { "\($0.name) \($0.away)" } ?? "Nothing is keeping history",
                    text: lost.map { "\($0.isDisabled ? "Enable it to get history back. " : "")No other installed plugin keeps history." }
                        ?? "Install a plugin that keeps history, and enable it.",
                    action: missing?.page == nil ? "Find a plugin" : missing!.name, page: missing?.page ?? "/plugins/add?q=history"))
            return
        }
        guard let missing, let inUse = providers.inUse else { self = .choice(providers, notice: nil); return }
        let standIn = "so \(inUse.name) is in use for now."
        let notice =
            missing.isInstalled
                ? Notice(
                    text: "\(missing.name) \(missing.away), \(standIn)" + (missing.isDisabled ? " \(missing.name) takes over when it’s enabled." : ""),
                    page: missing.page)
                : Notice(text: "The chosen plugin isn’t installed, \(standIn) Choose one to keep.", page: nil)
        self = .choice(providers, notice: notice)
    }
}
