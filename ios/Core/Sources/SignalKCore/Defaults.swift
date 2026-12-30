/// What we say about a value where Signal K says nothing. The table is in MetaDefaults.swift.
struct Defaults: Sendable {
    /// The range a gauge shows, in the units the value is stored in.
    var lower: Double?
    var upper: Double?
    /// Where zero is on a dial, when it isn't at the top.
    var zero: String?
    /// The unit that `displayFormat` is for.
    var targetUnit: String?
    var displayFormat: String?

    private static let wild = metaDefaults.filter { $0.key.contains("*") }.map { (parts(of: $0.key), $0.value) }

    static func at(_ path: String) -> Defaults? {
        if let known = metaDefaults[path] { return known }
        let path = parts(of: path)
        return wild.first { $0.0.count == path.count && zip($0.0, path).allSatisfy { $0 == "*" || $0 == $1 } }?.1
    }
}

extension DisplayUnits {
    /// With the default number of decimals for a value whose decimals nobody chose. A default is for one unit.
    func withDefault(at path: String) -> DisplayUnits {
        guard !isFormatChosen, let known = Defaults.at(path), let format = known.displayFormat, known.targetUnit == targetUnit else { return self }
        var units = self
        units.displayFormat = format
        return units
    }
}

extension Meta {
    /// How to show the value at a path.
    func displayUnits(at path: String) -> DisplayUnits? { displayUnits?.withDefault(at: path) }
}
