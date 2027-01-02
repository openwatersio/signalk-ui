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
    /// Whether more may be on it once the boat's data has been read.
    public let isWaiting: Bool
    /// How much space is around everything on it.
    public let spacing: Spacing
    /// What is on it as the web would save it, and the apps that decide which icons show.
    private let page: JSON
    private let installed: [WebApp]

    init(id: String, name: String, icon: String?, items: [Home.Item], isWaiting: Bool, page: JSON, installed: [WebApp]) {
        self.id = id
        self.name = name
        self.icon = icon
        self.items = items
        self.isWaiting = isWaiting
        self.page = page
        self.installed = installed
        // Loose where none is saved: versions 0.1 and 0.2 had more space, and save none.
        spacing = page["spacing"]?.string.flatMap(Spacing.init) ?? .loose
    }

    /// The names are the web's, as it saves them.
    public enum Spacing: String, Sendable { case none, tight, loose }

    /// Something in its place on a screen with room for the whole dashboard.
    public struct Placed: Sendable, Equatable, Identifiable {
        public enum Content: Sendable, Equatable {
            case item(Home.Item)
            /// An app that someone put there to run in place. Missing when it is no longer on the boat.
            case pane(WebApp?, name: String)
        }

        public let id: String
        public let content: Content
        public let place: DashboardPlace
    }

    /// Everything on it as a list in columns, as a screen without room for the whole dashboard has it. A later thing moves up
    /// into a gap it fits.
    public func listed(columns: Int) -> [Placed] {
        zip(items, HomeGrid.places(items.map(\.size), columns: columns)).map { item, cell in
            let place = DashboardPlace(cell.column, cell.row, min(item.size.columns, columns), item.size.rows)
            return Placed(id: item.id, content: .item(item), place: place)
        }
    }

    /// Everything on it where the web has it on this grid, in reading order.
    public func placed(on grid: DashboardGrid) -> [Placed] {
        let places = Arrangement.of(pages: .array([page]), on: 0, installed: installed, grid: grid)
        return (page["items"]?.array ?? []).compactMap { item -> Placed? in
            guard let id = item["id"]?.string, let place = places[id] else { return nil }
            switch item["type"]?.string {
            case "app": return installed.first { $0.id == id }.map { Placed(id: id, content: .item(.app($0)), place: place) }
            case "frame":
                let app = item["app"]?.string ?? ""
                let found = installed.first { $0.id == app }
                return Placed(id: id, content: .pane(found, name: found?.name ?? packageName(app, given: nil)), place: place)
            case "widget": return Placed(id: id, content: .item(.widget(Widget(id: id, item).filling(place))), place: place)
            default: return nil
            }
        }
        .sorted { ($0.place.row, $0.place.column) < ($1.place.row, $1.place.column) }
    }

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
    /// This person's dashboards, else the boat's, as they were saved. Missing until someone arranges Home.
    public let saved: SavedDashboards?
    /// Whether what the boat reports decides what is on it: nobody has arranged it, or a dashboard was saved by the name of
    /// its template.
    public let followsBoat: Bool
    /// When this person last opened each app, in the web UI.
    private let lastUsed: JSON?
    private let arranged: [Dashboard]?

    /// An app that was uninstalled keeps its place in what is saved, for when it comes back.
    ///
    /// - Parameters:
    ///   - own: What the server keeps of Home for this person.
    ///   - boat: What it keeps for everyone.
    public init(installed: [WebApp], own: JSON?, boat: JSON?) {
        let pages = [own, boat].lazy.compactMap { $0?["pages"] }.first { $0.array != nil }
        self.init(installed: installed, saved: pages.map(SavedDashboards.init), lastUsed: own?["lastUsed"])
    }

    /// The same apps with other dashboards, such as the ones someone is changing.
    public func showing(_ saved: SavedDashboards) -> Home { Home(installed: installed, saved: saved, lastUsed: lastUsed) }

    /// The same apps with other dashboards for this person, or the boat's when they have none. When they opened each app stays.
    public func replacing(own pages: JSON?, boat: JSON?) -> Home {
        var own = JSON.Object()
        own["pages"] = pages
        own["lastUsed"] = lastUsed
        return Home(installed: installed, own: .object(own), boat: boat)
    }

    private init(installed: [WebApp], saved: SavedDashboards?, lastUsed: JSON?) {
        self.installed = installed
        self.saved = saved
        self.lastUsed = lastUsed
        followsBoat = saved?.pages.contains { Template.of($0) != nil } ?? true
        arranged = saved.map { Self.read($0, installed) }
    }

    /// - Parameter data: Missing while it isn't known what the boat has, which leaves out what templates find.
    private static func read(_ saved: SavedDashboards, _ installed: [WebApp], _ data: BoatData? = nil) -> [Dashboard] {
        let byID = Dictionary(installed.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        return zip(saved.pages, saved.ids).enumerated().map { index, each in
            let (page, id) = each
            let shown = data.map { Template.asOrdinary(page, id: id, $0) } ?? page
            var seen: Set<String> = []
            let items = (shown["items"]?.array ?? []).compactMap { item -> Item? in
                guard let id = item["id"]?.string else { return nil }
                return switch item["type"]?.string {
                case "app": byID[id].map(Item.app)
                // The web can show an app in place on a dashboard. Here that is its icon.
                case "frame": item["app"]?.string.flatMap { byID[$0] }.map(Item.app)
                case "widget": .widget(Widget(id: id, item))
                default: nil
                }
            }.filter { seen.insert($0.id).inserted }
            // The one everybody starts with has a house until it is given another, wherever it is moved.
            let icon = page["icon"]?.string.flatMap { Dashboard.icons.contains($0) ? $0 : nil }
            let first = SavedDashboards.first
            return Dashboard(
                id: id, name: saved.name(at: index), icon: icon ?? (id == first ? first : nil), items: items,
                isWaiting: data == nil && Template.of(page) != nil, page: shown, installed: installed)
        }
    }

    /// Whether it shows anything of the boat's data, or would if the boat reports it.
    public var readsData: Bool {
        followsBoat || arranged?.contains { $0.items.contains { if case .widget = $0 { true } else { false } } } == true
    }

    /// Whether someone arranged it. Until then, which dashboards there are depends on what the boat reports.
    public var isArranged: Bool { arranged != nil }

    /// The dashboards, in the order of the main menu. There is always one. Until someone arranges Home that starts with a few of
    /// the numbers the boat reports, and after it comes one for each kind of thing the boat has.
    ///
    /// - Parameter data: Missing until the boat's data has been read. Until then only the first is there, or what was saved.
    public func dashboards(_ data: BoatData?) -> [Dashboard] {
        if let arranged { return followsBoat && data != nil ? Self.read(saved!, installed, data) : arranged }
        let numbers = Self.starters(data ?? BoatData()).map { path -> JSON in
            .object(["type": "widget", "id": .string("start:\(path)"), "widget": "number", "paths": .object(["value": .object(["path": .string(path)])])])
        }
        let apps = installed.map { app -> JSON in .object(["type": "app", "id": .string(app.id)]) }
        let first = JSON.object(["items": .array(numbers + apps), "spacing": .string(Dashboard.Spacing.tight.rawValue)])
        return Self.read(SavedDashboards(.array([first] + (data.map { Template.startPages($0, chart: chart) } ?? []))), installed)
    }

    /// The apps that are a chart to steer by. Signal K's own category for chart plotters can't tell, since apps that manage charts
    /// and symbols are in it too.
    private static let charts = ["@signalk/freeboard-sk", "signalk-binnacle", "caveman-chartplotter"]

    /// The chart app opened last, or the first there is when none has been.
    var chart: WebApp? {
        func opened(_ app: WebApp) -> Double { lastUsed?[app.id]?.number ?? 0 }
        return Self.charts.compactMap { id in installed.first { $0.id == id } }
            .reduce(nil) { last, app in last.map { opened($0) >= opened(app) } == true ? last : app }
    }

    /// Everything on every dashboard as one list, each thing once.
    public func items(_ data: BoatData?) -> [Item] {
        var seen: Set<String> = []
        return dashboards(data).flatMap(\.items).filter { seen.insert($0.id).inserted }
    }

    /// The numbers it starts with, until someone arranges it.
    static func starters(_ data: BoatData) -> [String] {
        [Essentials.speed, Essentials.course, Essentials.wind, Essentials.depth].compactMap(data.firstReported)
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
