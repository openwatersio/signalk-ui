import Foundation

/// The parts of a path. An empty path has one empty part.
func parts(of path: String) -> [String] { path.split(separator: ".", omittingEmptySubsequences: false).map(String.init) }

/// The last part of a path, as words: navigation.speedOverGround is "Speed over ground".
public func pathName(_ path: String) -> String {
    var words = ""
    var previous: Character?
    for letter in parts(of: path).last! {
        if let previous, letter.isASCII, letter.isUppercase, previous.isASCII, previous.isLowercase || previous.isNumber {
            words += " "
        }
        words.append(letter)
        previous = letter
    }
    words = words.lowercased()
    return words.prefix(1).uppercased() + words.dropFirst()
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
