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

/// One of the dashboards someone made on the web: a place in the main menu, with what is on it in the order of its list.
public struct Dashboard: Sendable, Equatable, Identifiable {
    /// What tells it from the others, and stays when it is renamed or moved.
    public let id: String
    public let name: String
    /// One of `icons`, or none for a plain one.
    public let icon: String?
    public let items: [Home.Item]

    /// The icons a dashboard can have, by the name saved with it.
    public static let icons = [
        "home", "sailboat", "wind", "compass", "map", "anchor", "gauge", "battery", "droplet", "engine", "thermometer", "cloud",
        "lightbulb", "fish", "wrench", "star"
    ]
}

/// What a bar along the bottom has room for of the main menu, as the iPad has in a narrow window.
public enum MainMenu {
    /// It has room for five places.
    private static let most = 5

    /// How many of the places before Notifications it shows. With more than five in all, the last two are
    /// Notifications and More, which has the rest.
    public static func countInBar(_ before: Int) -> Int { before + 2 <= most ? before : most - 2 }
}

/// What is on Home: the web apps on the server, and the dashboards someone arranged them on among widgets.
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
    }

    /// Every app the server has, by name, whether or not a dashboard shows it.
    public let installed: [WebApp]
    /// This person's dashboards, else the boat's. Missing until someone arranges Home.
    private let arranged: [Dashboard]?

    /// What the first dashboard is, until someone names it or gives it another icon.
    private static let first = "home"
    private static let firstName = "Home"

    /// An app that was uninstalled keeps its place in what is saved, for when it comes back.
    ///
    /// - Parameters:
    ///   - own: What the server keeps of Home for this person.
    ///   - boat: What it keeps for everyone.
    public init(installed: [WebApp], own: JSON?, boat: JSON?) {
        self.installed = installed
        guard let pages = [own, boat].lazy.compactMap({ $0?["pages"] }).first(where: { $0.array != nil }) else {
            arranged = nil
            return
        }
        let saved = Arrangement.dashboards(pages)
        if saved.isEmpty {
            arranged = [Dashboard(id: Self.first, name: Self.firstName, icon: Self.first, items: [])]
            return
        }
        let byID = Dictionary(installed.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        let ids = Self.idsOf(saved.map(\.page))
        arranged = saved.enumerated().map { index, each in
            var shown: Set<String> = []
            let items = each.items.compactMap { item -> Item? in
                guard let id = item["id"]?.string else { return nil }
                return switch item["type"]?.string {
                case "app": byID[id].map(Item.app)
                // The web can show an app in place on a dashboard. Here that is its icon.
                case "frame": item["app"]?.string.flatMap { byID[$0] }.map(Item.app)
                case "widget": .widget(Widget(id: id, item))
                default: nil
                }
            }.filter { shown.insert($0.id).inserted }
            let name = Self.text(each.page["name"]) ?? (index == 0 ? Self.firstName : "Dashboard \(index + 1)")
            // The one everybody starts with has a house until it is given another, wherever it is moved.
            let saved = each.page["icon"]?.string.flatMap { Dashboard.icons.contains($0) ? $0 : nil }
            return Dashboard(id: ids[index], name: name, icon: saved ?? (ids[index] == Self.first ? Self.first : nil), items: items)
        }
    }

    private static func text(_ value: JSON?) -> String? {
        guard let text = value?.string?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty else { return nil }
        return text
    }

    /// What tells each dashboard apart, in order. One saved without an id, or with one another already has, is called by
    /// where it is, as the web's addresses call it.
    private static func idsOf(_ pages: [JSON]) -> [String] {
        // Every id that was saved is spoken for first, so one called by its place never takes another's own.
        var seen: Set<String> = []
        let own = pages.map { page in text(page["id"]).flatMap { seen.insert($0).inserted ? $0 : nil } }
        return own.enumerated().map { index, id in
            if let id { return id }
            let place = "page-\(index + 1)"
            var made = index == 0 && !seen.contains(first) ? first : place
            var more = 2
            while seen.contains(made) {
                made = "\(place)-\(more)"
                more += 1
            }
            seen.insert(made)
            return made
        }
    }

    /// Whether it shows anything of the boat's data, or would if the boat reports it.
    public var readsData: Bool {
        arranged?.contains { $0.items.contains { if case .widget = $0 { true } else { false } } } ?? true
    }

    /// Whether someone arranged it. Until then, what is on it depends on what the boat reports.
    public var isArranged: Bool { arranged != nil }

    /// The dashboards, in the order of the main menu. There is always one. Until someone arranges Home it is the only one,
    /// and starts with a few of the numbers the boat reports.
    public func dashboards(_ data: BoatData?) -> [Dashboard] {
        if let arranged { return arranged }
        let reported = data?.items ?? [:]
        let live = reported.filter { $0.value.value != .null }
        let items = Self.starters(Set(reported.keys), live: Set(live.keys)).map { Item.widget(Widget(number: $0)) } + installed.map(Item.app)
        return [Dashboard(id: Self.first, name: Self.firstName, icon: Self.first, items: items)]
    }

    /// Everything on every dashboard as one list, each thing once.
    public func items(_ data: BoatData?) -> [Item] {
        var seen: Set<String> = []
        return dashboards(data).flatMap(\.items).filter { seen.insert($0.id).inserted }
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
}

/// What a package is called: the name we wrote, then its own, then one made from the package name.
func packageName(_ id: String, given: String?, fallback: String? = nil) -> String {
    if let ours = appNames[id] { return ours }
    if let given, !given.isEmpty { return withoutPrefix(given) }
    return fallback.flatMap { $0.isEmpty ? nil : $0 } ?? nameFromPackage(id)
}

/// "Signal K Tides" becomes "Tides". "SignalK to SeaTalk" stays, since "to SeaTalk" isn't a name.
func withoutPrefix(_ name: String) -> String {
    let name = tidy(name)
    // The store has hundreds of names, and few start this way.
    guard name.prefix(6).lowercased() == "signal" else { return name }
    return name.replacing(/^(?i:signal ?k[- ]+)(?=[A-Z0-9])/, with: "")
}

/// With one space between words, and none around them.
func tidy(_ text: String) -> String { text.split(whereSeparator: \.isWhitespace).joined(separator: " ") }

func nameFromPackage(_ id: String) -> String {
    var name = Substring(id)
    // Without whose it is, and without saying that it is a plugin for Signal K.
    if name.hasPrefix("@"), let slash = name.firstIndex(of: "/"), slash > name.index(after: name.startIndex) { name = name[name.index(after: slash)...] }
    if name.hasPrefix("signalk-") { name = name.dropFirst(8) }
    for ending in ["-plugin", "-signalk"] where name.hasSuffix(ending) {
        name = name.dropLast(ending.count)
        break
    }
    var words = ""
    var isBetween = false
    for character in name {
        if character == "-" || character == "_" {
            if !isBetween { words.append(" ") }
            isBetween = true
        } else {
            words.append(character)
            isBetween = false
        }
    }
    return words.prefix(1).uppercased() + words.dropFirst()
}
