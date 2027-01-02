import Foundation

/// A template for a dashboard: it looks at what the boat reports and makes a widget for everything it finds, as the web UI does.
/// What it makes is an ordinary dashboard, as it would be saved. The cases in test/contract/templates.json hold both to the same
/// answers.
struct Template {
    /// One rule: where to look, and which widget to make for what is found.
    struct Rule {
        enum Where {
            /// Devices, by what their paths start with. The widget shows what is under each.
            case devices([String])
            /// Values, each shown from the first of its paths with a value, or else the first the boat reports.
            case values([[String]])
        }

        let find: Where
        let widget: String
        var size: String?
    }

    /// A part of a dashboard. A stack shares its room among its children by their shares, and what the boat has nothing for takes
    /// none. The widgets that rules find share theirs evenly, and are all of one size.
    indirect enum Part {
        case row([(share: Int, part: Part)])
        case column([(share: Int, part: Part)])
        case chart
        case widgets([Rule])

        var rules: [Rule] {
            switch self {
            case .row(let parts), .column(let parts): parts.flatMap(\.part.rules)
            case .chart: []
            case .widgets(let rules): rules
            }
        }
    }

    let id: String
    var isThereAtFirst = true
    let name: String
    let icon: String
    let body: Part

    private static func numbers(_ paths: [[String]], size: String? = nil) -> Part {
        .widgets([Rule(find: .values(paths), widget: "number", size: size)])
    }

    private static func devices(_ kinds: String..., widget: String, size: String) -> Rule {
        Rule(find: .devices(kinds), widget: widget, size: size)
    }

    static let all = [
        Template(
            id: "underway", name: "Underway", icon: "sailboat",
            body: .row([(3, .chart), (1, numbers([Essentials.speed, Essentials.depth, Essentials.wind, Essentials.course], size: "2x1"))])),
        Template(
            id: "electrical", name: "Electrical", icon: "battery",
            body: .widgets([
                devices("electrical.batteries.", widget: "battery", size: "2x1"),
                devices("electrical.solar.", widget: "solar-charger", size: "2x1"),
                devices("electrical.chargers.", widget: "charger", size: "2x1"),
                devices("electrical.alternators.", widget: "alternator", size: "2x1"),
            ])),
        Template(
            id: "tanks", name: "Tanks", icon: "droplet",
            body: .widgets([
                devices("tanks.fuel.", widget: "tank", size: "1x2"),
                devices("tanks.freshWater.", widget: "tank", size: "1x2"),
                devices("tanks.wasteWater.", "tanks.blackWater.", widget: "tank", size: "1x2"),
                devices("tanks.liveWell.", "tanks.lubrication.", "tanks.gas.", "tanks.ballast.", "tanks.baitWell.", widget: "tank", size: "1x2"),
            ])),
        Template(id: "engines", name: "Engines", icon: "engine", body: .widgets([devices("propulsion.", widget: "engine", size: "2x2")])),
        Template(
            id: "sailing", isThereAtFirst: false, name: "Sailing", icon: "wind",
            body: .column([
                (1, numbers([
                    ["environment.wind.angleApparent"], ["environment.wind.speedApparent"], ["environment.wind.angleTrueWater"],
                    ["environment.wind.speedTrue"], ["environment.wind.directionTrue"],
                ])),
                (1, numbers([
                    ["navigation.speedOverGround"], ["navigation.speedThroughWater"], ["navigation.courseOverGroundTrue"],
                    ["navigation.headingTrue"], ["navigation.headingMagnetic"], ["performance.velocityMadeGood"],
                ])),
                (1, numbers([["environment.depth.belowTransducer"], ["environment.depth.belowKeel"], ["environment.depth.belowSurface"]])),
            ])),
    ]

    /// The dashboards a Home nobody has arranged has after its first, from what the boat has now.
    static func startPages(_ data: BoatData, chart: WebApp?) -> [JSON] {
        all.filter(\.isThereAtFirst).flatMap { template in
            template.dashboards(data, chart: chart).enumerated().map { index, items -> JSON in
                // One that takes what the first doesn't hold is called by where it is, as after any dashboard that is full.
                var page: JSON.Object =
                    index > 0 ? ["id": .string("\(template.id)-\(index + 1)")]
                    : ["id": .string(template.id), "name": .string(template.name), "icon": .string(template.icon)]
                page["spacing"] = "tight"
                page["items"] = .array(items)
                return .object(page)
            }
        }
    }

    /// The template a dashboard was saved by the name of, as versions 0.1 and 0.2 of the web UI did.
    static func of(_ page: JSON) -> Template? { page["preset"]?.string.flatMap { id in all.first { $0.id == id } } }

