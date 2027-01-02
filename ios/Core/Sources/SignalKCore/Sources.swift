import Foundation

/// What the sources of the boat's data are called.
///
/// A source is named by its connection's ID followed by the device behind it: `venus.com.victronenergy.tank.23` is device
/// `com.victronenergy.tank.23` on connection `venus`. A plugin's own data has no device.
public struct Sources: Sendable, Equatable {
    /// What the server knows about each device, by connection. Missing until it has said.
    public var tree: JSON?
    /// The names people gave, by source.
    public var names: [String: String]

    public init(tree: JSON? = nil, names: [String: String] = [:]) { (self.tree, self.names) = (tree, names) }

    public static func connection(of source: String) -> String { String(source.prefix { $0 != "." }) }

    /// The device's own ID, which is empty for a source that has none.
    public static func device(of source: String) -> String { String(source.drop { $0 != "." }.dropFirst()) }

    /// The device's given name, its model, the kind of equipment its talker is, or its ID.
    public func title(of source: String) -> String { given(source) ?? ownTitle(of: source) }

    /// What it is called when nobody has named it.
    public func ownTitle(of source: String) -> String {
        let device = Self.device(of: source)
        if device.isEmpty { return source }
        return words(source, "modelId") ?? talker(of: source).flatMap { Self.talkers[$0] } ?? device
    }

    /// Who made it, and its ID when the title hides that.
    public func line(of source: String) -> String? {
        let title = title(of: source), device = Self.device(of: source)
        let id = device.isEmpty ? source : device
        let maker = words(source, "manufacturerCode").flatMap { $0 == title ? nil : $0 }
        let hidden = title == id ? nil : talker(of: source).map { "Talker \($0)" } ?? id
        let line = [maker, hidden].compactMap(\.self).joined(separator: " · ")
        return line.isEmpty ? nil : line
    }

    /// What the device says about itself.
    public func details(of source: String) -> [(title: String, value: String)] {
        [
            ("Manufacturer", words(source, "manufacturerCode")),
            ("Model", words(source, "modelId")),
            ("Instance", words(source, "deviceInstance")),
            ("Serial number", words(source, "modelSerialCode")),
            ("Software version", words(source, "softwareVersionCode")),
            ("Talker ID", info(source)?["talker"].flatMap(Self.words)),
        ].compactMap { title, value in value.map { (title, $0) } }
    }

    private func given(_ source: String) -> String? { names[source].flatMap { $0.isEmpty ? nil : $0 } }
    private func info(_ source: String) -> JSON? { tree?[Self.connection(of: source)]?[Self.device(of: source)] }
    private func words(_ source: String, _ field: String) -> String? { info(source)?["n2k"]?[field].flatMap(Self.words) }

    private static func words(_ value: JSON) -> String? {
        switch value {
        case .null: nil
        case .string(let text): text.isEmpty ? nil : text
        default: value.text
        }
    }

    private func talker(of source: String) -> String? {
        if let talker = info(source)?["talker"]?.string { return talker }
        let device = Self.device(of: source)
        return device.wholeMatch(of: /[A-Z]{2}/) == nil ? nil : device
    }

    /// The kinds of equipment behind the NMEA 0183 talker IDs boats see most.
    private static let talkers = [
        "AG": "Autopilot", "AI": "AIS", "AP": "Autopilot", "BD": "GPS", "EC": "Chart plotter", "GA": "GPS", "GB": "GPS", "GL": "GPS",
        "GN": "GPS", "GP": "GPS", "HC": "Compass", "HE": "Gyro compass", "II": "Instruments", "IN": "Instruments", "RA": "Radar",
        "SD": "Depth sounder", "VD": "Speed log", "VW": "Speed log", "WI": "Weather station", "YX": "Transducer",
    ]
}

extension BoatData {
    /// The sources of one connection that report something, with device 9 before 10.
    public func sources(on connection: String) -> [String] {
        Set(items.values.flatMap(\.values.keys)).filter { Sources.connection(of: $0) == connection }
            .sorted { $0.localizedStandardCompare($1) == .orderedAscending }
    }

    /// The data one source reports, by path, as if it were the only one: each value is its own reading, whichever source Signal
    /// K is using. A connection's ID stands for all of its devices, and then it is the one in use, or the one heard last.
    public func reported(by source: String) -> [Item] {
        let isAll = Sources.device(of: source).isEmpty
        return items.values.compactMap { item in
            let own = item.values.filter { $0.key == source || isAll && Sources.connection(of: $0.key) == source }
            guard let last = own.max(by: { ($0.value.heardAt ?? 0, $1.key) < ($1.value.heardAt ?? 0, $0.key) })?.key else { return nil }
            let chosen = item.source.flatMap { own[$0] == nil ? nil : $0 } ?? last
            var item = item
            (item.source, item.reading, item.values) = (chosen, own[chosen]!, own)
            return item
        }
        .sorted { $0.path < $1.path }
    }
}
