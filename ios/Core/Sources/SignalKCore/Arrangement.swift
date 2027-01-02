import Foundation

/// Where something is on a dashboard, in whole cells: its top left column and row, counted from 0, and its size.
public struct DashboardPlace: Sendable, Hashable {
    public let column: Int
    public let row: Int
    public let width: Int
    public let height: Int

    init(_ column: Int, _ row: Int, _ width: Int, _ height: Int) {
        self.column = column
        self.row = row
        self.width = width
        self.height = height
    }

    func overlaps(_ other: DashboardPlace) -> Bool {
        column < other.column + other.width && other.column < column + width && row < other.row + other.height
            && other.row < row + height
    }
}

/// The cells of a dashboard that fills the screen. One with more on it than fits has more rows, and scrolls.
public enum DashboardGrid: String, Sendable, CaseIterable {
    /// One cell is the smallest widget.
    case wide = "8x6"
    /// The same cells on a screen taller than it is wide.
    case upright = "6x8"

    /// The grid for a window of this size, or none when it has no room for a whole dashboard and shows a list. The web goes by
    /// the same sizes.
    public static func fitting(width: Double, height: Double) -> DashboardGrid? {
        let isWide = width > height && width >= 560
        guard height >= 480, isWide || width >= 600 else { return nil }
        return height > width ? .upright : .wide
    }

    public var columns: Int { self == .wide ? 8 : 6 }
    public var rows: Int { self == .wide ? 6 : 8 }
}

/// Where everything on a dashboard is, by the rules the web UI arranges it with, so a dashboard looks the same in both. The
/// cases in test/contract/saved hold both to the same answers. A dashboard saved by its template's name has only what its list
/// holds here, without the widgets the template finds on the boat.
public enum Arrangement {
    /// The grid versions 0.3 and older of the web UI saved a `place` on.
    private static let older = (columns: 24, rows: 16)
    /// The two sizes an icon had, in cells of the older grid.
    private static let olderUnits = [4, 3]
    /// How many columns the apps that run share with something beside them.
    private static let beside = 6
    /// An app needs this much to be used.
    private static let frameMin = 2

    /// Something that needs a place: the smallest it can be, and what it takes when nobody has said.
    private struct Thing {
        let id: String
        var place: DashboardPlace?
        let min: (Int, Int)
        let units: (Int, Int)
        var isFrame = false
        var isFixed = false
    }

    /// The place of each thing that shows on a dashboard, by its id.
    ///
    /// - Parameters:
    ///   - pages: The dashboards saved as `pages` under `home`.
    ///   - on: Which of them, counted from 0 among those that have a list of items.
    ///   - installed: Decides which icons show: one whose app is gone has no place.
    public static func of(pages: JSON?, on: Int, installed: [WebApp], grid: DashboardGrid) -> [String: DashboardPlace] {
        let all = dashboards(pages)
        let items = all.indices.contains(on) ? all[on].items : []
        let things = items.compactMap { thingOf($0, installed, grid) }
        return followed(things, items, installed, grid) ?? placesOf(things, grid)
    }

    /// What is on each dashboard, as the web UI reads it. Everything has an id of its own, except an app's icon, which has
    /// the app's and can be on each dashboard once. So an id counts once on a dashboard, and any other than an icon's counts
    /// once on all of them.
    static func dashboards(_ pages: JSON?) -> [(page: JSON, items: [JSON])] {
        var seen = Set<String>()
        return (pages?.array ?? []).compactMap { page in page["items"]?.array.map { (page, $0) } }.map { page, items in
            var here = Set<String>()
            return (page, items.filter { item in
                guard let id = item["id"]?.string, let kind = item["type"]?.string else { return false }
                if here.contains(id) || (kind != "app" && seen.contains(id)) { return false }
                here.insert(id)
                if kind != "app" { seen.insert(id) }
                return true
            })
        }
    }

