import Foundation

/// Something installed on the server that has a page of its own to open.
public struct WebApp: Sendable, Equatable, Identifiable, Hashable {
    /// Its package name.
    public let id: String
    public let name: String
    /// Where its icon is on the server, if it has one.
    public let icon: String?
    /// Where its page is on the server.
    public let open: String

    /// The web UI and the stock admin UI are apps to the server, but opening either from here leads nowhere new.
    private static let hidden: Set = ["signalk-ui", "@signalk/server-admin-ui"]

    /// Every app in the server's list, by name.
    public static func all(_ webapps: JSON) -> [WebApp] {
        // Names that differ only by capitals or accents keep the server's order, which Swift's own sort doesn't promise.
        (webapps.array ?? []).compactMap(WebApp.init).filter { !hidden.contains($0.id) }.enumerated()
            .sorted { a, b in
                let (x, y) = (plain(a.element.name), plain(b.element.name))
                return x == y ? a.offset < b.offset : x < y
            }
            .map(\.element)
    }

    private init?(_ webapp: JSON) {
        guard let id = webapp["name"]?.string else { return nil }
        self.id = id
        let given = webapp["signalk"]?["displayName"]?.string.flatMap { $0.isEmpty ? nil : $0 }
        name = appNames[id] ?? given.map(withoutPrefix) ?? nameFromPackage(id)
        icon = webapp["signalk"]?["appIcon"]?.string.flatMap { path in
            if path.isEmpty { return nil }
            let inside = path.replacing(/^\.?\//, with: "")
            return "/\(id)/\(inside)"
        }
        // One made to live inside the stock UI has no page of its own, so it opens there.
        let hasPage = webapp["keywords"]?.array?.contains(.string("signalk-webapp")) == true
        open = hasPage ? "/\(id)/" : "/admin/#/e/" + id.replacing(/[-@\/]/, with: "_")
    }

    /// The apps Home shows: this person's arrangement, else the boat's, else every one.
    ///
    /// Several pages can be saved, and the first one is Home. An app that was uninstalled keeps its place in what is
    /// saved, for when it comes back.
    public static func shown(_ apps: [WebApp], own: JSON?, boat: JSON?) -> [WebApp] {
        guard let pages = arranged(own) ?? arranged(boat) else { return apps }
        let byID = Dictionary(apps.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        return (pages.first ?? []).compactMap { byID[$0] }
    }

    /// The apps on each page someone saved. Anything can be in the server's storage, so what has the wrong shape is
    /// passed over, and an app that is there twice counts once.
    private static func arranged(_ saved: JSON?) -> [[String]]? {
        guard let pages = saved?["pages"]?.array else { return nil }
        var seen: Set<String> = []
        return pages.compactMap { $0["items"]?.array }.map { items in
            items.compactMap { item in
                guard let id = item["id"]?.string, let kind = item["type"], seen.insert(id).inserted else { return nil }
                return kind == .string("app") ? id : nil
            }
        }
    }
}

/// "Signal K Tides" becomes "Tides". "SignalK to SeaTalk" stays, since "to SeaTalk" isn't a name.
private func withoutPrefix(_ name: String) -> String {
    let tidy = name.split(whereSeparator: \.isWhitespace).joined(separator: " ")
    return tidy.replacing(/^(?i:signal ?k[- ]+)(?=[A-Z0-9])/, with: "")
}

private func nameFromPackage(_ id: String) -> String {
    let words = id.replacing(/^@[^\/]+\//, with: "").replacing(/^signalk-/, with: "")
        .replacing(/-(plugin|signalk)$/, with: "").replacing(/[-_]+/, with: " ")
    return words.prefix(1).uppercased() + words.dropFirst()
}
