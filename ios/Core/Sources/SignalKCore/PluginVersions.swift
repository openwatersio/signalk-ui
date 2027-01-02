import Foundation

/// The versions npm has of a package, as far as choosing one needs, as src/plugins/versions.ts lists them.
public struct PluginVersions: Sendable, Equatable {
    /// The last few releases, and any test versions newer than the newest of them. Newest first.
    public let recent: [String]
    /// Every version the author hasn't withdrawn. Newest first.
    public let all: [String]
    /// The one the author means people to use.
    public let newest: String?
    /// The names the author gave a version, such as `beta`.
    public let tags: [String: [String]]

    private static let recentReleases = 5

    /// - Parameter packument: What npm says about a package.
    public init(_ packument: JSON) {
        let offered = (packument["versions"]?.object?.entries ?? []).filter { _, version in
            // One the author has withdrawn says why.
            switch version["deprecated"] {
            case .string(let why): why.isEmpty
            case .bool(let isWithdrawn): !isWithdrawn
            default: true
            }
        }
        let all = offered.map(\.key).enumerated()
            .sorted { a, b in
                let order = Self.compare(b.element, a.element)
                return order != 0 ? order < 0 : a.offset < b.offset
            }
            .map(\.element)
        let releases = Array(all.filter { !Self.isTest($0) }.prefix(Self.recentReleases))
        let recent = all.firstIndex { !Self.isTest($0) }.map { Array(all[..<$0]) + releases } ?? all
        var tags: [String: [String]] = [:]
        var latest: String?
        for (tag, version) in packument["dist-tags"]?.object?.entries ?? [] {
            guard let version = version.string else { continue }
            // `latest` only says which is newest, which the order already shows.
            if tag == "latest" { latest = version } else { tags[version, default: []].append(tag) }
        }
        (self.recent, self.all, self.newest, self.tags) = (recent, all, latest ?? releases.first, tags)
    }

    /// What a version's row says under it: that it is the newest, and the names the author gave it.
    public func line(of version: String) -> String {
        ((version == newest ? ["Newest"] : []) + (tags[version] ?? [])).joined(separator: ", ")
    }

    private static func parts(_ version: String) -> (numbers: [Double], test: [String]) {
        let pieces = (version.split(separator: "+", omittingEmptySubsequences: false).first ?? "").split(separator: "-", omittingEmptySubsequences: false)
        let test = pieces.dropFirst().joined(separator: "-")
        return ((pieces.first ?? "").split(separator: ".", omittingEmptySubsequences: false).map { Double($0) ?? 0 }, test.isEmpty ? [] : test.split(separator: ".", omittingEmptySubsequences: false).map(String.init))
    }

    private static func isTest(_ version: String) -> Bool { !parts(version).test.isEmpty }

    /// Orders versions the way semver does. Negative when the first is the older.
    public static func compare(_ a: String, _ b: String) -> Int {
        let (x, y) = (parts(a), parts(b))
        for index in 0..<3 {
            let (one, other) = (index < x.numbers.count ? x.numbers[index] : 0, index < y.numbers.count ? y.numbers[index] : 0)
            if one != other { return one < other ? -1 : 1 }
        }
        // A release is newer than its own test versions.
        if x.test.isEmpty || y.test.isEmpty { return y.test.count - x.test.count }
        for index in 0..<max(x.test.count, y.test.count) {
            guard index < x.test.count else { return -1 }
            guard index < y.test.count else { return 1 }
            let (p, q) = (x.test[index], y.test[index])
            if p == q { continue }
            func number(_ text: String) -> Double? { !text.isEmpty && text.allSatisfy { $0.isASCII && $0.isNumber } ? Double(text) : nil }
            switch (number(p), number(q)) {
            case (let one?, let other?): if one != other { return one < other ? -1 : 1 }
            case (.some, nil): return -1
            case (nil, .some): return 1
            case (nil, nil): return p.utf16.lexicographicallyPrecedes(q.utf16) ? -1 : 1
            }
        }
        return 0
    }
}
