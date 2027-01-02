import Foundation

/// Finds things by what someone types. Every word has to match, in any order, and one wrong letter is forgiven when
/// nothing matches exactly. The web searches the same way in src/lib/search.ts.
public struct TextSearch<Item: Sendable>: Sendable {
    /// What can be searched in one thing, from what counts most to what counts least.
    public struct Text: Sendable {
        let name: String
        let line: String
        let other: String
        let id: String

        public init(name: String, line: String = "", other: String = "", id: String = "") {
            self.name = name
            self.line = line
            self.other = other
            self.id = id
        }
    }

    private struct Indexed: Sendable {
        let name: [String]
        /// Joined so that "nodered" and "node red" find the same thing.
        let joined: String
        let line: [String]
        let other: [String]
        let id: String

        init(_ text: Text) {
            name = words(text.name)
            joined = name.joined()
            line = words(text.line)
            other = words(text.other)
            id = words(text.id).joined()
        }

        /// How well one word matches, best in the name. Zero means it doesn't.
        func match(_ word: String, typos: Bool) -> Double {
            if name.contains(word) { return 8 }
            if starts(name, word) { return 6 }
            if word.count > 2, joined.contains(word) { return 5 }
            if typos, isNear(name, word) { return 4 }
            if starts(line, word) { return 3 }
            if starts(other, word) || word.count > 3 && id.contains(word) { return 1.5 }
            if typos, isNear(other, word) { return 1 }
            return 0
        }
    }

    private let items: [Item]
    private let indexed: [Indexed]
    private let boosts: [Double]

    /// - Parameter boost: What to add to the score of one that matches, so that it comes before its equals.
    public init(_ items: [Item], text: (Item) -> Text, boost: (Item) -> Double = { _ in 0 }) {
        self.items = items
        indexed = items.map { Indexed(text($0)) }
        boosts = items.map(boost)
    }

    /// The best matches first, and equal ones in the order they were given. Without a word to look for, all of them.
    public func callAsFunction(_ query: String) -> [Item] {
        let wanted = words(query)
        if wanted.isEmpty { return items }
        func run(typos: Bool) -> [Item] {
            indexed.enumerated().compactMap { index, text -> (index: Int, score: Double)? in
                let scores = wanted.map { text.match($0, typos: typos) }
                if scores.contains(0) { return nil }
                return (index, scores.reduce(0, +) / Double(wanted.count) + boosts[index])
            }
            .sorted { $0.score == $1.score ? $0.index < $1.index : $0.score > $1.score }
            .map { items[$0.index] }
        }
        let exact = run(typos: false)
        return exact.isEmpty ? run(typos: true) : exact
    }
}

/// The words in some text, without capitals and accents.
private func words(_ text: String) -> [String] {
    plain(text).lowercased().split { !$0.isLetter && !$0.isNumber }.map(String.init)
}

private func starts(_ list: [String], _ word: String) -> Bool { list.contains { $0.hasPrefix(word) } }

private func isNear(_ list: [String], _ word: String) -> Bool {
    word.count > 3 && list.contains { oneTypo(word, $0) || oneTypo(word, String($0.prefix(word.count))) }
}

/// True when the words differ by one added, missing, wrong or swapped letter.
func oneTypo(_ a: String, _ b: String) -> Bool {
    let (a, b) = (Array(a), Array(b))
    if abs(a.count - b.count) > 1 { return false }
    var same = 0
    while same < a.count, same < b.count, a[same] == b[same] { same += 1 }
    let (x, y) = (a[same...], b[same...])
    return x.dropFirst() == y.dropFirst() || x.dropFirst() == y || x == y.dropFirst()
        || x.count > 1 && y.count > 1 && x.first == y.dropFirst().first && x.dropFirst().first == y.first && x.dropFirst(2) == y.dropFirst(2)
}
