import Foundation

/// Any JSON value. Objects keep the order they came in, which `JSONDecoder` and `JSONSerialization` lose and the wording
/// of a value with several parts relies on.
public enum JSON: Sendable, Equatable {
    case null
    case bool(Bool)
    case number(Double)
    case string(String)
    case array([JSON])
    case object(Object)

    public struct Object: Sendable, Equatable {
        public private(set) var keys: [String] = []
        private var values: [String: JSON] = [:]

        public init() {}

        public subscript(key: String) -> JSON? {
            get { values[key] }
            set {
                if let newValue {
                    if values.updateValue(newValue, forKey: key) == nil { keys.append(key) }
                } else if values.removeValue(forKey: key) != nil {
                    keys.removeAll { $0 == key }
                }
            }
        }

        public var entries: [(key: String, value: JSON)] { keys.map { ($0, values[$0]!) } }

        /// These fields, with the other's in place of any that have the same name.
        public func merging(_ other: Object) -> Object {
            var merged = self
            for (key, value) in other.entries { merged[key] = value }
            return merged
        }
    }

    public subscript(key: String) -> JSON? { object?[key] }

    public var object: Object? { if case .object(let value) = self { value } else { nil } }
    public var array: [JSON]? { if case .array(let value) = self { value } else { nil } }
    public var string: String? { if case .string(let value) = self { value } else { nil } }
    public var number: Double? { if case .number(let value) = self { value } else { nil } }
    public var bool: Bool? { if case .bool(let value) = self { value } else { nil } }

    /// As JavaScript writes it, with no spaces.
    public var text: String {
        switch self {
        case .null: "null"
        case .bool(let value): value ? "true" : "false"
        case .number(let value): value.isFinite ? plain(value) : "null"
        case .string(let value): quoted(value)
        case .array(let values): "[\(values.map(\.text).joined(separator: ","))]"
        case .object(let object): "{\(object.entries.map { "\(quoted($0.key)):\($0.value.text)" }.joined(separator: ","))}"
        }
    }
}

private func quoted(_ text: String) -> String {
    var result = "\""
    for scalar in text.unicodeScalars {
        switch scalar {
        case "\"": result += "\\\""
        case "\\": result += "\\\\"
        case "\n": result += "\\n"
        case "\r": result += "\\r"
        case "\t": result += "\\t"
        case "\u{8}": result += "\\b"
        case "\u{c}": result += "\\f"
        case _ where scalar.value < 0x20: result += String(format: "\\u%04x", scalar.value)
        default: result.unicodeScalars.append(scalar)
        }
    }
    return result + "\""
}

extension JSON {
    /// The same as `text`, spread over lines for someone to read.
    public var indented: String { indented(by: "") }

    private func indented(by margin: String) -> String {
        let inner = margin + "  "
        func lines(_ parts: [String], _ open: String, _ close: String) -> String {
            parts.isEmpty ? open + close : "\(open)\n" + parts.map { inner + $0 }.joined(separator: ",\n") + "\n\(margin)\(close)"
        }
        return switch self {
        case .array(let items): lines(items.map { $0.indented(by: inner) }, "[", "]")
        case .object(let object):
            lines(object.entries.map { "\(JSON.string($0.key).text): \($0.value.indented(by: inner))" }, "{", "}")
        default: text
        }
    }
}

extension JSON: ExpressibleByStringLiteral, ExpressibleByBooleanLiteral {
    public init(stringLiteral value: String) { self = .string(value) }
    public init(booleanLiteral value: Bool) { self = .bool(value) }
}

extension JSON.Object: ExpressibleByDictionaryLiteral {
    public init(dictionaryLiteral fields: (String, JSON)...) {
        for (key, value) in fields { self[key] = value }
    }
}

extension JSON {
    public struct ParseError: Error, Equatable {
        /// How many bytes in.
        public let offset: Int
    }

    public static func parse(_ text: String) throws(ParseError) -> JSON { try parse(Array(text.utf8)) }
    public static func parse(_ data: Data) throws(ParseError) -> JSON { try parse(Array(data)) }

    private static func parse(_ bytes: [UInt8]) throws(ParseError) -> JSON {
        var parser = Parser(bytes: bytes)
        return try parser.document()
    }
}

private struct Parser {
    /// Deep enough for anything a server sends, and shallow enough that hostile text can't use up the stack.
    static let maxDepth = 256

    let bytes: [UInt8]
    var at = 0

    init(bytes: [UInt8]) { self.bytes = bytes }

    mutating func document() throws(JSON.ParseError) -> JSON {
        let value = try value(depth: 0)
        skipSpace()
        guard at == bytes.count else { throw error }
        return value
    }

    private var error: JSON.ParseError { JSON.ParseError(offset: at) }
    private var peek: UInt8? { at < bytes.count ? bytes[at] : nil }