    /// A place as it was saved, or nothing when it isn't one.
    private static func readPlace(_ value: JSON?, columns: Int) -> DashboardPlace? {
        guard let all = value?.array, all.count == 4 else { return nil }
        let numbers = all.compactMap { each -> Int? in
            guard let number = each.number, number == number.rounded(.down), abs(number) < 1e9 else { return nil }
            return Int(number)
        }
        guard numbers.count == 4 else { return nil }
        let (column, row, width, height) = (numbers[0], numbers[1], numbers[2], numbers[3])
        // Far more rows than anyone makes, so a mistake in storage can't make a dashboard that never ends.
        let isInside = column >= 0 && row >= 0 && column + width <= columns && row + height <= 1000
        return isInside && width > 0 && height > 0 ? DashboardPlace(column, row, width, height) : nil
    }

    private static func placeIn(_ item: JSON, _ grid: DashboardGrid) -> DashboardPlace? {
        readPlace(item["places"]?[grid.rawValue], columns: grid.columns)
    }

    private static func olderPlaceOf(_ item: JSON) -> DashboardPlace? { readPlace(item["place"], columns: older.columns) }

    private static func thingOf(_ item: JSON, _ installed: [WebApp], _ grid: DashboardGrid) -> Thing? {
        guard let id = item["id"]?.string else { return nil }
        let place = placeIn(item, grid)
        switch item["type"]?.string {
        case "widget":
            let widget = Widget(id: id, item)
            let sizes = WidgetFile.all[widget.kind]?.sizes ?? [.small, .wide, .tall, .large]
            let least = (sizes.map(\.columns).min() ?? 1, sizes.map(\.rows).min() ?? 1)
            return Thing(id: id, place: place, min: least, units: (widget.size.columns, widget.size.rows))
        case "frame":
            guard item["app"]?.string != nil else { return nil }
            return Thing(id: id, place: place, min: (frameMin, frameMin), units: (2, 2), isFrame: true)
        case "app":
            guard installed.contains(where: { $0.id == id }) else { return nil }
            return Thing(id: id, place: place, min: (1, 1), units: (1, 1), isFixed: true)
        default: return nil
        }
    }

    /// Places from the arrangement a grid follows. An upright screen with none of its own follows the wide one. On a wide
    /// one a `place` is newer than any `places`, since saving those takes it away and only an older version writes it again.
    /// Nothing when there is nothing to follow.
    private static func followed(_ things: [Thing], _ items: [JSON], _ installed: [WebApp], _ grid: DashboardGrid) -> [String: DashboardPlace]? {
        if grid != .wide {
            let isPlaced = items.contains { placeIn($0, .wide) != nil || olderPlaceOf($0) != nil }
            if things.contains(where: { $0.place != nil }) || !isPlaced { return nil }
            let wideThings = items.compactMap { thingOf($0, installed, .wide) }
            let wide = followed(wideThings, items, installed, .wide) ?? placesOf(wideThings, .wide)
            return turned(things.map { thing in
                var thing = thing
                thing.place = wide[thing.id]
                return thing
            })
        }
        var moved: [Thing] = []
        for var thing in things {
            guard let item = items.first(where: { $0["id"]?.string == thing.id }), let place = olderPlaceOf(item) else { continue }
            thing.place = place
            moved.append(thing)
        }
        if moved.isEmpty { return nil }
        let converted = fromOlder(moved)
        // Something that didn't show while the rest was arranged comes back where it was, if that is still empty.
        let current = things.compactMap { converted[$0.id] == nil ? $0.place : nil }
        return placesOf(things.map { thing in
            guard let place = converted[thing.id] else { return thing }
            var thing = thing
            thing.place = current.contains(where: place.overlaps) ? nil : place
            return thing
        }, grid)
    }

    /// By row and then from the left, and as they were for two in the same place.
    private static func inReadingOrder(_ things: [Thing]) -> [Thing] {
        things.enumerated().sorted { a, b in
            let (one, two) = (a.element.place!, b.element.place!)
            return (one.row, one.column, a.offset) < (two.row, two.column, b.offset)
        }.map(\.element)
    }

