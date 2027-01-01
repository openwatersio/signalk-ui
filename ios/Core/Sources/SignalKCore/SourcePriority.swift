import Foundation

/// Sources that report the same values, as Signal K sees them now, merged with the groups someone saved.
public struct SourceGroup: Sendable, Equatable, Identifiable {
    public let id: String
    /// The saved group it is, when someone has put it in order before.
    public let savedId: String?
    /// Which to prefer, first to last.
    public var sources: [String]
    public let paths: [String]
    /// Whether its order is set aside, so that Signal K takes whichever source reports.
    public var isInactive: Bool

    public init(id: String, savedId: String? = nil, sources: [String], paths: [String] = [], isInactive: Bool = false) {
        (self.id, self.savedId, self.sources, self.paths, self.isInactive) = (id, savedId, sources, paths, isInactive)
    }

    /// Every group in the server's list, or nothing for something that isn't one.
    public static func all(_ json: JSON) -> [SourceGroup]? {
        json.array?.compactMap { group in
            guard let id = group["id"]?.string, let sources = group["sources"]?.array else { return nil }
            return SourceGroup(
                id: id, savedId: group["matchedSavedId"]?.string, sources: sources.compactMap(\.string),
                paths: group["paths"]?.array?.compactMap(\.string) ?? [], isInactive: group["inactive"]?.bool == true)
        }
    }

    /// What it reports, by name: a few, and a count of the rest.
    public var title: String {
        let names = paths.map(pathName).reduce(into: [String]()) { if !$0.contains($1) { $0.append($1) } }
        switch names.count {
        case 0: return "No values yet"
        case 1, 2: return names.joined(separator: " and ")
        case 3: return "\(names[0]), \(names[1]), and \(names[2])"
        default: return "\(names[0]), \(names[1]) and \(names.count - 2) more"
        }
    }
}

/// Which source wins when several report the same thing, as the server keeps it: its groups, the orders single values have of
/// their own, and its defaults. Saving replaces all three, so what this app doesn't show goes back as it came.
public enum Priorities {
    /// How long Signal K waits for a source before it uses the next one, when the server has none saved.
    public static let defaultDelay = 15_000

    /// Milliseconds before the next source is used.
    public static func delay(of saved: JSON) -> Int { saved["defaults"]?["fallbackMs"]?.number.flatMap(whole) ?? defaultDelay }

    /// The longest delay, which is the largest whole number JSON carries exactly.
    private static let longest = 9_007_199_254_740_991.0

    private static func whole(_ delay: Double) -> Int? { delay.isFinite && abs(delay) <= longest ? Int(delay.rounded()) : nil }

    /// How many values have an order of their own, which only the standard admin UI changes.
    public static func overrides(of saved: JSON) -> Int { saved["overrides"]?.object?.keys.count ?? 0 }

    /// Seconds as someone typed them, in milliseconds, or nothing unless it is more than none. A phone's number pad has a comma
    /// for the decimal point where that is how numbers are written.
    public static func delay(typed: String) -> Int? {
        let typed = typed.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
        guard let seconds = Double(typed), seconds.isFinite else { return nil }
        guard let delay = whole(seconds * 1000), delay > 0 else { return nil }
        return delay
    }

    /// Seconds to show for a delay, without a fraction it doesn't have.
    public static func seconds(_ delay: Int) -> String {
        delay % 1000 == 0 ? String(delay / 1000) : String(Double(delay) / 1000)
    }

    /// The list with one of its items a place earlier or later, or as it was at either end.
    public static func move<T>(_ list: [T], from: Int, by: Int) -> [T] {
        let to = from + by
        guard list.indices.contains(from), list.indices.contains(to) else { return list }
        var next = list
        next.insert(next.remove(at: from), at: to)
        return next
    }

    /// What to save. A group someone changed here goes to the server as it is now. A saved group nobody touched goes back as
    /// it was saved, and not as Signal K sees it now, which can have sources that turned up since. One Signal K found by
    /// itself but nobody has ordered stays unsaved, so it keeps working the way it does now.
    ///
    /// - Parameters:
    ///   - changed: The ids of the groups someone changed.
    ///   - delay: Milliseconds before the next source is used, when someone changed that.
    public static func toServer(saved: JSON, groups: [SourceGroup], changed: Set<String>, delay: Int?) -> JSON {
        var edited: [String: JSON] = [:]
        var order: [String] = []
        for group in groups where changed.contains(group.id) {
            var one = JSON.Object()
            one["id"] = .string(group.savedId ?? group.id)
            one["sources"] = .array(group.sources.map(JSON.string))
            if group.isInactive { one["inactive"] = .bool(true) }
            edited[group.savedId ?? group.id] = .object(one)
            order.append(group.savedId ?? group.id)
        }
        let before = saved["groups"]?.array ?? []
        let kept = Set(before.compactMap { $0["id"]?.string })
        let groups = before.map { $0["id"]?.string.flatMap { edited[$0] } ?? $0 } + order.filter { !kept.contains($0) }.compactMap { edited[$0] }
        var defaults = saved["defaults"]?.object ?? JSON.Object()
        if let delay { defaults["fallbackMs"] = .number(Double(delay)) }
        var all = JSON.Object()
        all["groups"] = .array(groups)
        all["overrides"] = saved["overrides"] ?? .object(JSON.Object())
        all["defaults"] = .object(defaults)
        return .object(all)
    }
}
