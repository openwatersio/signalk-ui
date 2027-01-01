import Foundation

/// What Signal K says about a path besides its value: what it is, its units, and how to show it.
public struct Meta: Sendable, Equatable {
    public var fields: JSON.Object

    public init(_ fields: JSON.Object = JSON.Object()) { self.fields = fields }

    public var description: String? { fields["description"]?.string }
    public var units: String? { fields["units"]?.string }
    var shortName: String? { fields["shortName"]?.string }
    var longName: String? { fields["longName"]?.string }
    public var displayName: String? { fields["displayName"]?.string.flatMap { $0.isEmpty ? nil : $0 } }
    public var displayUnits: DisplayUnits? { fields["displayUnits"].map(DisplayUnits.init) }

    /// What is known once an update has said something. The server's own updates hold all of it, so what they leave out has
    /// been removed. An add-on's holds only what it sets.
    public init(_ said: JSON.Object, from source: String, after known: Meta?) {
        guard source.isEmpty || source == "defaults" else {
            self.init((known?.fields ?? JSON.Object()).merging(said))
            return
        }
        var all = said
        // Servers before 2.36 leave out units that come from the preset. Any stored for the value itself have been removed.
        if said["displayUnits"] == nil, let units = known?.fields["displayUnits"], known?.units == said["units"]?.string,
            units["override"]?["targetUnit"]?.string == nil, units["override"]?["displayFormat"]?.string == nil {
            all["displayUnits"] = units
        }
        self.init(all)
    }
}

/// One reading from one source.
public struct Reading: Sendable, Equatable {
    public var value: JSON
    public var timestamp: String?
    /// When it last arrived here, in milliseconds. Its timestamp can't say: a replayed log carries old ones.
    public var heardAt: Double?
    /// The server stopped hearing it for longer than its timeout.
    public var isTimedOut = false
    /// For one that timed out, the time of its last reading. Its timestamp is when the server gave up on it.
    public var lastTimestamp: String?
    /// For one that timed out, what it last was, where the server says.
    public var lastValue: JSON?

    /// When it was last heard from, in milliseconds: when it arrived here, or else the time of its last reading.
    public var lastHeard: Double? {
        heardAt ?? (isTimedOut ? lastTimestamp : timestamp).flatMap(date).map { $0.timeIntervalSince1970 * 1000 }
    }
}

/// A piece of the boat's data, with every source that reports it.
public struct Item: Sendable, Equatable, Identifiable {
    public var path: String
    /// The reading in use.
    public var reading: Reading
    /// The source whose value is in use.
    public var source: String?
    public var meta: Meta?
    /// Every source that reports it, including the one in use.
    public var values: [String: Reading] = [:]
    /// How to show the parts of its value, which have no display units of their own, by the unit they're stored in.
    var partUnits: [String: DisplayUnits] = [:]

    public var id: String { path }
    public var value: JSON { reading.value }

    public init(path: String, value: JSON, meta: Meta? = nil) {
        self.path = path
        reading = Reading(value: value)
        self.meta = meta
    }

    /// Its name as someone would say it: environment.wind.speedApparent is "Apparent wind speed".
    public var name: String { meta?.displayName ?? spokenName(path) }

    /// Its name within its level, which says the rest: electrical.batteries.house.voltage is "Voltage".
    public var leafName: String { meta?.displayName ?? spokenLeafName(path) }

    /// The value as people read it: in the units they prefer, a position in degrees and minutes, an angle from the bow with
    /// its side.
    public var text: String { BoatData.text(valueParts(of: reading)) }

    /// One of its readings for showing, in as many parts as it has.
    public func valueParts(of reading: Reading) -> [ValuePart] { BoatData.valueParts(reading.value, meta, path: path, partUnits: partUnits) }

    /// Searches names, paths, descriptions and sources. Every word has to match somewhere.
    public func matches(_ query: String) -> Bool {
        let text = ([path, name, BoatData.groupName(BoatData.group(of: path)), meta?.shortName ?? "", meta?.longName ?? "", meta?.description ?? ""] + values.keys)
            .joined(separator: " ").lowercased()
        return query.lowercased().split(whereSeparator: \.isWhitespace).allSatisfy { text.contains($0) }
    }
}

/// One vessel's data, by path.
public struct BoatData: Sendable {
    public private(set) var items: [String: Item] = [:]
    private var partUnits: [String: DisplayUnits] = [:]

    public init() {}

    /// Shows the parts of values in the units a person's preferences pick.
    mutating func prefer(_ units: [String: DisplayUnits]) {
        partUnits = units
        for path in items.keys { items[path]?.partUnits = units }
    }

