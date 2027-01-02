import Foundation

/// A schema's pattern means what JavaScript makes of it, with the `u` flag. The system's regular expressions take `$`
/// before a line break at the end too, and have other ideas of white space, digits, letters and lines.
enum JavaScriptPattern {
    static func matches(_ pattern: String, _ text: String) -> Bool {
        guard let expression = try? NSRegularExpression(pattern: translated(pattern)) else { return false }
        return expression.firstMatch(in: text, range: NSRange(location: 0, length: text.utf16.count)) != nil
    }

    private static let classes: [Unicode.Scalar: String] = [
        "s": #"\t\n\u000B\f\r\u0020\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF"#, "d": "0-9", "w": "A-Za-z0-9_"
    ]

    /// The pattern in the system's terms.
    static func translated(_ pattern: String) -> String {
        var result = String.UnicodeScalarView(), isInSet = false
        var rest = pattern.unicodeScalars.makeIterator()
        func add(_ text: String) { result.append(contentsOf: text.unicodeScalars) }
        while let character = rest.next() {
            switch character {
            case "\\":
                guard let next = rest.next() else { return pattern }
                if let members = classes[next] {
                    add(isInSet ? members : "[\(members)]")
                } else if let members = classes[Unicode.Scalar(next.value + 0x20) ?? next] {
                    add("[^\(members)]")
                } else {
                    add("\\\(next)")
                }
            // These two have a meaning inside a set that JavaScript doesn't give them.
            case "[" where isInSet: add(#"\["#)
            case "&" where isInSet: add(#"\&"#)
            case "[": (isInSet, _) = (true, add("["))
            case "]": (isInSet, _) = (false, add("]"))
            case "$" where !isInSet: add(#"\z"#)
            case "." where !isInSet: add(#"[^\n\r\u2028\u2029]"#)
            default: result.append(character)
            }
        }
        return String(result)
    }
}