    /// A dashboard saved by its template's name as the ordinary one it stands for on this boat: what the template finds, then what
    /// was added to it. Any other is already one.
    static func asOrdinary(_ page: JSON, id: String, _ data: BoatData) -> JSON {
        guard let template = of(page), var made = page.object else { return page }
        let widgets = template.found(data, page).flatMap { $0 }.map { widget -> JSON in
            guard var fields = widget.object, let own = widget["id"]?.string else { return widget }
            // Named for the page as well, since another made from the same template can have the same widgets.
            fields["id"] = .string("\(id):\(own)")
            return .object(fields)
        }
        for key in ["preset", "hidden", "order", "sizes"] { made[key] = nil }
        made["items"] = .array(widgets + (page["items"]?.array ?? []))
        return .object(made)
    }

    // MARK: - What it finds

    /// The widgets each rule makes on this boat. A page saved by the template's name has changes of its own to them.
    private func found(_ data: BoatData, _ page: JSON? = nil) -> [[JSON]] {
        func strings(_ key: String) -> [String] { page?[key]?.array?.compactMap(\.string) ?? [] }
        let hidden = Set(strings("hidden")), order = strings("order")
        var taken: Set<String> = []
        return body.rules.map { rule in
            let file = WidgetFile.all[rule.widget]
            return Self.find(rule, file, data)
                // Something two rules both find is shown by the first. Hidden at one path it stays hidden, whichever of its paths it
                // is found at now.
                .filter { taken.insert($0.found).inserted && hidden.isDisjoint(with: $0.paths) }
                .enumerated()
                .map { (found: $1.found, place: (order.firstIndex(of: $1.found) ?? order.count, $0)) }
                .sorted { $0.place < $1.place }
                .map { found, _ in
                    var widget: JSON.Object = ["type": "widget", "id": .string("\(id):\(found)"), "widget": .string(rule.widget)]
                    // A size is kept only if the widget still comes in it.
                    let own = page?["sizes"]?[found]?.string.flatMap { name in CellSize(name).map { (name, $0) } }
                    widget["size"] = (own.flatMap { file?.sizes.contains($0.1) == true ? $0.0 : nil } ?? rule.size).map(JSON.string)
                    if case .values = rule.find {
                        widget["paths"] = .object(["value": .object(["path": .string(found)])])
                    } else {
                        widget["root"] = .string(found)
                    }
                    return .object(widget)
                }
        }
    }

    /// The devices or values a rule names, in a steady order. Each comes with every path it could have been found at.
    private static func find(_ rule: Rule, _ file: WidgetFile?, _ data: BoatData) -> [(found: String, paths: [String])] {
        switch rule.find {
        case .values(let values):
            return values.compactMap { paths in data.firstReported(of: paths).map { ($0, paths) } }
        case .devices(let kinds):
            // Only what reports something its widget shows is one.
            let shown = Set(file?.slots.compactMap(\.under) ?? [])
            return kinds.flatMap { kind in
                var roots: Set<String> = []
                for path in data.items.keys where path.hasPrefix(kind) {
                    guard let dot = path.dropFirst(kind.count).firstIndex(of: "."), shown.contains(String(path[path.index(after: dot)...])) else { continue }
                    roots.insert(String(path[..<dot]))
                }
                return roots.sorted { isInOrder($0, $1) }.map { ($0, [$0]) }
            }
        }
    }

    /// By name whatever the capitals, and by size where there are numbers in it, so 2 comes before 10.
    static func isInOrder(_ one: String, _ other: String) -> Bool {
        switch one.compare(other, options: [.numeric, .caseInsensitive]) {
        case .orderedAscending: true
        case .orderedDescending: false
        // As the web has them, small letters come first, and then what differs only in how a number is written goes by its characters.
        case .orderedSame:
            switch one.compare(other, options: .numeric) {
            case .orderedAscending: false
            case .orderedDescending: true
            case .orderedSame: one < other
            }
        }
    }

    // MARK: - Where it goes

    /// Everything it makes on this boat, each in its place, a dashboard at a time: what one doesn't hold goes on the next.
    private func dashboards(_ data: BoatData, chart: WebApp?) -> [[JSON]] {
        var left = found(data)
        var chart = chart
        func rules(_ part: Part, from first: Int) -> Range<Int> { first..<first + part.rules.count }
        func has(_ part: Part, _ first: Int) -> Bool {
            switch part {
            case .chart: return chart != nil
            case .widgets: return rules(part, from: first).contains { !left[$0].isEmpty }
            case .row(let parts), .column(let parts):
                var first = first
                return parts.contains { _, part in
                    defer { first += part.rules.count }
                    return has(part, first)
                }
            }
        }
        func fill(_ part: Part, _ first: Int, _ place: DashboardPlace) -> [JSON] {
            switch part {
            case .row(let parts), .column(let parts):
                var at = first
                let children = parts.compactMap { child -> (share: Int, part: Part, first: Int)? in
                    defer { at += child.part.rules.count }
                    return has(child.part, at) ? (child.share, child.part, at) : nil
                }
                let shares = children.map(\.share)
                if case .row = part {
                    return zip(children, Self.cut(place.column, place.width, shares)).flatMap { child, room in
                        fill(child.part, child.first, DashboardPlace(room.start, place.row, room.length, place.height))
                    }
                }
                return zip(children, Self.cut(place.row, place.height, shares)).flatMap { child, room in
                    fill(child.part, child.first, DashboardPlace(place.column, room.start, place.width, room.length))
                }
            case .chart:
                return [Self.placed(["type": "frame", "id": .string("\(id):chart"), "app": .string(chart!.id)], place)]
            case .widgets(let all):
                let own = rules(part, from: first)
                let widgets = own.flatMap { left[$0] }
                let each = widgets.map { $0["widget"]?.string.flatMap { WidgetFile.all[$0] }?.sizes ?? [] }
                let sizes = (each.first ?? []).filter { size in each.allSatisfy { $0.contains(size) } }
                let places = Self.share(widgets.count, all[0].size.flatMap(CellSize.init) ?? .small, sizes, place)
                var rest = places.count
                for rule in own {
                    let gone = min(rest, left[rule].count)
                    left[rule].removeFirst(gone)
                    rest -= gone
                }
                return zip(widgets, places).map { Self.placed($0.object ?? [:], $1) }
            }
        }
        var made: [[JSON]] = []
        while has(body, 0) {
            let next = fill(body, 0, DashboardPlace(0, 0, DashboardGrid.wide.columns, DashboardGrid.wide.rows))
            // Nothing that is left fits a whole dashboard.
            if next.isEmpty { break }
            made.append(next)
            chart = nil
        }
        return made
    }

