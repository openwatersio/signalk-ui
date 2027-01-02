import Foundation

/// The names, short lines and categories we wrote for the plugins people are most likely to want. The web reads the same
/// table in src/plugins/starterSet.ts.
public struct StarterSet: Sendable, Equatable {
    public struct Entry: Sendable, Equatable {
        public let name: String
        public let line: String
        /// Which of the `categories` it is in.
        public let category: Int
    }

    /// The headings of the table, in order.
    public let categories: [String]
    /// By package name.
    public let entries: [String: Entry]

    public static let shared = StarterSet(starterSetSource)

    public init(_ markdown: String) {
        var categories: [String] = []
        var entries: [String: Entry] = [:]
        for row in markdown.split(separator: "\n", omittingEmptySubsequences: false) {
            if row.hasPrefix("## ") { categories.append(row.dropFirst(3).trimmingCharacters(in: .whitespaces)) }
            guard let cells = row.wholeMatch(of: /\| \[([^\]]+)\]\([^)]*\) \| (.+?) \| (.+?) \|/) else { continue }
            entries[String(cells.1)] = Entry(name: String(cells.2), line: String(cells.3), category: categories.count - 1)
        }
        self.categories = categories
        self.entries = entries
    }
}
