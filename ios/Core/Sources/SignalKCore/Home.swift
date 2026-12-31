import Foundation

/// Something installed on the server that has a page of its own to open.
public struct WebApp: Sendable, Equatable, Identifiable, Hashable {
    /// Its package name.
    public let id: String
    public let name: String
    /// Where its icon is on the server, if it has one.
    public let icon: String?
    /// Where its page is on the server.
    public let open: String

    /// The web UI and the stock admin UI are apps to the server, but opening either from here leads nowhere new.
    private static let hidden: Set = ["signalk-ui", "@signalk/server-admin-ui"]
    /// Where the web UI answers while it is on.
    public static let webUI = "/ui/"

    /// One of the web UI's pages, for what the app has no page of its own for. Without the web UI, the stock one stands in.
    public static func page(_ address: String, named name: String, hasWebUI: Bool) -> WebApp {
        // Version 0.1.0 of the web UI has plugins under another address, which later ones send on to theirs.
        // Version 0.2.0 has Signal K's version on the first page of Settings.
        let known = address == BoatSettings.versionPage
            ? "/settings?setting=version" : address.replacing(/^\/plugins(?=\/|$)/, with: "/addons")
        return WebApp(id: address, name: name, icon: nil, open: hasWebUI ? "\(webUI)#\(known)" : "/admin/")
    }

    /// Where the boat's settings are without the web UI.
    public static let standardAdmin = WebApp(id: "admin", name: "Standard admin UI", icon: nil, open: "/admin/")

    /// Signal K's documentation.
    public static let help = WebApp(id: "help", name: "Help", icon: nil, open: "/documentation/")

    /// Whether it is a page of the web UI.
    public var isWebUI: Bool { open.hasPrefix(Self.webUI) }

    private init(id: String, name: String, icon: String?, open: String) {
        self.id = id
        self.name = name
        self.icon = icon
        self.open = open
    }

    /// Every app in the server's list, by name.
    public static func all(_ webapps: JSON) -> [WebApp] {
        // Names that differ only by capitals or accents keep the server's order, which Swift's own sort doesn't promise.
        (webapps.array ?? []).compactMap(WebApp.init).filter { !hidden.contains($0.id) }.enumerated()
            .sorted { a, b in
                let (x, y) = (plain(a.element.name), plain(b.element.name))
                return x == y ? a.offset < b.offset : x < y
            }
            .map(\.element)
    }

    private init?(_ webapp: JSON) {
        guard let id = webapp["name"]?.string else { return nil }
        self.id = id
        name = packageName(id, given: webapp["signalk"]?["displayName"]?.string)
        icon = webapp["signalk"]?["appIcon"]?.string.flatMap { path in
            if path.isEmpty { return nil }
            let inside = path.replacing(/^\.?\//, with: "")
            return "/\(id)/\(inside)"
        }
        // One made to live inside the stock UI has no page of its own, so it opens there.
        let hasPage = webapp["keywords"]?.array?.contains(.string("signalk-webapp")) == true
        open = hasPage ? "/\(id)/" : "/admin/#/e/" + id.replacing(/[-@\/]/, with: "_")
    }
}

/// What is on Home: the web apps on the server, and how someone arranged them among widgets.
public struct Home: Sendable, Equatable {
    public enum Item: Sendable, Equatable, Identifiable {
        case app(WebApp)
        case widget(Widget)

        public var id: String {
            switch self {
            case .app(let app): app.id
            case .widget(let widget): widget.id
            }
        }

        public var size: CellSize { if case .widget(let widget) = self { widget.size } else { .small } }

        /// Whether two saved values say the same, in whatever order each has its fields.
        private func says(_ one: JSON?, _ two: JSON?) -> Bool {
            switch (one, two) {
            case (.object(let a)?, .object(let b)?): Set(a.keys) == Set(b.keys) && a.keys.allSatisfy { says(a[$0], b[$0]) }
            case (.array(let a)?, .array(let b)?): a.count == b.count && zip(a, b).allSatisfy { says($0, $1) }
            default: one == two
            }
        }

        /// Two widgets that say the same, whatever their size.
        fileprivate func isSame(as other: Item) -> Bool {
            guard case .widget(let one) = self, case .widget(let two) = other else { return false }
            return one.kind == two.kind && ["paths", "root", "options"].allSatisfy { says(one.fields[$0], two.fields[$0]) }
        }
    }

