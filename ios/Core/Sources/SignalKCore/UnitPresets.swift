import Foundation

/// How a preset is shown, named, saved and deleted, as the web UI does it. The server keeps what either saves.
public enum UnitPresets {
    /// What the server goes by when the boat has no preset.
    public static let standard = "nautical-metric"

    /// Decimal places as a display format, such as "0.0" for one. Other formats, such as a time layout, aren't counted.
    public static let decimals = ["0", "0.0", "0.00", "0.000"]

    /// Each of `decimals` as an example, which reads more plainly than a count.
    public static let examples = ["12", "12.3", "12.34", "12.345"]

    /// Names for the server's kinds of value, most familiar first. Others, such as one an admin adds, use their own name.
    private static let names: KeyValuePairs = [
        "speed": "Speed", "depth": "Depth", "distance": "Distance", "length": "Length", "temperature": "Temperature",
        "pressure": "Pressure", "angle": "Angle", "angleDegrees": "Angle given in degrees", "angularVelocity": "Rate of turn",
        "volume": "Volume", "volumeRate": "Flow", "voltage": "Voltage", "current": "Current", "power": "Power", "energy": "Energy",
        "charge": "Charge", "percentage": "Ratio", "frequency": "Frequency", "time": "Duration", "mass": "Weight", "area": "Area",
        "dataSize": "Data size", "dateTime": "Date and time", "epoch": "Time since 1970", "boolean": "On or off",
        "unitless": "Without a unit",
    ]

    /// IDs longer than this make awkward file names, and nothing needs one.
    private static let maxIDLength = 64

    public static func title(of category: String) -> String {
        if let known = names.first(where: { $0.key == category }) { return known.value }
        var spaced = ""
        var last: Character?
        for letter in category {
            if let last, last.isASCII, last.isLowercase, letter.isASCII, letter.isUppercase { spaced.append(" ") }
            spaced.append(letter)
            last = letter
        }
        return spaced.prefix(1).uppercased() + spaced.dropFirst()
    }

    /// One kind of value in a preset.
    public struct Kind: Sendable, Equatable, Identifiable {
        public let category: String
        public let title: String
        /// The unit it shows in.
        public let unit: String?
        /// What it can be shown in, as a unit and its label.
        public let units: [Unit]
        /// How its number is written, when the preset says.
        public let format: String?
        /// Whether `format` is a number of decimal places, or nothing. Another, such as a time layout, stays as it is.
        public let hasDecimals: Bool
        public var id: String { category }
    }

    public struct Unit: Sendable, Equatable, Identifiable {
        public let id: String
        public let label: String
    }

    /// The kinds worth showing: the ones with more than one unit to choose from, most familiar first.
    ///
    /// - Parameter definitions: The server's units. Without them, every kind shows.
    public static func kinds(_ categories: JSON?, definitions: JSON?) -> [Kind] {
        let known = definitions?.object == nil ? nil : definitions
        let shown = (categories?.object?.entries ?? []).compactMap { category, units -> Kind? in
            guard let stored = units["baseUnit"]?.string, !stored.isEmpty else { return nil }
            if let known, choices(stored, known, current: nil).count < 2 { return nil }
            let format = units["displayFormat"]?.string.flatMap { $0.isEmpty ? nil : $0 }
            let unit = units["targetUnit"]?.string.flatMap { $0.isEmpty ? nil : $0 }
            return Kind(
                category: category, title: title(of: category), unit: unit, units: choices(stored, known, current: unit), format: format,
                hasDecimals: format.map(decimals.contains) ?? true)
        }
        func rank(_ kind: Kind) -> Int { names.firstIndex { $0.key == kind.category } ?? names.count }
        return shown.enumerated().sorted { a, b in
            let (first, second) = (rank(a.element), rank(b.element))
            if first != second { return first < second }
            let byName = a.element.title.localizedCompare(b.element.title)
            return byName == .orderedSame ? a.offset < b.offset : byName == .orderedAscending
        }.map(\.element)
    }