    private static func placed(_ item: JSON.Object, _ place: DashboardPlace) -> JSON {
        var item = item
        let cells = [place.column, place.row, place.width, place.height].map { JSON.number(Double($0)) }
        item["places"] = .object([DashboardGrid.wide.rawValue: .array(cells)])
        return .object(item)
    }

    /// Cuts a length into whole cells by these shares, as even as they go.
    private static func cut(_ from: Int, _ length: Int, _ shares: [Int]) -> [(start: Int, length: Int)] {
        let all = shares.reduce(0, +)
        var before = 0
        func at(_ share: Int) -> Int { from + Int((Double(length * share) / Double(all)).rounded()) }
        return shares.map { share in
            let start = at(before)
            before += share
            return (start, at(before) - start)
        }
    }

    /// How many times its own size a widget is made to fill the room it has, so one alone doesn't fill a screen.
    private static let most = 3

    /// The places of this many widgets of one size that share a place evenly, by row and then from the left. Fewer when it doesn't
    /// hold them all. Those beside each other are as wide as each other, even where that leaves a column empty. Where the rows don't
    /// come out even the first are a cell taller, since what comes first matters most.
    ///
    /// - Parameter sizes: Those every one of them can be drawn at.
    private static func share(_ count: Int, _ size: CellSize, _ sizes: [CellSize], _ place: DashboardPlace) -> [DashboardPlace] {
        guard let least = sizes.map(\.columns).min(), let lowest = sizes.map(\.rows).min() else { return [] }
        let (mostColumns, mostRows) = (place.width / least, place.height / lowest)
        let held = min(count, mostColumns * mostRows)
        guard held > 0 else { return [] }
        var best: (columns: Int, rows: Int, score: Double)?
        for columns in 1...min(held, mostColumns) {
            let rows = (held + columns - 1) / columns
            if rows > mostRows { continue }
            let width = place.width / columns
            let height = Double(place.height) / Double(rows)
            // The largest widgets win, unless they are drawn at another size for it or leave much of the room empty.
            let isItself = CellSize.drawn(in: DashboardPlace(0, 0, width, Int(height.rounded())), from: sizes) == size
            let empty = 1 - Double(held * width) / Double(rows * place.width)
            let score = min(Double(width) / Double(size.columns), height / Double(size.rows), Double(most)) - (isItself ? 0 : 0.1) - empty / 2
            if best == nil || score > best!.score { best = (columns, rows, score) }
        }
        guard let (columns, rows, _) = best else { return [] }
        let width = min(place.width / columns, size.columns * most)
        let tall = min(place.height, rows * size.rows * most)
        let (height, taller) = (tall / rows, tall % rows)
        return (0..<held).map { index in
            let line = index / columns
            return DashboardPlace(
                place.column + index % columns * width, place.row + line * height + min(line, taller), width, height + (line < taller ? 1 : 0))
        }
    }
}

/// What most boats report and most people look for first. Each is one number, from one of these paths.
enum Essentials {
    static let speed = ["navigation.speedOverGround", "navigation.speedThroughWater"]
    static let course = ["navigation.courseOverGroundTrue", "navigation.headingTrue", "navigation.headingMagnetic"]
    static let wind = ["environment.wind.speedApparent", "environment.wind.speedTrue"]
    static let depth = ["environment.depth.belowTransducer", "environment.depth.belowKeel", "environment.depth.belowSurface"]
}

extension BoatData {
    /// The first of these with a value, or else the first the boat reports.
    func firstReported(of paths: [String]) -> String? {
        paths.first { items[$0].map { $0.value != .null } ?? false } ?? paths.first { items[$0] != nil }
    }
}
