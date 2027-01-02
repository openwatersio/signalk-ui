import Foundation

/// The side of the boat an angle from the bow or the centerline is on. Negative is to port.
public enum Side: String, Sendable { case port, starboard }

/// A value in words, or one part of a value that has several.
public struct ValuePart: Sendable, Equatable {
    public var name: String?
    public var text: String
    public var side: Side?
    /// Whether it can be on a side, though dead ahead and dead astern are on neither.
    public var isSided = false
}

enum Angles {
    /// For an angle that Signal K has no preferred unit for.
    static let degrees = DisplayUnits(formula: "value * 180 / 3.141592653589793", symbol: "°", displayFormat: "0")

    /// Whether an angle is to one side of the boat or the other, which its range says by running either side of zero.
    static func hasSides(_ meta: Meta?, path: String) -> Bool {
        guard meta?.units == "rad" else { return false }
        let known = Defaults.at(path)
        let range = meta?.fields["displayScale"]
        return (range?["lower"]?.number ?? known?.lower ?? 0) < 0 && (range?["upper"]?.number ?? known?.upper ?? 0) > 0
    }

    /// An angle as its size and its side. It is in whole degrees unless `decimals` or someone's preferences say another number of them.
    static func part(_ value: Double, _ display: DisplayUnits?, decimals: Int? = nil) -> ValuePart {
        var units = display?.formula.flatMap { Units.convert(value, $0) } != nil ? display! : degrees
        if ["°", "deg"].contains(units.symbol), !units.isFormatChosen { units.displayFormat = "0" }
        func read(_ angle: Double) -> String { Units.format(angle, units, units: "rad", decimals: decimals) }
        // Some devices report 350° for 10° to port.
        let angle = abs(value) > .pi ? atan2(sin(value), cos(value)) : value
        let text = read(abs(angle))
        let isAhead = text == read(0) || text == read(.pi)
        return ValuePart(text: text, side: isAhead ? nil : angle < 0 ? .port : .starboard, isSided: true)
    }
}