    /// The units a kind can be shown in: the stored unit itself and each conversion. One the server doesn't define, such as from
    /// another boat's file, stays.
    private static func choices(_ stored: String, _ definitions: JSON?, current: String?) -> [Unit] {
        func label(_ unit: String, _ longName: String?, _ symbol: String?) -> String {
            let shown = symbol.flatMap { $0.isEmpty ? nil : $0 } ?? unit
            guard let longName, !longName.isEmpty, longName != shown else { return shown }
            return "\(longName) (\(shown))"
        }
        var all: [Unit]
        if let definition = definitions?[stored]?.object {
            all = (definition["conversions"]?.object?.entries ?? []).map { unit, conversion in
                Unit(id: unit, label: label(unit, conversion["longName"]?.string, conversion["symbol"]?.string))
            }
            if !all.contains(where: { $0.id == stored }) {
                all.insert(Unit(id: stored, label: label(stored, definition["longName"]?.string, stored)), at: 0)
            }
        } else {
            all = [Unit(id: stored, label: stored)]
        }
        if let current, !all.contains(where: { $0.id == current }) { all.append(Unit(id: current, label: current)) }
        return all
    }

    /// An ID the server accepts, such as `nautical-metric-feet`, made from what people call a preset.
    ///
    /// - Parameter taken: Every ID in use. IDs are file names, which may not tell case apart, so case doesn't make one free.
    public static func id(for name: String, taken: [String]) -> String {
        var plain = ""
        var isBetween = false
        // Accents come apart from their letters, and go.
        for scalar in name.decomposedStringWithCompatibilityMapping.unicodeScalars {
            switch scalar.properties.generalCategory {
            case .nonspacingMark, .spacingMark, .enclosingMark: continue
            default: break
            }
            if scalar.isASCII, let letter = Optional(Character(scalar)), letter.isLetter || letter.isNumber {
                if isBetween { plain.append("-") }
                isBetween = false
                plain.append(contentsOf: letter.lowercased())
            } else {
                isBetween = true
            }
        }
        if isBetween { plain.append("-") }
        var base = String(plain.prefix(maxIDLength))
        if base.hasPrefix("-") { base.removeFirst() }
        if base.hasSuffix("-") { base.removeLast() }
        if base.isEmpty { base = "preset" }
        let used = Set(taken.map { $0.lowercased() })
        var id = base
        var number = 2
        while used.contains(id) {
            let suffix = "-\(number)"
            var stem = String(base.prefix(maxIDLength - suffix.count))
            if stem.hasSuffix("-") { stem.removeLast() }
            id = stem + suffix
            number += 1
        }
        return id
    }

    /// What a save says when another preset has the name. The boat's list at that moment decides, not the one a form opened with.
    public static let nameTaken = "Another preset has this name"

    /// Whether another preset has a name. Names have to differ, because anyone who can't read the boat's setting finds the
    /// boat's preset by its name.
    ///
    /// - Parameters:
    ///   - id: The preset the name is for, or nothing for a new one.
    ///   - list: The presets, as the server lists them.
    public static func isTaken(_ name: String, by id: String?, in list: JSON?) -> Bool {
        let typed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        return summaries(list).contains { one in
            one["name"]?.string != id && (one["displayName"]?.string ?? one["name"]?.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines) == typed
        }
    }

    /// Every ID in use.
    public static func ids(in list: JSON?) -> [String] { summaries(list).compactMap { $0["name"]?.string } }

    public static func isCustom(_ id: String, in list: JSON?) -> Bool { (list?["custom"]?.array ?? []).contains { $0["name"]?.string == id } }

    private static func summaries(_ list: JSON?) -> [JSON] { (list?["builtIn"]?.array ?? []) + (list?["custom"]?.array ?? []) }

    /// The preset in a file's text, such as one exported from another boat, or nothing when the text isn't one. The server
    /// refuses a preset without a name or kinds of value, and a kind without a stored unit and a unit to show it in.
    public static func fromFile(_ text: String) -> JSON.Object? {
        guard let value = (try? JSON.parse(text))?.object, let name = value["name"]?.string,
            !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, let categories = value["categories"]?.object, !categories.keys.isEmpty
        else { return nil }
        let isWhole = categories.entries.allSatisfy { $0.value.object != nil && $0.value["baseUnit"]?.string != nil && $0.value["targetUnit"]?.string != nil }
        return isWhole ? value : nil
    }

    /// A preset as the text of a file another boat can import.
    public static func fileText(_ preset: JSON.Object) -> String { JSON.object(preset).indented }