    /// Every app the server has, by name, whether or not Home shows it.
    public let installed: [WebApp]
    /// This person's arrangement, else the boat's. Missing until someone arranges Home.
    private let arranged: [Item]?

    /// Several pages can be saved, and this has what is on all of them, from first to last. An app that was uninstalled
    /// keeps its place in what is saved, for when it comes back.
    ///
    /// - Parameters:
    ///   - own: What the server keeps of Home for this person.
    ///   - boat: What it keeps for everyone.
    public init(installed: [WebApp], own: JSON?, boat: JSON?) {
        self.installed = installed
        let byID = Dictionary(installed.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        var shown: Set<String> = []
        arranged = (Self.saved(own) ?? Self.saved(boat))?.compactMap { kind, id, item -> Item? in
            switch kind {
            case "app": byID[id].map(Item.app)
            // The web can show an app in place on a page. Here that is its icon.
            case "frame": item["app"]?.string.flatMap { byID[$0] }.map(Item.app)
            case "widget": .widget(Widget(id: id, item))
            default: nil
            }
        }.filter { shown.insert($0.id).inserted }.reduce(into: []) { list, item in
            // Pages on the web can show the same thing twice. In one list it is there once.
            if !list.contains(where: { $0.isSame(as: item) }) { list.append(item) }
        }
    }

    /// Whether it shows anything of the boat's data, or would if the boat reports it.
    public var readsData: Bool {
        arranged?.contains { if case .widget = $0 { true } else { false } } ?? true
    }

    /// Whether someone arranged it. Until then, what is on it depends on what the boat reports.
    public var isArranged: Bool { arranged != nil }

    /// Everything on it, in order. One that nobody has arranged starts with a few of the numbers the boat reports.
    public func items(_ data: BoatData?) -> [Item] {
        guard let arranged else {
            let reported = data?.items ?? [:]
            let live = reported.filter { $0.value.value != .null }
            return Self.starters(Set(reported.keys), live: Set(live.keys)).map { .widget(Widget(number: $0)) } + installed.map(Item.app)
        }
        return arranged
    }

    /// What most boats report and most people look for first. Each line is one number, from the first of its paths with a
    /// value, or else the first the boat reports.
    private static let starters = [
        ["navigation.speedOverGround", "navigation.speedThroughWater"],
        ["navigation.courseOverGroundTrue", "navigation.headingTrue", "navigation.headingMagnetic"],
        ["environment.wind.speedApparent", "environment.wind.speedTrue"],
        ["environment.depth.belowTransducer", "environment.depth.belowKeel", "environment.depth.belowSurface"]
    ]

    static func starters(_ reported: Set<String>, live: Set<String> = []) -> [String] {
        starters.compactMap { $0.first(where: live.contains) ?? $0.first(where: reported.contains) }
    }

    /// What someone saved, from every page. Anything can be in the server's storage, so what has the wrong shape is passed
    /// over, and an ID that is there twice counts once.
    private static func saved(_ home: JSON?) -> [(kind: String, id: String, item: JSON)]? {
        guard let pages = home?["pages"]?.array else { return nil }
        var seen: Set<String> = []
        return pages.flatMap { $0["items"]?.array ?? [] }.compactMap { item in
            guard let id = item["id"]?.string, let kind = item["type"]?.string, seen.insert(id).inserted else { return nil }
            return (kind, id, item)
        }
    }
}

/// What a package is called: the name we wrote, then its own, then one made from the package name.
func packageName(_ id: String, given: String?, fallback: String? = nil) -> String {
    if let ours = appNames[id] { return ours }
    if let given, !given.isEmpty { return withoutPrefix(given) }
    return fallback.flatMap { $0.isEmpty ? nil : $0 } ?? nameFromPackage(id)
}

/// "Signal K Tides" becomes "Tides". "SignalK to SeaTalk" stays, since "to SeaTalk" isn't a name.
private func withoutPrefix(_ name: String) -> String {
    let tidy = name.split(whereSeparator: \.isWhitespace).joined(separator: " ")
    return tidy.replacing(/^(?i:signal ?k[- ]+)(?=[A-Z0-9])/, with: "")
}

private func nameFromPackage(_ id: String) -> String {
    let words = id.replacing(/^@[^\/]+\//, with: "").replacing(/^signalk-/, with: "")
        .replacing(/-(plugin|signalk)$/, with: "").replacing(/[-_]+/, with: " ")
    return words.prefix(1).uppercased() + words.dropFirst()
}
