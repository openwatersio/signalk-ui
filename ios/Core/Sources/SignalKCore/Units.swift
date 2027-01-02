import Foundation

/// How the server says a value should be shown, from its unit preferences. The value itself is always in SI units.
public struct DisplayUnits: Sendable, Equatable {
    public var formula: String?
    public var symbol: String?
    /// Such as "0.0" for one decimal place.
    public var displayFormat: String?
    var targetUnit: String?
    /// Whether someone chose this number of decimals. The server's own presets
    /// show every angle with one, so that counts only when it is stored for the value, or the server can't say.
    var isFormatChosen: Bool

    public init(formula: String? = nil, symbol: String? = nil, displayFormat: String? = nil) {
        self.formula = formula
        self.symbol = symbol
        self.displayFormat = displayFormat
        isFormatChosen = displayFormat != nil
    }

    init(_ json: JSON) {
        self.init(formula: json["formula"]?.string, symbol: json["symbol"]?.string, displayFormat: json["displayFormat"]?.string)
        targetUnit = json["targetUnit"]?.string
        if let stored = json["override"], stored != .null, ["0.0", ".0"].contains(displayFormat) {
            isFormatChosen = stored["displayFormat"] != nil
        }
    }
}

public enum Units {
    /// Converts an SI value for display, or gives nothing when the formula can't be used.
    public static func convert(_ value: Double, _ formula: String) -> Double? {
        guard let result = Formula(formula)?.run(value), result.isFinite else { return nil }
        return result
    }

    /// A number in the units the server's preferences ask for, or in SI units when they can't be used.
    public static func format(_ value: Double, _ display: DisplayUnits? = nil, units: String? = nil, decimals: Int? = nil) -> String {
        let (text, unit) = parts(value, display, units: units, decimals: decimals)
        return with(unit, text)
    }

    /// The same, with the unit apart from the number. A duration says its own.
    static func parts(_ value: Double, _ display: DisplayUnits?, units: String?, decimals: Int? = nil) -> (text: String, unit: String?) {
        if let formula = display?.formula {
            if let style = durationStyle(formula), let duration = duration(value, style) { return (duration, nil) }
            if let converted = convert(value, formula) {
                let count = decimals ?? Self.decimals(display?.displayFormat) ?? defaultDecimals(converted)
                return (fixed(converted, count), display?.symbol)
            }
        }
        return (decimals.map { fixed(value, $0) } ?? plain(significant(value, 6)), units)
    }

    /// Whether a unit belongs against the number, where a longer one stands apart.
    static func isSign(_ unit: String) -> Bool { ["°", "deg", "%"].contains(unit) }

    private static let longestDuration = 1e12

    /// Seconds as the server's duration formats show them, or nothing when there are too many to be a duration.
    public static func duration(_ seconds: Double, _ style: String) -> String? {
        guard abs(seconds) < longestDuration else { return nil }
        let sign = seconds < 0 ? "-" : ""
        let size = abs(seconds)
        var rest = Int(size.rounded(.down))
        var thousandths = Int((size.truncatingRemainder(dividingBy: 1) * 1000).rounded())
        if thousandths == 1000, style.hasSuffix("Millis") { (rest, thousandths) = (rest + 1, 0) }
        let millis = "." + padded(thousandths, 3)
        let (d, h, m, s) = (rest / 86400, rest % 86400 / 3600, rest % 3600 / 60, rest % 60)
        let text = switch style {
        case "DHMS": "\(d)d \(padded(h)):\(padded(m)):\(padded(s))"
        case "MS": "\(padded(rest / 60)):\(padded(s))"
        case "MSMillis": "\(padded(rest / 60)):\(padded(s))\(millis)"
        case "HMSMillis": "\(padded(rest / 3600)):\(padded(m)):\(padded(s))\(millis)"
        case "Verbose":
            [(d, "d"), (h, "h"), (m, "min")].filter { $0.0 > 0 }.map { "\($0.0) \($0.1) " }.joined() + "\(s) s"
        case "Compact": d > 0 ? "\(d)d \(h)h" : h > 0 ? "\(h)h \(m)m" : m > 0 ? "\(m)m \(s)s" : "\(s)s"
        default: "\(padded(rest / 3600)):\(padded(m)):\(padded(s))"
        }
        return sign + text
    }

    private static func padded(_ number: Int, _ length: Int = 2) -> String {
        let text = String(number)
        return String(repeating: "0", count: max(0, length - text.count)) + text
    }

