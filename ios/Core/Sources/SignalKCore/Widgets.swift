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

    /// A number for one of the boat's values.
    init(number path: String) {
        self.init(id: "start:\(path)", .object(["widget": "number", "paths": .object(["value": .object(["path": .string(path)])])]))
    }

    /// How many columns and rows it takes.
    public var size: CellSize {
        let kind = WidgetKind.all[kind]
        let saved = fields["size"]?.string.flatMap(CellSize.init)
        return saved.flatMap { kind == nil || kind!.sizes.contains($0) ? $0 : nil } ?? kind?.sizes[0] ?? .small
    }
}

/// Columns and rows of Home's grid.
public struct CellSize: Sendable, Equatable {
    public let columns: Int
    public let rows: Int

    public static let small = CellSize(columns: 1, rows: 1)
    static let wide = CellSize(columns: 2, rows: 1)
    static let tall = CellSize(columns: 1, rows: 2)
    static let large = CellSize(columns: 2, rows: 2)

    init(columns: Int, rows: Int) {
        self.columns = columns
        self.rows = rows
    }

    init?(_ name: String) {
        guard let size = ["1x1": Self.small, "2x1": .wide, "1x2": .tall, "2x2": .large][name] else { return nil }
        self = size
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

/// A kind of widget the web has. Only what the main number needs is here.
private struct WidgetKind: Sendable {
    struct Slot: Sendable {
        /// What the choice for it is saved under.
        let id: String
        /// Where its value is, below the widget's device.
        var path: String?
        /// Which value it is, where the unit doesn't say.
        var word: String?
    }

    let name: String
    /// The first is the one it has until someone chooses.
    let sizes: [CellSize]
    /// Where such devices are, with `*` for each part of the path that tells one from another, and what one is.
    var device: (each: String, noun: String)?
    /// The one that matters most first.
    let slots: [Slot]

    private static let value = [Slot(id: "value")]
    private static let charging = [
        Slot(id: "voltage", path: "voltage"), Slot(id: "current", path: "current"), Slot(id: "temperature", path: "temperature")
    ]

    static let all: [String: WidgetKind] = [
        "number": .init(name: "Number", sizes: [.small, .wide], slots: value),
        "bar": .init(name: "Level", sizes: [.wide, .tall, .small], slots: value),
        "gauge": .init(name: "Gauge", sizes: [.large, .small], slots: value),
        "battery": .init(
            name: "Battery", sizes: [.wide, .small, .large], device: ("electrical.batteries.*", "battery"),
            slots: [
                .init(id: "charge", path: "capacity.stateOfCharge"), .init(id: "voltage", path: "voltage"),
                .init(id: "current", path: "current"), .init(id: "power", path: "power"), .init(id: "temperature", path: "temperature")
            ]),
        "tank": .init(
            name: "Tank", sizes: [.tall, .small, .wide], device: ("tanks.*.*", "tank"),
            slots: [
                .init(id: "level", path: "currentLevel"), .init(id: "volume", path: "currentVolume"),
                .init(id: "capacity", path: "capacity", word: "Capacity")
            ]),
        "engine": .init(
            name: "Engine", sizes: [.large, .wide], device: ("propulsion.*", "engine"),
            slots: [
                .init(id: "revolutions", path: "revolutions"), .init(id: "coolant", path: "coolantTemperature", word: "Coolant"),
                .init(id: "oil", path: "oilPressure", word: "Oil"), .init(id: "temperature", path: "temperature", word: "Temp"),
                .init(id: "alternator", path: "alternatorVoltage", word: "Alt")
            ]),
        "solar-charger": .init(
            name: "Solar charger", sizes: [.wide, .small, .large], device: ("electrical.solar.*", "solar"),
            slots: [
                .init(id: "power", path: "panelPower"), .init(id: "current", path: "current"),
                .init(id: "voltage", path: "voltage", word: "Battery"), .init(id: "panel", path: "panelVoltage", word: "Panel")
            ]),
        "charger": .init(
            name: "Charger", sizes: [.wide, .small], device: ("electrical.chargers.*", "charger"), slots: charging),
        "alternator": .init(
            name: "Alternator", sizes: [.wide, .small], device: ("electrical.alternators.*", "alternator"), slots: charging)
    ]
}

/// What a widget says with room for one number: the main one, or the one in the worst alarm zone.
public struct WidgetReading: Sendable, Equatable {
    /// Which of its two names someone asked for.
    public enum Called: String, Sendable { case short, full }

    public let title: String
    /// What to call it where the title doesn't fit.
    public var short: String?
    public var called: Called?
    /// What it says in place of a number.
    public var note: String?
    /// The number, with a degree or percent sign against it. Any other unit is on its own.
    public var number = ValuePart(text: "—")
    public var unit: String?
    /// Which value it is, where the unit doesn't say.
    public var word: String?
    /// How serious the zone is that the number is in, and what the zone says.
    public var level: UrgentLevel?
    public var message: String?
    /// The server stopped hearing the value it shows.
    public var isStale = false
    /// The value a touch opens.
    public var opens: String?

    /// All of it in words.
    public var spoken: String {
        if let note { return note }
        let hasValue = number.text != "—"
        let value = [word, hasValue ? BoatData.text([number]) : "No value", hasValue ? unit : nil].compactMap(\.self).joined(separator: " ")
        return [value, level?.name, level == nil ? nil : message, isStale ? "Not heard lately" : nil].compactMap(\.self).joined(separator: ", ")
    }
}

extension BoatData {
    /// What a widget says about this boat.
    ///
    /// - Parameter definitions: The server's units, for a widget that has one of its own.
    public func read(_ widget: Widget, definitions: JSON? = nil) -> WidgetReading {
        let options = widget.fields["options"]
        let label = options?["label"]?.string.flatMap { $0.isEmpty ? nil : $0 }
        guard let kind = WidgetKind.all[widget.kind] else {
            return WidgetReading(title: label ?? "Widget", note: "“\(widget.kind)” isn’t available here.")
        }
        let root = widget.fields["root"]?.string.flatMap { $0.isEmpty ? nil : $0 }
        let chosen = kind.slots.compactMap { slot in
            Choice(widget.fields["paths"]?[slot.id]).map { (slot, $0) }
                ?? root.flatMap { root in slot.path.map { (slot, Choice(path: "\(root).\($0)")) } }
        }
        guard !chosen.isEmpty else {
            return WidgetReading(title: kind.name, note: "Choose a \(kind.device?.noun ?? "value")")
        }
        // A device can do without what the boat doesn't report of it.
        let shown = chosen.filter { kind.device == nil || items[$0.1.path] != nil }
        let names: (name: String, short: String?)
        if let device = kind.device, let root {
            names = deviceNames(root, each: device.each, noun: device.noun)
        } else if let path = shown.first?.1.path {
            let item = items[path] ?? Item(path: path, value: .null)
            names = (item.name, shortName(item))
        } else {
            names = (kind.name, nil)
        }
        let title = label ?? names.name
        guard !shown.isEmpty else { return WidgetReading(title: title, note: "Not reported right now") }

        let decimals = options?["decimals"]?.number.flatMap { (0...3).contains($0) ? Int(exactly: $0) : nil }
        let zones = shown.map { _, choice in choice.ignoresZones ? nil : items[choice.path].flatMap { zone(at: $0, choice) } }
        let worst = zones.indices.reduce(0) { best, next in
            guard let level = zones[next]?.level else { return best }
            return zones[best].map { level > $0.level } ?? true ? next : best
        }
        let (slot, choice) = shown[worst]
        let (number, unit) = read(choice, decimals, definitions)
        return WidgetReading(
            // Someone's own name for it has no shorter form.
            title: title, short: label == nil ? names.short : nil,
            called: options?["name"]?.string.flatMap(WidgetReading.Called.init), number: number, unit: unit, word: slot.word,
            level: zones[worst]?.level, message: zones[worst]?.message,
            isStale: items[choice.path].flatMap(choice.reading)?.isTimedOut == true, opens: choice.path)
    }

    /// What someone chose for one of a widget's values.
    private struct Choice {
        let path: String
        var source: String?
        var unit: String?
        var hasSides: Bool?
        var ignoresZones = false

        init(path: String) { self.path = path }

        init?(_ saved: JSON?) {
            guard let path = saved?["path"]?.string, !path.isEmpty else { return nil }
            self.path = path
            source = saved?["source"]?.string
            unit = saved?["unit"]?.string
            hasSides = saved?["sides"]?.bool
            ignoresZones = saved?["ignoreZones"]?.bool == true
        }

        func reading(of item: Item) -> Reading? {
            guard let source, !source.isEmpty else { return item.reading }
            return item.values[source]
        }
    }

    private func read(_ choice: Choice, _ decimals: Int?, _ definitions: JSON?) -> (ValuePart, unit: String?) {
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
    private func displayUnits(of item: Item, _ picked: String?, _ definitions: JSON?) -> DisplayUnits? {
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
    private func zone(at item: Item, _ choice: Choice) -> (level: UrgentLevel, message: String?)? {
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
    private func deviceNames(_ root: String, each: String, noun: String) -> (name: String, short: String?) {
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
    private func shortName(_ item: Item) -> String? {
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