    /// How a preset shows each stored unit, for the parts of values, which the server gives no display units. Where
    /// several kinds of value share a unit, `primary` says which is meant, and without it the first the server lists is.
    public static func partUnits(preset: JSON, categories: JSON?, definitions: JSON?, primary: JSON?) -> [String: DisplayUnits] {
        var units: [String: DisplayUnits] = [:]
        var seen: Set<String> = []
        for (first, stored) in categories?["categoryToBaseUnit"]?.object?.entries ?? [] {
            guard let stored = stored.string, seen.insert(stored).inserted else { continue }
            let kind = primary?["effectivePrimary"]?[stored]?.string ?? first
            guard var shown = preset["categories"]?[kind]?.object, let target = shown["targetUnit"]?.string else { continue }
            let conversion = definitions?[stored]?["conversions"]?[target]
            guard let formula = target == stored ? "value" : conversion?["formula"]?.string else { continue }
            shown["formula"] = .string(formula)
            shown["symbol"] = .string(conversion?["symbol"]?.string ?? target)
            // Nothing can be stored for a part, so the decimals are only ever the preset's.
            shown["override"] = .object(JSON.Object())
            units[stored] = DisplayUnits(.object(shown))
        }
        return units
    }

    /// Starts from the server's whole tree.
    public init(tree: JSON) {
        // Two items share a path when a key spells out what others nest, and the last one counts.
        items = Dictionary(Self.flatten(tree).map { ($0.path, $0) }, uniquingKeysWith: { _, last in last })
    }

    /// A node in the server's tree is a piece of data when it holds a value; otherwise its keys lead further down.
    public static func flatten(_ tree: JSON, below prefix: String = "") -> [Item] {
        var items: [Item] = []
        for (key, node) in tree.object?.entries ?? [] {
            let path = prefix.isEmpty ? key : "\(prefix).\(key)"
            guard let fields = node.object else {
                // Such as the boat's name and MMSI at the top, or its call sign.
                if prefix.isEmpty && key != "uuid" || isIdentity(path) { items.append(Item(path: path, value: node)) }
                continue
            }
            if fields["value"] != nil || fields["values"] != nil {
                var item = Item(path: path, value: fields["value"] ?? .null, meta: fields["meta"]?.object.map(Meta.init))
                item.reading.timestamp = fields["timestamp"]?.string
                item.source = fields["$source"]?.string
                for (source, reading) in fields["values"]?.object?.entries ?? [] {
                    item.values[source] = Reading(
                        value: reading["value"] ?? .null, timestamp: reading["timestamp"]?.string, isTimedOut: isTimedOut(reading),
                        lastTimestamp: lastTimestamp(reading), lastValue: lastValue(reading))
                }
                item.reading.isTimedOut = isTimedOut(node)
                item.reading.lastTimestamp = lastTimestamp(node)
                item.reading.lastValue = lastValue(node)
                if let source = item.source, item.values[source] == nil { item.values[source] = item.reading }
                items.append(item)
            } else if key != "meta" {
                items += flatten(node, below: path)
            }
        }
        return items
    }

    /// Brings the data up to date, and says whether anything changed. The newest reading becomes the value; which source
    /// the server prefers isn't in a delta, so the one in use only changes when it is the one reporting.
    ///
    /// - Parameters:
    ///   - now: The time in milliseconds.
    ///   - newestWins: Signal K ranks the sources of your own boat only, so for any other vessel the newest reading is the
    ///     value.
    ///   - meta: Metadata by path. The server sends it just before the first value, when there is no item to keep it.
    @discardableResult
    public mutating func apply(_ delta: Delta, now: Double, newestWins: Bool = false, meta: [String: Meta] = [:]) -> Bool {
        var changed = false
        for update in delta.updates {
            for value in update.values {
                let identity = value.path.isEmpty
                    ? Self.identity(in: value.value)
                    : Self.isIdentity(value.path) ? [(value.path, value.value)] : []
                for (path, value) in identity {
                    var item = items[path] ?? Item(path: path, value: value)
                    item.reading.value = value
                    item.values = [:]
                    items[path] = item
                    changed = true
                }
                if value.path.isEmpty || !identity.isEmpty { continue }
                var item = items[value.path] ?? Item(path: value.path, value: value.value, meta: meta[value.path])
                func read(after last: Reading?) -> Reading {
                    // The server sends what it has when asked to follow it, which can be the hour-old reading already here.
                    // A timeout isn't a reading either, so neither counts as hearing from the source.
                    let isSame = update.timestamp != nil && last?.timestamp == update.timestamp && last?.value == value.value
                    return Reading(
                        value: value.value, timestamp: update.timestamp, heardAt: value.isTimedOut || isSame ? last?.heardAt : now,
                        isTimedOut: value.isTimedOut, lastTimestamp: value.lastTimestamp, lastValue: value.lastValue)
                }
                let isInUse = item.source == nil || item.source == update.source || newestWins && !value.isTimedOut
                if isInUse {
                    item.reading = read(after: item.reading)
                    if !update.source.isEmpty { item.source = update.source }
                }
                if !update.source.isEmpty { item.values[update.source] = read(after: item.values[update.source]) }
                item.partUnits = partUnits
                items[value.path] = item
                changed = true
            }
            for (path, fields) in update.meta {
                let known = items[path]?.meta
                items[path]?.meta = Meta(fields, from: update.source, after: known)
                changed = true
            }
        }
        return changed
    }