    private mutating func skipSpace() {
        while let byte = peek, byte == 0x20 || byte == 0x0A || byte == 0x0D || byte == 0x09 { at += 1 }
    }

    private mutating func take(_ character: Unicode.Scalar) -> Bool {
        guard peek == UInt8(ascii: character) else { return false }
        at += 1
        return true
    }

    private mutating func value(depth: Int) throws(JSON.ParseError) -> JSON {
        guard depth < Self.maxDepth else { throw error }
        skipSpace()
        switch peek {
        case UInt8(ascii: "{"): return try object(depth: depth)
        case UInt8(ascii: "["): return try array(depth: depth)
        case UInt8(ascii: "\""): return .string(try string())
        case UInt8(ascii: "t"): return try word("true", .bool(true))
        case UInt8(ascii: "f"): return try word("false", .bool(false))
        case UInt8(ascii: "n"): return try word("null", .null)
        default: return .number(try number())
        }
    }

    private mutating func word(_ word: StaticString, _ value: JSON) throws(JSON.ParseError) -> JSON {
        let end = at + word.utf8CodeUnitCount
        let expected = UnsafeBufferPointer(start: word.utf8Start, count: word.utf8CodeUnitCount)
        guard end <= bytes.count, bytes[at..<end].elementsEqual(expected) else { throw error }
        at = end
        return value
    }

    private mutating func object(depth: Int) throws(JSON.ParseError) -> JSON {
        at += 1
        var object = JSON.Object()
        skipSpace()
        if take("}") { return .object(object) }
        repeat {
            skipSpace()
            guard peek == UInt8(ascii: "\"") else { throw error }
            let key = try string()
            skipSpace()
            guard take(":") else { throw error }
            object[key] = try value(depth: depth + 1)
            skipSpace()
        } while take(",")
        guard take("}") else { throw error }
        return .object(object)
    }

    private mutating func array(depth: Int) throws(JSON.ParseError) -> JSON {
        at += 1
        var values: [JSON] = []
        skipSpace()
        if take("]") { return .array(values) }
        repeat {
            values.append(try value(depth: depth + 1))
            skipSpace()
        } while take(",")
        guard take("]") else { throw error }
        return .array(values)
    }

    private mutating func digits() throws(JSON.ParseError) {
        let start = at
        while let byte = peek, (0x30...0x39).contains(byte) { at += 1 }
        if at == start { throw error }
    }

    private mutating func number() throws(JSON.ParseError) -> Double {
        let start = at
        _ = take("-")
        if !take("0") { try digits() }
        if take(".") { try digits() }
        if take("e") || take("E") {
            if !take("+") { _ = take("-") }
            try digits()
        }
        guard let number = Double(String(decoding: bytes[start..<at], as: UTF8.self)) else { throw error }
        return number
    }

    private mutating func string() throws(JSON.ParseError) -> String {
        at += 1
        var text: [UInt8] = []
        while let byte = peek {
            at += 1
            switch byte {
            case UInt8(ascii: "\""): return String(decoding: text, as: UTF8.self)
            case UInt8(ascii: "\\"): text.append(contentsOf: try escape())
            case ..<0x20: throw error
            default: text.append(byte)
            }
        }
        throw error
    }

    private mutating func escape() throws(JSON.ParseError) -> [UInt8] {
        guard let byte = peek else { throw error }
        at += 1
        switch byte {
        case UInt8(ascii: "\""), UInt8(ascii: "\\"), UInt8(ascii: "/"): return [byte]
        case UInt8(ascii: "b"): return [0x08]
        case UInt8(ascii: "f"): return [0x0C]
        case UInt8(ascii: "n"): return [0x0A]
        case UInt8(ascii: "r"): return [0x0D]
        case UInt8(ascii: "t"): return [0x09]
        case UInt8(ascii: "u"):
            var code = try hex()
            // A character outside the first 65,536 comes as two halves.
            if (0xD800..<0xDC00).contains(code), at + 1 < bytes.count, bytes[at] == 0x5C, bytes[at + 1] == 0x75 {
                let start = at
                at += 2
                let low = try hex()
                if (0xDC00..<0xE000).contains(low) {
                    code = 0x10000 + (code - 0xD800) << 10 + (low - 0xDC00)
                } else {
                    at = start
                }
            }
            return Array(String(Unicode.Scalar(code) ?? "\u{FFFD}").utf8)
        default: throw error
        }
    }

    private mutating func hex() throws(JSON.ParseError) -> UInt32 {
        guard at + 4 <= bytes.count else { throw error }
        var code: UInt32 = 0
        for byte in bytes[at..<at + 4] {
            guard let digit = Character(Unicode.Scalar(byte)).hexDigitValue else { throw error }
            code = code * 16 + UInt32(digit)
        }
        at += 4
        return code
    }
}
