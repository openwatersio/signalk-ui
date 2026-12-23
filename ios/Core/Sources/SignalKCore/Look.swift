/// The colors in use.
public enum Look: String, Sendable, CaseIterable {
    case light, dark, night

    public var palette: Palette {
        switch self {
        case .light: .light
        case .dark: .dark
        case .night: .night
        }
    }

    /// The colors to use when the boat decides. The display's own mode comes first, then day or night outside, then what
    /// the device prefers. Night is dark, and the red that keeps night vision while underway.
    public init(_ conditions: Conditions, devicePrefersDark: Bool) {
        // A chartplotter's display mode comes as a word, or with its backlight level as { mode, backlight }.
        let displayMode = conditions.displayMode?["mode"] ?? conditions.displayMode
        let light = [displayMode, conditions.mode].compactMap { $0?.string }.first { $0 == "day" || $0 == "night" }
        self = switch light {
        case "day": .light
        case "night": conditions.isUnderway ? .night : .dark
        default: devicePrefersDark ? .dark : .light
        }
    }
}

/// What the boat says about the light outside and whether it is moving.
public struct Conditions: Sendable, Equatable {
    public var displayMode: JSON?
    public var mode: JSON?
    public var state: JSON?

    public init(displayMode: JSON? = nil, mode: JSON? = nil, state: JSON? = nil) {
        self.displayMode = displayMode
        self.mode = mode
        self.state = state
    }

    /// The Signal K path behind each condition.
    public static let paths = ["environment.displayMode", "environment.mode", "navigation.state"]

    public mutating func set(_ path: String, _ value: JSON) {
        switch path {
        case "environment.displayMode": displayMode = value
        case "environment.mode": mode = value
        case "navigation.state": state = value
        default: break
        }
    }

    public mutating func apply(_ delta: Delta) {
        for update in delta.updates { for value in update.values { set(value.path, value.value) } }
    }

    var isUnderway: Bool {
        guard let state = state?.string?.lowercased() else { return false }
        // Values the specification keeps for later or uses as an example say nothing about the boat.
        let saysNothing = state.hasPrefix("reserved") || state.hasPrefix("not defined")
        return !saysNothing && !["anchored", "moored", "aground", "not-under-way"].contains(state)
    }
}
