import Foundation

/// A schema's pattern means what JavaScript makes of it, with the `u` flag. The system's regular expressions take `$`
/// before a line break at the end too, and have other ideas of white space, digits, letters and lines.
enum JavaScriptPattern {
    static func matches(_ pattern: String, _ text: String) -> Bool {
        guard let expression = try? NSRegularExpression(pattern: translated(pattern)) else { return false }
        return expression.firstMatch(in: text, range: NSRange(location: 0, length: text.utf16.count)) != nil
    }

    /// Text for a pattern that matches only that.
    static func escaped(_ text: String) -> String {
        var result = ""
        for character in text.unicodeScalars {
            if #"\^$.*+?()[]{}|/"#.unicodeScalars.contains(character) { result += "\\" }
            result.unicodeScalars.append(character)
        }
        return result
    }

    private static let classes: [Unicode.Scalar: String] = [
        "s": #"\t\n\u000B\f\r\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF"#, "d": "0-9", "w": "A-Za-z0-9_"
    ]

    /// Where a word begins or ends, and everywhere else, with JavaScript's letters.
    private static let edge = "(?:(?<=[A-Za-z0-9_])(?![A-Za-z0-9_])|(?<![A-Za-z0-9_])(?=[A-Za-z0-9_]))"
    private static let noEdge = "(?:(?<=[A-Za-z0-9_])(?=[A-Za-z0-9_])|(?<![A-Za-z0-9_])(?![A-Za-z0-9_]))"

    /// The pattern in the system's terms.
    static func translated(_ pattern: String) -> String {
        var result = "", isInSet = false
        var rest = Array(pattern.unicodeScalars)[...]
        while let character = rest.popFirst() {
            switch character {
            case "\\":
                guard let next = rest.popFirst() else { return pattern }
                result += escape(next, isInSet: isInSet, hasBraces: rest.first == "{")
            case "]" where isInSet:
                isInSet = false
                result += "]"
            // These two have a meaning inside a set that JavaScript doesn't give them.
            case "[" where isInSet, "&" where isInSet: result += "\\\(character)"
            case _ where isInSet: result.unicodeScalars.append(character)
            // A set with nothing in it takes nothing, or anything.
            case "[" where rest.first == "]":
                rest.removeFirst()
                result += "(?!)"
            case "[" where rest.starts(with: ["^", "]"]):
                rest.removeFirst(2)
                result += #"[\x{0}-\x{10FFFF}]"#
            case "[":
                isInSet = true
                result += "["
            case "$": result += #"\z"#
            case ".": result += #"[^\n\r\u2028\u2029]"#
            default: result.unicodeScalars.append(character)
            }
        }
        return result
    }

    private static func escape(_ name: Unicode.Scalar, isInSet: Bool, hasBraces: Bool) -> String {
        if let members = classes[name] { return isInSet ? members : "[\(members)]" }
        switch name {
        case "S", "D", "W": return "[^\(classes[Unicode.Scalar(name.value + 0x20)!]!)]"
        case "b": return isInSet ? #"\x08"# : edge
        case "B": return noEdge
        case "0": return #"\x00"#
        // A character by its number in braces.
        case "u" where hasBraces: return #"\x"#
        default: return "\\\(name)"
        }
    }
}
