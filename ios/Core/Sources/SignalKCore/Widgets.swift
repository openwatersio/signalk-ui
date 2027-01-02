import Foundation

/// A widget on Home, as someone saved it in the web UI. Anything can be in the server's storage, so what is read from it is
/// checked where it is used.
public struct Widget: Sendable, Equatable {
    public let id: String
    let kind: String
    let fields: JSON

    init(id: String, _ fields: JSON) {
        self.id = id
        self.fields = fields
        kind = fields["widget"].map { $0.string ?? $0.text } ?? "undefined"
    }

    /// The same widget at the largest size it comes in that a place has room for.
    func filling(_ place: DashboardPlace) -> Widget {
        let file = WidgetFile.all[kind]
        let size = CellSize.drawn(in: place, from: file?.sizes ?? [.small, .wide, .tall, .large])
        return Widget(id: id, .object((fields.object ?? [:]).merging(["size": .string("\(size.columns)x\(size.rows)")])))
    }

    /// How many columns and rows it takes.
    public var size: CellSize {
        let file = WidgetFile.all[kind]
        let saved = fields["size"]?.string.flatMap(CellSize.init)
        return saved.flatMap { file == nil || file!.sizes.contains($0) ? $0 : nil } ?? file?.defaultSize ?? .small
    }
}

/// Columns and rows of Home's grid.
public struct CellSize: Sendable, Hashable {
    public let columns: Int
    public let rows: Int

    public static let small = CellSize(columns: 1, rows: 1)
    public static let wide = CellSize(columns: 2, rows: 1)
    public static let tall = CellSize(columns: 1, rows: 2)
    public static let large = CellSize(columns: 2, rows: 2)

    init(columns: Int, rows: Int) {
        self.columns = columns
        self.rows = rows
    }

    init?(_ name: String) {
        guard let size = ["1x1": Self.small, "2x1": .wide, "1x2": .tall, "2x2": .large][name] else { return nil }
        self = size
    }

    /// The size a widget is drawn at in a place: the largest it comes in that the place has room for.
    static func drawn(in place: DashboardPlace, from sizes: [CellSize]) -> CellSize {
        func rank(_ size: CellSize) -> Int {
            size.columns * size.rows * 2 + ((size.columns > size.rows) == (place.width >= place.height) ? 1 : 0)
        }
        let fitting = sizes.filter { place.width >= $0.columns && place.height >= $0.rows }
        // Of two that are as good, the one that is listed first.
        return fitting.reduce(nil) { best, size in best.map { rank($0) >= rank(size) } == true ? best : size } ?? sizes.first ?? .small
    }
}

/// Where things go on a page: in their order, from the top left, and a later one moves up into a gap it fits.
public enum HomeGrid {
    public struct Cell: Sendable, Equatable {
        public let column: Int
        public let row: Int
    }

    public static func places(_ sizes: [CellSize], columns: Int) -> [Cell] {
        var taken: [[Bool]] = []
        return sizes.map { size in
            let width = min(size.columns, columns)
            var row = 0
            while true {
                while taken.count < row + size.rows { taken.append(Array(repeating: false, count: columns)) }
                let rows = row..<row + size.rows
                if let column = (0...columns - width).first(where: { start in
                    rows.allSatisfy { !taken[$0][start..<start + width].contains(true) }
                }) {
                    for row in rows { for each in column..<column + width { taken[row][each] = true } }
                    return Cell(column: column, row: row)
                }
                row += 1
            }
        }
    }
}

extension BoatData {
    /// What someone chose for one of a widget's values.
    struct Choice {
        let path: String
        var source: String?
        var unit: String?
        var hasSides: Bool?
        var ignoresZones = false
        /// The range someone set for its bar or dial, and where an angle's zero is on it.
        var range: ClosedRange<Double>?
        var isZeroAtBottom: Bool?

        init(path: String) { self.path = path }

        init?(_ saved: JSON?) {
            guard let path = saved?["path"]?.string, !path.isEmpty else { return nil }
            self.path = path
            source = saved?["source"]?.string
            unit = saved?["unit"]?.string
            hasSides = saved?["sides"]?.bool
            ignoresZones = saved?["ignoreZones"]?.bool == true
            range = JSON.range(saved?["scale"])
            isZeroAtBottom = ["top": false, "bottom": true][saved?["zero"]?.string ?? ""]
        }

        func reading(of item: Item) -> Reading? {
            guard let source, !source.isEmpty else { return item.reading }
            return item.values[source]
        }
    }