    /// The free place nearest to this one, further down when the screen is full.
    private static func nearest(_ wanted: DashboardPlace, _ taken: [DashboardPlace], _ grid: DashboardGrid) -> DashboardPlace {
        var best: DashboardPlace?
        var least = Int.max
        var depth = grid.rows
        while best == nil {
            for row in stride(from: 0, through: depth - wanted.height, by: 1) {
                for column in stride(from: 0, through: grid.columns - wanted.width, by: 1) {
                    let place = DashboardPlace(column, row, wanted.width, wanted.height)
                    let distance = abs(column - wanted.column) + abs(row - wanted.row)
                    if distance < least && !taken.contains(where: place.overlaps) {
                        best = place
                        least = distance
                    }
                }
            }
            depth += wanted.height
        }
        return best!
    }

    /// Whether everything covers exactly one screen, with widgets along its last column and row. Icons there would leave
    /// gaps, since they don't grow.
    private static func isFull(_ things: [Thing]) -> Bool {
        let widgets = things.filter { !$0.isFixed }.map { $0.place! }
        let places = things.map { $0.place! }
        return widgets.contains { $0.column + $0.width == older.columns } && widgets.contains { $0.row + $0.height == older.rows }
            && places.allSatisfy { $0.row + $0.height <= older.rows }
            && places.reduce(0) { $0 + $1.width * $1.height } == older.columns * older.rows
    }

    /// The size of an icon where everything is one or two of it each way, in whole steps, and something is only one. None
    /// for a full screen, which fewer cells would leave partly empty.
    private static func stepOf(_ things: [Thing]) -> Int? {
        if things.contains(where: \.isFrame) || isFull(things) { return nil }
        let places = things.map { $0.place! }
        return olderUnits.first { unit in
            places.allSatisfy { place in
                [place.column, place.row, place.width, place.height].allSatisfy { $0 % unit == 0 }
                    && max(place.width, place.height) <= 2 * unit
            } && places.contains { $0.width == unit || $0.height == unit }
        }
    }

    /// An arrangement an older version saved, on this one's grid. Each edge goes to the nearest line, so what touched still
    /// does and what filled the screen still fills it. Rows of icons and small widgets would come out uneven that way, so
    /// there each step is a cell, unless they fill the screen. Only something that would be too small for its content goes
    /// elsewhere.
    private static func fromOlder(_ things: [Thing]) -> [String: DashboardPlace] {
        let step = stepOf(things)
        // Halves go up, as the web's rounding has them.
        func scaled(_ value: Int, _ cells: Int, _ of: Int) -> Int {
            if let step { value / step } else { Int((Double(value) * Double(cells) / Double(of) + 0.5).rounded(.down)) }
        }
        func across(_ column: Int) -> Int { scaled(column, DashboardGrid.wide.columns, older.columns) }
        func down(_ row: Int) -> Int { scaled(row, DashboardGrid.wide.rows, older.rows) }
        var made: [String: DashboardPlace] = [:]
        var taken: [DashboardPlace] = []
        for thing in inReadingOrder(things) {
            let place = thing.place!
            let (left, top) = (across(place.column), down(place.row))
            let (width, height) = (across(place.column + place.width) - left, down(place.row + place.height) - top)
            let size = thing.isFixed ? thing.min : (max(thing.min.0, width), max(thing.min.1, height))
            let found = nearest(DashboardPlace(left, top, size.0, size.1), taken, .wide)
            made[thing.id] = found
            taken.append(found)
        }
        return made
    }

    /// A wide arrangement on an upright screen: in the order it is read in, each in the first space that fits. An app that
    /// runs and is wider than half of it takes its whole width, since little fits beside one.
    private static func turned(_ things: [Thing]) -> [String: DashboardPlace] {
        var made: [String: DashboardPlace] = [:]
        var taken: [DashboardPlace] = []
        for thing in inReadingOrder(things) {
            let columns = DashboardGrid.upright.columns
            let isWhole = thing.isFrame && thing.place!.width > columns / 2
            let width = isWhole ? columns : min(thing.place!.width, columns)
            let found = firstFree(width, thing.place!.height, taken, from: 0, columns: columns)
            made[thing.id] = found
            taken.append(found)
        }
        return made
    }

