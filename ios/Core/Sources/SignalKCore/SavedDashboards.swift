import Foundation

/// The list of dashboards as the server keeps it, and the changes someone can make to it. Settings this version doesn't know
/// stay as they were saved, so a dashboard arranged by a newer version of the web UI survives being renamed here. What can't be
/// read as a dashboard or as a thing on one goes, as it does when the web UI saves. The cases in test/contract/saved hold this
/// to that.
public struct SavedDashboards: Sendable, Equatable {
    /// There is always one, though what was saved can have none.
    public private(set) var pages: [JSON]

    /// What the first dashboard is, until someone names it or gives it another icon.
    static let first = "home"
    private static let firstName = "Home"

    public init(_ pages: JSON) {
        let read = Arrangement.dashboards(pages).map { page, items -> JSON in
            var page = page.object!
            page["items"] = .array(items)
            return .object(page)
        }
        self.pages = read.isEmpty ? [.object(["items": .array([])])] : read
    }

    /// What tells each dashboard apart, in order. One saved without an id, or with one another already has, is called by
    /// where it is, as the web's addresses call it.
    public var ids: [String] {
        // Every id that was saved is spoken for first, so one called by its place never takes another's own.
        var seen: Set<String> = []
        let own = pages.map { page in Self.text(page["id"]).flatMap { seen.insert($0).inserted ? $0 : nil } }
        return own.enumerated().map { index, id in
            if let id { return id }
            let place = "page-\(index + 1)"
            var made = index == 0 && !seen.contains(Self.first) ? Self.first : place
            var more = 2
            while seen.contains(made) {
                made = "\(place)-\(more)"
                more += 1
            }
            seen.insert(made)
            return made
        }
    }

    /// Writes its id on each dashboard, so one is still known when they are moved around. The web UI does this as editing
    /// starts, and it is no change by itself.
    public mutating func identify() {
        for (index, id) in ids.enumerated() {
            guard var page = pages[index].object else { continue }
            page["id"] = .string(id)
            pages[index] = .object(page)
        }
    }

    /// What one is called until someone names it.
    public static func defaultName(at index: Int) -> String { index == 0 ? firstName : "Dashboard \(index + 1)" }

    public func name(at index: Int) -> String { Self.text(pages[index]["name"]) ?? Self.defaultName(at: index) }

    /// Puts an empty dashboard after the others.
    public mutating func add(id: String = Self.newID()) {
        let taken = Set(pages.indices.map(name(at:)))
        // The next number none is called by, so adding one after another was removed doesn't repeat a name.
        var number = pages.count + 1
        while taken.contains("Dashboard \(number)") { number += 1 }
        pages.append(.object(["id": .string(id), "name": .string("Dashboard \(number)"), "spacing": "tight", "items": .array([])]))
    }

    public static func newID() -> String { String(format: "%08x", UInt32.random(in: 0...UInt32.max)) }

    /// The last one left can't be taken away.
    public mutating func remove(at index: Int) {
        guard pages.count > 1, pages.indices.contains(index) else { return }
        reorder(pages.indices.filter { $0 != index })
    }

    public mutating func move(from: Int, to: Int) {
        guard from != to, pages.indices.contains(from), pages.indices.contains(to) else { return }
        var order = Array(pages.indices)
        order.insert(order.remove(at: from), at: to)
        reorder(order)
    }

    /// An empty name goes back to the one it has by its place.
    public mutating func rename(at index: Int, to name: String) { set("name", at: index, to: name) }

    /// - Parameter icon: One of `Dashboard.icons`.
    public mutating func setIcon(at index: Int, to icon: String) { set("icon", at: index, to: icon) }

    private mutating func set(_ key: String, at index: Int, to value: String) {
        guard pages.indices.contains(index), var page = pages[index].object else { return }
        page[key] = Self.text(.string(value)).map(JSON.string)
        pages[index] = .object(page)
    }

    /// Writes the name and icon a dashboard had by its place on any that is in another one, so moving it doesn't change what
    /// it is called.
    private mutating func reorder(_ order: [Int]) {
        pages = order.enumerated().map { index, was in
            guard was != index, var page = pages[was].object else { return pages[was] }
            let id = page["id"]
            let hasHouse = id == nil || id == .null || id == "" || id == .string(Self.first)
            let hasIcon = Self.text(page["icon"]) != nil
            if Self.text(page["name"]) != nil, was > 0 || hasIcon || !hasHouse { return pages[was] }
            page["name"] = .string(name(at: was))
            if was == 0, !hasIcon, hasHouse { page["icon"] = .string(Self.first) }
            return .object(page)
        }
    }

    static func text(_ value: JSON?) -> String? {
        guard let text = value?.string?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty else { return nil }
        return text
    }
}