    /// The style in a formula such as "formatDurationHMS(value)".
    private static func durationStyle(_ formula: String) -> String? {
        formula.wholeMatch(of: /formatDuration(\w+)\(\s*value\s*\)/).map { String($0.1) }
    }

    /// An imported preset can hold anything as its format.
    private static let mostDecimals = 100

    private static func decimals(_ format: String?) -> Int? {
        guard let format, !format.isEmpty else { return nil }
        return min(format.firstMatch(of: /\.(0+)/)?.1.count ?? 0, mostDecimals)
    }

    private static func defaultDecimals(_ value: Double) -> Int { abs(value) >= 100 ? 0 : abs(value) >= 10 ? 1 : 2 }

    static func with(_ unit: String?, _ text: String) -> String {
        switch unit {
        case nil, "": text
        case "°", "deg": text + "°"
        case "%": text + "%"
        case let unit?: "\(text) \(unit)"
        }
    }
}

/// A formula the way the server allows them: numbers, `value`, + - * / ^, brackets, and exp, log and log10. Anything else
/// is refused rather than run, because preferences can hold formulas anyone with access wrote.
struct Formula {
    private indirect enum Node {
        case number(Double)
        case value
        case negative(Node)
        case binary(Character, Node, Node)
        case call(@Sendable (Double) -> Double, Node)
    }
    private struct Refused: Error {}

    private static let functions: [String: @Sendable (Double) -> Double] = [
        "exp": { Foundation.exp($0) }, "log": { Foundation.log($0) }, "log10": { Foundation.log10($0) }
    ]
    private static let maxLength = 256

    private let root: Node

    init?(_ text: String) {
        guard text.utf16.count <= Self.maxLength else { return nil }
        var reader = Reader(tokens: Self.tokens(in: text))
        guard let node = try? reader.sum(), reader.isDone else { return nil }
        root = node
    }

    func run(_ value: Double) -> Double { Self.run(root, value) }

    private static func run(_ node: Node, _ value: Double) -> Double {
        switch node {
        case .number(let number): return number
        case .value: return value
        case .negative(let inner): return -run(inner, value)
        case .call(let function, let inner): return function(run(inner, value))
        case .binary(let sign, let left, let right):
            let (a, b) = (run(left, value), run(right, value))
            return switch sign {
            case "+": a + b
            case "-": a - b
            case "*": a * b
            case "/": a / b
            default: pow(a, b)
            }
        }
    }

    private static func tokens(in text: String) -> [String] {
        let pattern = /[0-9]+\.?[0-9]*(?:[eE][+\-]?[0-9]+)?|\.[0-9]+(?:[eE][+\-]?[0-9]+)?|[A-Za-z_][A-Za-z0-9_]*|\S/
        return text.matches(of: pattern).map { String($0.output) }
    }

    /// Lowest to highest: + -, then * /, then a sign, then ^ from right to left, then single things.
    private struct Reader {
        let tokens: [String]
        var at = 0

        var isDone: Bool { at == tokens.count }
        private var peek: String? { at < tokens.count ? tokens[at] : nil }

        private mutating func take(_ options: String...) -> Character? {
            guard let peek, options.contains(peek) else { return nil }
            at += 1
            return peek.first
        }

        mutating func sum() throws -> Node {
            var left = try product()
            while let sign = take("+", "-") { left = .binary(sign, left, try product()) }
            return left
        }

        private mutating func product() throws -> Node {
            var left = try signed()
            while let sign = take("*", "/") { left = .binary(sign, left, try signed()) }
            return left
        }

        private mutating func signed() throws -> Node {
            if take("-") != nil { return .negative(try signed()) }
            _ = take("+")
            return try power()
        }

        private mutating func power() throws -> Node {
            let base = try single()
            return take("^") == nil ? base : .binary("^", base, try signed())
        }

        private mutating func bracketed() throws -> Node {
            guard take("(") != nil else { throw Refused() }
            let inner = try sum()
            guard take(")") != nil else { throw Refused() }
            return inner
        }

        private mutating func single() throws -> Node {
            guard let token = peek else { throw Refused() }
            if token == "(" { return try bracketed() }
            at += 1
            if token == "value" { return .value }
            if let function = Formula.functions[token] { return .call(function, try bracketed()) }
            guard token.first!.isNumber || token.first == ".", let number = Double(token) else { throw Refused() }
            return .number(number)
        }
    }
}
