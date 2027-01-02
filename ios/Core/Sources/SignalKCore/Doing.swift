import Foundation

extension BoatData {
    /// The values that ``doing`` takes.
    public static let doingPaths = ["navigation.state", "navigation.speedOverGround", "navigation.courseOverGroundTrue"]

    /// What the boat is doing, in a few words, with its speed and course when it is moving. Nothing when it doesn't say.
    public var doing: String? {
        let said = items["navigation.state"]?.value.string?.lowercased()
        let state = said.flatMap { Self.states[$0] }
        let speed = items["navigation.speedOverGround"], course = items["navigation.courseOverGroundTrue"]
        // By what it says it is doing, or by its speed when it doesn't say.
        let isUnderway = state == nil ? speed?.value.number ?? 0 > 0.5 : !Self.atRest.contains(said!)
        guard isUnderway else { return state }
        return [
            state ?? "Under way",
            speed.flatMap { item in item.value.number.map { item.shown($0) ?? "\(fixed($0 * 1.943844, 1)) kn" } },
            course.flatMap { item in item.value.number.map { Self.course($0, item) } }
        ].compactMap(\.self).joined(separator: " · ")
    }

    private static let states = [
        "anchored": "At anchor", "moored": "Moored", "sailing": "Sailing", "motoring": "Motoring", "aground": "Aground",
        "not-under-way": "Not under way", "fishing": "Fishing"
    ]
    private static let atRest: Set = ["anchored", "moored", "aground", "not-under-way"]

    /// Its degrees are said with three digits, from 000 up to 359.
    private static func course(_ value: Double, _ item: Item) -> String {
        let angle = value.truncatingRemainder(dividingBy: 2 * .pi)
        let around = angle < 0 ? angle + 2 * .pi : angle
        let text = item.shown(around) ?? "\(fixed(around * 180 / .pi, 0))°"
        guard let degrees = text.wholeMatch(of: /(\d+)((\.\d+)?°)/) else { return text }
        let whole = degrees.1 == "360" ? "0" : String(degrees.1)
        return String(repeating: "0", count: max(0, 3 - whole.count)) + whole + degrees.2
    }
}

extension Item {
    /// A number in the units chosen for the value, or nothing where none are.
    fileprivate func shown(_ value: Double) -> String? {
        guard let units = meta?.displayUnits?.withDefault(at: path), units.formula != nil else { return nil }
        return Units.format(value, units, units: meta?.units)
    }
}