    func read(_ choice: Choice, _ decimals: Int?, _ definitions: JSON?) -> (ValuePart, unit: String?) {
        guard let item = items[choice.path] else { return (ValuePart(text: "—"), nil) }
        let units = displayUnits(of: item, choice.unit, definitions)
        guard let value = choice.reading(of: item)?.value.number else {
            return (ValuePart(text: "—"), units?.symbol.flatMap { Units.isSign($0) || $0.isEmpty ? nil : $0 })
        }
        if item.meta?.units == "rad", choice.hasSides ?? Angles.hasSides(item.meta, path: item.path) {
            return (Angles.part(value, units, decimals: decimals), nil)
        }
        let (text, unit) = Units.parts(value, units, units: item.meta?.units, decimals: decimals)
        guard let unit, !Units.isSign(unit) else { return (ValuePart(text: Units.with(unit, text)), nil) }
        return (ValuePart(text: text), unit)
    }

    /// The unit someone picked for it in a widget, or the preferred one.
    func displayUnits(of item: Item, _ picked: String?, _ definitions: JSON?) -> DisplayUnits? {
        let preferred = item.meta?.displayUnits
        // The unit it has anyway keeps the decimals stored with it.
        guard let picked, picked != preferred?.targetUnit, let stored = item.meta?.units,
            let conversion = definitions?[stored]?["conversions"]?[picked]
        else { return preferred?.withDefault(at: item.path) }
        var units = DisplayUnits(formula: conversion["formula"]?.string, symbol: conversion["symbol"]?.string ?? picked)
        units.targetUnit = picked
        return units.withDefault(at: item.path)
    }

    /// The most serious zone a value is in, when that is any trouble. As in the server, the top of a zone is in it unless
    /// another holds it.
    func zone(at item: Item, _ choice: Choice) -> (level: UrgentLevel, message: String?)? {
        guard let value = choice.reading(of: item)?.value.number else { return nil }
        let zones = item.meta?.fields["zones"]?.array ?? []
        let inside = zones.filter { zone in
            let (lower, upper) = (zone["lower"]?.number, zone["upper"]?.number)
            return value >= lower ?? -.infinity && (upper.map { value < $0 || value == $0 && lower == $0 } ?? true)
        }
        return (inside.isEmpty ? zones.filter { $0["upper"]?.number == value } : inside)
            .compactMap { zone in
                let state = zone["state"]?.string ?? ""
                if state == "normal" || state == "nominal" { return nil }
                // One this app doesn't know still means that something is off.
                return (UrgentLevel(rawValue: state) ?? .alert, zone["message"]?.string)
            }
            .reduce(nil) { worst, next in worst.map { next.0 > $0.level } ?? true ? next : worst }
    }

    /// What a device is called, and what to call it where that doesn't fit: the name without what kind of thing it is. It
    /// reports a name of its own, or gets one from where it is: "House battery", or "Fresh water tank 2".
    func deviceNames(_ root: String, each: String, noun: String) -> (name: String, short: String?) {
        if let own = items["\(root).name"]?.value.string?.trimmingCharacters(in: .whitespacesAndNewlines), !own.isEmpty {
            return (own, nil)
        }
        let given = parts(of: root)
        // The parts that tell it from the others, such as `fuel` and `0` for a tank.
        let own = zip(parts(of: each), given).filter { $0.0 == "*" }.map(\.1)
        func said(_ words: [String]) -> String { capitalized(words.filter { !$0.isEmpty }.joined(separator: " ")) }
        let kind = own.dropLast().map { pathName($0).lowercased() }
        let id = own.last ?? ""
        guard !id.isEmpty, id.allSatisfy({ ("0"..."9").contains($0) }) else {
            let own = pathName(id).lowercased()
            return (said(kind + [own, noun]), said(kind + [own]))
        }
        // A number is where it is in a list that starts at 0, and says nothing when the list holds one thing.
        let beside = given.dropLast().joined(separator: ".") + "."
        let others = Set(items.keys.filter { $0.hasPrefix(beside) }.map { $0.dropFirst(beside.count).prefix { $0 != "." } })
        let number = others.count > 1 ? Int(id).flatMap { $0 < .max ? "\($0 + 1)" : nil } ?? id : ""
        return (said(kind + [noun, number]), kind.isEmpty ? nil : said(kind + [number]))
    }

    /// What instruments call a value: the name set for it, the usual one for its path, or one its description gives.
    func shortName(_ item: Item) -> String? {
        if let own = item.meta?.shortName, !own.isEmpty { return own }
        if let known = shortNames[item.path] { return known }
        let path = parts(of: item.path)
        for (known, short) in Self.shortOfInstance where known.count == path.count {
            // Which of several it belongs to goes with it, so two engines aren't both "RPM".
            if zip(known, path).allSatisfy({ $0 == "*" ? !$1.isEmpty : $0 == $1 }), let at = known.firstIndex(of: "*") {
                return "\(pathName(path[at])) \(short)"
            }
        }
        return item.meta?.description?.firstMatch(of: /Commonly abbreviated ([A-Z]{2,5})\b/).map { String($0.1) }
    }

    private static let shortOfInstance = shortNames.filter { $0.key.contains("*") }.map { (parts(of: $0.key), $0.value) }
}