    mutating func setDisplayUnits(_ units: JSON, at path: String) {
        guard var fields = items[path]?.meta?.fields ?? items[path].map({ _ in JSON.Object() }) else { return }
        fields["displayUnits"] = units
        items[path]?.meta = Meta(fields)
    }

    mutating func setMeta(_ meta: Meta, at path: String) { items[path]?.meta = meta }

    /// What a vessel is, which Signal K keeps as plain values: no source, time or units.
    private static func isIdentity(_ path: String) -> Bool {
        ["name", "mmsi", "communication.callsignVhf"].contains(path) || path.hasPrefix("registrations.")
    }

    /// The plain values inside an update with an empty path, such as { communication: { callsignVhf: '7JDP' } }.
    private static func identity(in value: JSON, below prefix: String = "") -> [(String, JSON)] {
        (value.object?.entries ?? []).flatMap { key, inner in
            let path = prefix.isEmpty ? key : "\(prefix).\(key)"
            return inner.object != nil ? identity(in: inner, below: path) : isIdentity(path) ? [(path, inner)] : []
        }
    }
}

// MARK: - The tree

/// One level of the tree: the value at it, the values right under it, and the paths of the levels below.
public struct Level: Sendable, Equatable {
    public var path: String
    public var own: Item?
    public var values: [Item] = []
    public var levels: [String] = []
}

/// The levels from the top down to a path, and the path itself when it is a value at the end.
public struct Trail: Sendable, Equatable {
    public var levels: [String]
    public var value: String?
}

extension BoatData {
    private static let groups = [
        "navigation": "Navigation", "environment": "Environment", "electrical": "Electrical", "propulsion": "Engines",
        "tanks": "Tanks", "steering": "Steering", "performance": "Performance", "communication": "Communication",
        "design": "Boat", "sensors": "Sensors", "notifications": "Notifications", "providers": "Connections"
    ]
    /// Groups people look at most come first.
    private static let order = ["navigation", "environment", "electrical", "propulsion", "tanks", "steering", "performance"]

    public static func groupName(_ group: String) -> String { groups[group] ?? pathName(group) }

    /// The first part of a path. Paths at the top, such as name and mmsi, describe the boat.
    public static func group(of path: String) -> String { path.contains(".") ? parts(of: path)[0] : "design" }

    /// A level's name: Data at the top, a group's name, or the last part of its path in words.
    public static func levelName(_ path: String) -> String {
        path.isEmpty ? "Data" : path.contains(".") ? pathName(path) : groupName(path)
    }

    /// The level at `path`. An empty path is the top.
    public func level(at path: String) -> Level {
        var level = Level(path: path, own: items[path])
        var below: Set<String> = []
        let start = path.isEmpty ? "" : "\(path)."
        for item in items.values where item.path.hasPrefix(start) && item.path != path {
            let rest = item.path.dropFirst(start.count)
            if let dot = rest.firstIndex(of: ".") { below.insert(start + rest[..<dot]) } else { level.values.append(item) }
        }
        // A value with more below it is listed as a level, and shows at the top of that level.
        level.values.removeAll { below.contains($0.path) }
        level.values.sort { inNameOrder(($0.leafName, $0.path), ($1.leafName, $1.path)) }
        func rank(_ path: String) -> Int { Self.order.firstIndex(of: path) ?? Self.order.count }
        level.levels = below.sorted {
            rank($0) == rank($1) ? inNameOrder((Self.levelName($0), $0), (Self.levelName($1), $1)) : rank($0) < rank($1)
        }
        return level
    }

    /// Whether anything sits below the path, which makes it a level to open and not only a value.
    public func hasLevels(below path: String) -> Bool { items.keys.contains { $0.hasPrefix("\(path).") } }

    public func trail(to path: String) -> Trail {
        var levels = [""]
        let parts = path.isEmpty ? [] : parts(of: path)
        for count in parts.indices.map({ $0 + 1 }) {
            let at = parts.prefix(count).joined(separator: ".")
            guard hasLevels(below: at) else { break }
            levels.append(at)
        }
        return Trail(levels: levels, value: path.isEmpty || levels.last == path ? nil : path)
    }
}