    /// The first free place of this size from a column on, by row and then from the left.
    private static func firstFree(_ width: Int, _ height: Int, _ taken: [DashboardPlace], from: Int, columns: Int) -> DashboardPlace {
        var row = 0
        while true {
            for column in stride(from: from, through: columns - width, by: 1) {
                let place = DashboardPlace(column, row, width, height)
                if !taken.contains(where: place.overlaps) { return place }
            }
            row += 1
        }
    }

    /// How many rows a dashboard has: the screen's, or as many as reach what is lowest.
    private static func rowsOf(_ places: some Collection<DashboardPlace>, _ grid: DashboardGrid) -> Int {
        max(grid.rows, places.map { $0.row + $0.height }.max() ?? 0)
    }

    /// Puts each thing in the first space it fits from a column on, so many times its size.
    private static func flow(_ things: [Thing], _ scale: (Int, Int), _ taken: [DashboardPlace], from: Int, _ grid: DashboardGrid) -> [String: DashboardPlace] {
        var all = taken
        var made: [String: DashboardPlace] = [:]
        for thing in things {
            let (across, height) =
                thing.isFrame
                ? (grid.columns / 2, grid.rows / 2)
                : thing.isFixed ? thing.units : (thing.units.0 * scale.0, thing.units.1 * scale.1)
            let place = firstFree(min(across, grid.columns - from), height, all, from: from, columns: grid.columns)
            all.append(place)
            made[thing.id] = place
        }
        return made
    }

    /// Where everything on a dashboard is. What was saved with a place has it, and the rest goes in the first space that
    /// fits. On a dashboard with no places at all, the apps that run share three quarters of the screen, or all of it with
    /// nothing else, and widgets are twice their size while everything fits the screen.
    private static func placesOf(_ things: [Thing], _ grid: DashboardGrid) -> [String: DashboardPlace] {
        var places: [String: DashboardPlace] = [:]
        var taken: [DashboardPlace] = []
        for thing in things {
            if let place = thing.place, !taken.contains(where: place.overlaps) {
                places[thing.id] = place
                taken.append(place)
            }
        }
        let isArranged = !places.isEmpty
        var from = 0
        if !isArranged {
            let frames = things.filter(\.isFrame)
            let isBeside = frames.count < things.count
            // On an upright screen they are as wide as it is, and the rest goes under them.
            let width = isBeside ? beside : grid.columns
            let lines = (frames.count + 1) / 2
            let room = isBeside ? min(beside, grid.rows) : grid.rows
            let height = lines == 0 ? frameMin : max(frameMin, room / lines)
            for (index, frame) in frames.enumerated() {
                // Two to a row, and the last of an odd number has a row to itself.
                let isAlone = index == frames.count - 1 && index % 2 == 0
                let first = isAlone ? width : (width + 1) / 2
                let row = index / 2 * height
                let place = index % 2 == 1 ? DashboardPlace(first, row, width - first, height) : DashboardPlace(0, row, first, height)
                places[frame.id] = place
                taken.append(place)
            }
            if !frames.isEmpty && width < grid.columns { from = width }
        }
        let rest = things.filter { places[$0.id] == nil }
        let rows = rowsOf(taken, grid)
        // Beside the apps they can be twice as wide even where there is no room for twice as tall.
        let scales = isArranged ? [(1, 1)] : [(2, 2)] + (from > 0 ? [(2, 1)] : []) + [(1, 1)]
        var made: [String: DashboardPlace] = [:]
        for scale in scales {
            made = flow(rest, scale, taken, from: from, grid)
            if rowsOf(made.values, grid) <= rows { break }
        }
        return places.merging(made) { one, _ in one }
    }
}
