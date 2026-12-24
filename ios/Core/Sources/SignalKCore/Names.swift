import Foundation

/// The parts of a path. An empty path has one empty part.
func parts(of path: String) -> [String] { path.split(separator: ".", omittingEmptySubsequences: false).map(String.init) }

/// The last part of a path, as words: navigation.speedOverGround is "Speed over ground".
public func pathName(_ path: String) -> String { capitalized(words(of: parts(of: path).last!)) }

private func capitalized(_ words: String) -> String { words.prefix(1).uppercased() + words.dropFirst() }

private func words(of part: String) -> String {
    var words = ""
    var previous: Character?
    for letter in part {
        if let previous, letter.isASCII, letter.isUppercase, previous.isASCII, previous.isLowercase || previous.isNumber {
            words += " "
        }
        words.append(letter)
        previous = letter
    }
    return words.lowercased()
}

/// Words a path puts after its noun and people say before it: speedApparent is "apparent speed".
private let qualifiers: Set = ["apparent", "true", "magnetic", "compass"]
/// Parts of a path that only hold other values, and say nothing a name needs.
private let holders: Set = ["calcValues"]
/// What a battery's capacity holds that is named well enough alone: "House state of charge".
private let ofCapacity: Set = ["stateOfCharge", "stateOfHealth", "timeRemaining"]

/// A value's name as someone would say it, made from its path: electrical.batteries.house.voltage is "House voltage". The
/// path's order is kept but for a qualifier, which goes first, so a path this has never seen still reads well.
func spokenName(_ path: String) -> String {
    let parts = parts(of: path)
    guard parts.count > 1, let last = parts.last else { return pathName(path) }
    // The group is a heading elsewhere. A battery with a name of its own is known by it, where a numbered one, or any
    // other kind of device, needs its kind said: "Batteries 0 voltage", "Chargers house voltage".
    let isNamedBattery = parts.count > 3 && parts[0] == "electrical" && parts[1] == "batteries"
        && !(parts[2].first.map { ("0"..."9").contains($0) } ?? false)
    let between = parts.dropLast().dropFirst(isNamedBattery ? 2 : 1).filter {
        !holders.contains($0) && !($0 == "capacity" && ofCapacity.contains(last))
    }
    func split(_ part: String) -> [String] { words(of: part).components(separatedBy: " ") }
    let leaf = split(last)
    let all = leaf.filter(qualifiers.contains) + between.flatMap(split) + leaf.filter { !qualifiers.contains($0) }
    // A leaf often starts with the word above it, as in depth.depthBelowKeel.
    let said = all.enumerated().filter { $0.offset == 0 || $0.element != all[$0.offset - 1] }.map(\.element)
    return capitalized(said.joined(separator: " "))
}

/// A value's name within its level. One with a qualifier reads as speech only with its noun, so environment.wind.speedApparent
/// is "Apparent wind speed" here too. Deeper down that would repeat the whole way there, and it is "True bearing".
func spokenLeafName(_ path: String) -> String {
    let parts = parts(of: path)
    guard words(of: parts.last!).components(separatedBy: " ").contains(where: qualifiers.contains) else { return pathName(path) }
    return spokenName(parts.count > 3 ? "\(parts[0]).\(parts.last!)" : path)
}

/// Without capitals and accents.
func plain(_ text: String) -> String {
    text.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "en"))
}

/// Orders names as people expect: capitals and accents only break a tie.
func inNameOrder(_ a: String, _ b: String) -> Bool {
    let (x, y) = (plain(a), plain(b))
    return x == y ? a > b : x < y
}

/// Orders text the same way on every device, as JavaScript and Kotlin compare it.
func inCodeOrder(_ a: String, _ b: String) -> Bool { a.utf16.lexicographicallyPrecedes(b.utf16) }

/// Orders by name, then by path when two have the same name.
func inNameOrder(_ a: (name: String, path: String), _ b: (name: String, path: String)) -> Bool {
    a.name == b.name ? inCodeOrder(a.path, b.path) : inNameOrder(a.name, b.name)
}
