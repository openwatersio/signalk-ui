/// One of the boat's sets of units, such as Nautical (Metric).
public struct UnitPreset: Sendable, Equatable, Identifiable {
    /// Such as `nautical-metric`.
    public let id: String
    public let name: String

    /// The kinds of value that tell presets apart at a glance.
    private static let sampled = ["speed", "depth", "temperature", "pressure"]

    /// The server's own, then those an admin made. One made with the ID of the server's own takes its place there.
    static func all(_ list: JSON) -> [UnitPreset] {
        func read(_ kind: String) -> [UnitPreset] {
            (list[kind]?.array ?? []).compactMap { one in one["name"]?.string.map { UnitPreset(id: $0, name: one["displayName"]?.string ?? $0) } }
        }
        let made = read("custom")
        return read("builtIn").filter { one in !made.contains { $0.id == one.id } } + made
    }

    /// A preset's units for a few kinds of value, such as "kn · m · °C · mbar". Nothing when it isn't a preset.
    public static func sample(of preset: JSON, definitions: JSON) -> String? {
        guard let categories = preset["categories"]?.object else { return nil }
        return sampled.compactMap { category in
            guard let units = categories[category] else { return nil }
            if let symbol = units["symbol"]?.string { return symbol.isEmpty ? nil : symbol }
            guard let stored = units["baseUnit"]?.string, let target = units["targetUnit"]?.string else { return nil }
            let symbol = definitions[stored]?["conversions"]?[target]?["symbol"]?.string ?? target
            return symbol.isEmpty ? nil : symbol
        }.joined(separator: " · ")
    }
}

/// The units someone sees and what they may choose. With security off there are no people, so there is only the boat's preset.
public struct UnitChoice: Sendable, Equatable {
    public let presets: [UnitPreset]
    /// The preset for everyone who hasn't chosen their own. An ID.
    public private(set) var boat: String?
    /// The preset someone chose for themselves. An ID.
    public private(set) var own: String?
    public let canChooseOwn: Bool
    public let canSetBoat: Bool
    private let activeName: String?

    /// What the server goes by when the boat has no preset.
    private static let standard = "nautical-metric"

    /// - Parameters:
    ///   - active: the preset the boat uses, which anyone can read. It has the preset's name and not its ID.
    ///   - config: the boat's setting, as an admin reads it.
    ///   - own: what the server keeps for whoever is signed in. It goes by that for someone who may no longer change it too.
    /// Nothing when one of them isn't an answer from the server, such as a page from a proxy.
    public init?(presets list: JSON, active: JSON, config: JSON?, own mine: JSON?, access: Access) {
        guard [list, active, config, mine].allSatisfy({ $0 == nil || $0?.object != nil }), list["builtIn"]?.array != nil else { return nil }
        presets = UnitPreset.all(list)
        canChooseOwn = access.isSignedIn && access.canWrite
        canSetBoat = access.isAdmin
        activeName = active["name"]?.string
        let set = config?["activePreset"]?.string
        // One that was deleted can still be set, and the server uses another.
        boat = presets.first { $0.id == set }?.id
            ?? presets.first { [activeName] in $0.name == activeName }?.id
            ?? (access.isAdmin ? Self.standard : nil)
        // The server goes by the boat's when the one someone chose has been deleted.
        let chosen = access.isSignedIn ? mine?["activePreset"]?.string : nil
        own = presets.contains { $0.id == chosen } ? chosen : nil
    }

    public var canChange: Bool { canChooseOwn || canSetBoat }

    /// The boat's units by name.
    public var boatName: String? { boat.map(name(of:)) ?? activeName }

    /// The units someone sees, by name.
    public var currentName: String? { own.map(name(of:)) ?? boatName }

    public func name(of id: String) -> String { presets.first { $0.id == id }?.name ?? id }

    /// Whether an admin has units that not everyone gets.
    public var canShareOwn: Bool { canChooseOwn && canSetBoat && own != nil && own != boat }

    /// The same after someone chose their own, or with none the boat's.
    public func choosing(own preset: String?) -> UnitChoice {
        var changed = self
        changed.own = preset
        return changed
    }

    /// The same after an admin chose the boat's.
    public func choosing(boat preset: String) -> UnitChoice {
        var changed = self
        changed.boat = preset
        return changed
    }
}
