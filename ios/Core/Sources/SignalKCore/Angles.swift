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
    /// The values whose usual range runs either side of zero, from src/data/metadata.json. A `*` stands for one part of a path.
    private static let sided = [
        "environment.wind.angleApparent", "environment.wind.angleTrueGround", "environment.wind.angleTrueWater", "design.keel.angle",
        "navigation.attitude.roll", "propulsion.*.drive.thrustAngle", "steering.autopilot.target.windAngleApparent",
        "steering.autopilot.target.windAngleTrue", "steering.rudderAngle", "steering.rudderAngleTarget"
    ].map(parts(of:))

    /// For an angle that Signal K has no preferred unit for.
    static let degrees = DisplayUnits(formula: "value * 180 / 3.141592653589793", symbol: "°", displayFormat: "0")

    /// Whether an angle is to one side of the boat or the other, which its range says by running either side of zero.
    static func hasSides(_ meta: Meta?, path: String) -> Bool {
        guard meta?.units == "rad" else { return false }
        let path = parts(of: path)
        let isUsual = sided.contains { $0.count == path.count && zip($0, path).allSatisfy { $0 == "*" || $0 == $1 } }
        let range = meta?.fields["displayScale"]
        return (range?["lower"]?.number ?? (isUsual ? -1 : 0)) < 0 && (range?["upper"]?.number ?? (isUsual ? 1 : 0)) > 0
    }

    /// An angle as its size and its side. One decimal is what Signal K uses for all angles, bearings too, and reads as whole
    /// degrees here. Any other number of decimals is one somebody chose.
    static func part(_ value: Double, _ display: DisplayUnits?) -> ValuePart {
        var units = display?.formula.flatMap { Units.convert(value, $0) } != nil ? display! : degrees
        if ["°", "deg"].contains(units.symbol), ["0.0", ".0"].contains(units.displayFormat ?? "0.0") { units.displayFormat = "0" }
        func read(_ angle: Double) -> String { Units.format(angle, units, units: "rad") }
        // Some devices report 350° for 10° to port.
        let angle = abs(value) > .pi ? atan2(sin(value), cos(value)) : value
        let text = read(abs(angle))
        let isAhead = text == read(0) || text == read(.pi)
        return ValuePart(text: text, side: isAhead ? nil : angle < 0 ? .port : .starboard, isSided: true)
    }
}
