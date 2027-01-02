import Foundation

/// Formats the size of a number, rounding an exact half up. `String(format:)` rounds a half to the even digit.
private func rounded(_ size: Double, _ digits: Int, _ kind: Character) -> String {
    let exact = String(format: "%.\(digits + 30)\(kind)", size)
    let mantissa = exact.prefix { $0 != "e" }
    let tail = mantissa.suffix(30)
    let isHalf = tail.first == "5" && tail.dropFirst().allSatisfy { $0 == "0" }
    return String(format: "%.\(digits)\(kind)", isHalf ? size.nextUp : size)
}

/// A fixed number of decimals, as JavaScript's `toFixed` gives it.
public func fixed(_ value: Double, _ decimals: Int) -> String {
    (value < 0 ? "-" : "") + rounded(abs(value), decimals, "f")
}

/// Rounds to so many digits in all.
func significant(_ value: Double, _ digits: Int) -> Double {
    guard value.isFinite, let size = Double(rounded(abs(value), digits - 1, "e")) else { return value }
    return value < 0 ? -size : size
}

/// The shortest text that reads back as the same number, as JavaScript writes it: 3, 0.1, 1.5e-7.
func plain(_ value: Double) -> String {
    guard value.isFinite else { return value.isNaN ? "NaN" : value < 0 ? "-Infinity" : "Infinity" }
    if value == 0 { return "0" }
    let sign = value < 0 ? "-" : ""
    let parts = "\(abs(value))".split(separator: "e")
    let number = parts[0].split(separator: ".")
    let whole = String(number[0])
    let all = whole + (number.count > 1 ? number[1] : "")
    let leading = all.prefix { $0 == "0" }.count
    var digits = String(all.dropFirst(leading))
    while digits.last == "0" { digits.removeLast() }
    /// Where the decimal point goes, counted from the first digit.
    let point = whole.count - leading + (parts.count > 1 ? Int(parts[1])! : 0)
    if point > 21 || point <= -6 {
        let exponent = point - 1
        let rest = digits.dropFirst()
        return "\(sign)\(digits.prefix(1))\(rest.isEmpty ? "" : ".\(rest)")e\(exponent < 0 ? "-" : "+")\(abs(exponent))"
    }
    if point <= 0 { return "\(sign)0.\(String(repeating: "0", count: -point))\(digits)" }
    if digits.count <= point { return sign + digits + String(repeating: "0", count: point - digits.count) }
    return "\(sign)\(digits.prefix(point)).\(digits.dropFirst(point))"
}