// MARK: - Values in words

extension BoatData {
    public static func text(_ value: JSON, _ meta: Meta? = nil, path: String = "") -> String { text(valueParts(value, meta, path: path)) }

    /// One end of a limit, as the value itself is shown. It leaves out our default of whole degrees, which would misstate when
    /// the alarm sounds.
    static func limitText(_ end: Double, _ meta: Meta, path: String) -> String {
        guard Angles.hasSides(meta, path: path) else { return Units.format(end, meta.displayUnits, units: meta.units) }
        var units = meta.displayUnits.flatMap { $0.formula.flatMap { Units.convert(end, $0) } == nil ? nil : $0 } ?? Angles.degrees
        units.displayFormat = meta.displayUnits?.displayFormat ?? "0.0"
        units.isFormatChosen = true
        return text([Angles.part(end, units)])
    }

    public static func text(_ parts: [ValuePart]) -> String {
        parts.map { [$0.name, $0.text, $0.side?.rawValue].compactMap(\.self).joined(separator: " ") }.joined(separator: ", ")
    }

    public static func valueParts(_ value: JSON, _ meta: Meta?, path: String, partUnits: [String: DisplayUnits] = [:]) -> [ValuePart] {
        if let number = value.number, number.isFinite, Angles.hasSides(meta, path: path) { return [Angles.part(number, meta?.displayUnits(at: path))] }
        return named(value, meta, path: path, partUnits) ?? [ValuePart(text: plain(value, meta, path: path))]
    }

    /// The parts of a value that has a few with names, such as an attitude.
    private static func named(_ value: JSON, _ meta: Meta?, path: String, _ partUnits: [String: DisplayUnits]) -> [ValuePart]? {
        guard let object = value.object, position(object) == nil, object["message"]?.string == nil else { return nil }
        let entries = object.entries.filter { _, part in
            switch part {
            case .null, .array, .object: false
            default: true
            }
        }
        guard (1...3).contains(entries.count) else { return nil }
        return entries.map { key, part in
            let about = meta?.fields["properties"]?[key]?.object.map(Meta.init)
            guard let number = part.number, let unit = about?.units else {
                return ValuePart(name: pathName(key), text: part.string ?? part.text)
            }
            let place = "\(path).\(key)"
            let units = (about?.displayUnits ?? partUnits[unit] ?? (unit == "rad" ? Angles.degrees : nil))?.withDefault(at: place)
            if number.isFinite, Angles.hasSides(about, path: place) {
                var read = Angles.part(number, units)
                read.name = pathName(key)
                return read
            }
            // The sign of a number that rounds to zero. A duration that starts with a zero, such as -0d 01:00:00, keeps its own.
            let text = Units.format(number, units, units: unit).replacing(/^-(?=0(\.0+)?(?![\d.:]|d .*[1-9]))/, with: "")
            return ValuePart(name: pathName(key), text: text)
        }
    }

    private static func position(_ object: JSON.Object) -> String? {
        guard let latitude = object["latitude"]?.number, let longitude = object["longitude"]?.number,
            abs(latitude) <= 90, abs(longitude) <= 180
        else { return nil }
        return "\(degrees(latitude, "N", "S"))  \(degrees(longitude, "E", "W"))"
    }

    private static func plain(_ value: JSON, _ meta: Meta?, path: String) -> String {
        switch value {
        case .null: return "—"
        case .number(let number): return Units.format(number, meta?.displayUnits(at: path), units: meta?.units)
        case .bool(let bool): return bool ? "Yes" : "No"
        case .string(let string): return string
        case .array: return value.text
        case .object(let object): return position(object) ?? object["message"]?.string ?? value.text
        }
    }

    private static func degrees(_ value: Double, _ positive: String, _ negative: String) -> String {
        var whole = abs(value).rounded(.down)
        var minutes = fixed((abs(value) - whole) * 60, 3)
        if minutes == "60.000" { (whole, minutes) = (whole + 1, "0.000") }
        let padding = String(repeating: "0", count: max(0, 6 - minutes.count))
        return "\(Int(whole))°\(padding)\(minutes)′ \(value < 0 ? negative : positive)"
    }

    /// How long ago, in a few words.
    public static func ago(seconds: Double) -> String {
        let seconds = Int(exactly: max(0, seconds.rounded())) ?? .max
        return switch seconds {
        case ..<5: "just now"
        case ..<60: "\(seconds) s ago"
        case ..<3600: "\(seconds / 60) min ago"
        case ..<86400: "\(seconds / 3600) h ago"
        default: "\(seconds / 86400) d ago"
        }
    }
}