    /// A file's text as a browser reads it, without the mark some editors start one with. A file over `most` bytes is no
    /// preset, and has no text.
    public static func text(ofFile bytes: Data, most: Int = mostFileBytes) -> String {
        guard bytes.count <= most else { return "" }
        let text = String(decoding: bytes, as: UTF8.self)
        return text.hasPrefix("\u{FEFF}") ? String(text.unicodeScalars.dropFirst()) : text
    }

    /// No preset comes near this, and a file that isn't one could be any size.
    public static let mostFileBytes = 1_000_000

    /// Where a preset from a file goes.
    public struct Import: Sendable, Equatable {
        public let id: String
        /// Whether a preset of the boat's own has that ID, and saving takes its place.
        public let replaces: Bool
        public let preset: JSON.Object
    }

    /// The file's name gives the ID, as the server's own upload does, so exporting and importing a preset again replaces it.
    /// A built-in preset's ID gets a new one, since a custom preset would hide it.
    public static func importTarget(fileName: String, preset: JSON.Object, list: JSON?) -> Import {
        let builtIn = (list?["builtIn"]?.array ?? []).compactMap { $0["name"]?.string }
        let custom = (list?["custom"]?.array ?? []).compactMap { $0["name"]?.string }
        let stem = fileName.lowercased().hasSuffix(".json") ? String(fileName.dropLast(5)) : fileName
        // IDs are file names on the server, which may or may not tell case apart, so case doesn't make a new one.
        func same(_ a: String, _ b: String) -> Bool { a.lowercased() == b.lowercased() }
        let name = (preset["name"]?.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        // What the server allows in an ID.
        let isID = !stem.isEmpty && stem.count <= maxIDLength && stem.unicodeScalars.allSatisfy { $0.isASCII && (Character($0).isLetter || Character($0).isNumber || $0 == "_" || $0 == "-") }
        let named = custom.first { $0 == stem } ?? custom.first { same($0, stem) } ?? (isID ? stem : id(for: stem.isEmpty ? name : stem, taken: builtIn + custom))
        let id = builtIn.contains { same($0, named) } ? id(for: named, taken: builtIn + custom) : named
        let names = summaries(list).filter { $0["name"]?.string != id }
            .map { ($0["displayName"]?.string ?? $0["name"]?.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines) }
        var unique = name
        var number = 2
        while names.contains(unique) {
            unique = "\(name) \(number)"
            number += 1
        }
        var imported = preset
        if imported["version"] == nil || imported["version"] == .null { imported["version"] = "1.0.0" }
        imported["name"] = .string(unique)
        return Import(id: id, replaces: custom.contains(id), preset: imported)
    }

    /// The categories with one setting of a kind changed, or taken away when there is no value.
    public static func with(_ categories: JSON.Object, _ category: String, _ key: String, _ value: String?) -> JSON.Object {
        var changed = categories
        var kind = categories[category]?.object ?? JSON.Object()
        kind[key] = value.map(JSON.string)
        changed[category] = .object(kind)
        return changed
    }

    /// A custom preset with a new name and units. Whatever else it holds stays.
    public static func changed(_ preset: JSON.Object, name: String, categories: JSON.Object) -> JSON.Object {
        var changed = preset
        if preset["version"]?.string == nil { changed["version"] = "1.0.0" }
        changed["name"] = .string(name)
        changed["categories"] = .object(categories)
        return changed
    }

    /// A new preset made from one that can't change, which `title` names.
    public static func copied(_ preset: JSON.Object, from title: String, name: String, categories: JSON.Object) -> JSON.Object {
        var copied = changed(preset, name: name, categories: categories)
        copied["description"] = .string("Started from \(title).")
        return copied
    }

    /// What deleting a preset does to the people who use it, for the question that asks first.
    ///
    /// - Parameter boat: The default, when it is known.
    public static func whatDeletingDoes(_ id: String, boat: String?, list: JSON?) -> String {
        guard boat == id else { return "Anyone who chose it goes back to the default." }
        let named = (list?["builtIn"]?.array ?? []).first { $0["name"]?.string == standard }?["displayName"]?.string ?? standard
        return "It’s the default, so \(named) becomes the default. Anyone who chose it goes back to the default too."
    }
}
