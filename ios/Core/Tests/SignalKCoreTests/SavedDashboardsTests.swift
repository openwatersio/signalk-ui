import Foundation
import Testing

@testable import SignalKCore

/// Runs the cases in test/contract/saved where they are, beside the web's own tests of them. The web UI saves dashboards
/// that this app shows, so a change to what it saves has to pass here too.
@Suite struct SavedDashboardsTests {
    static let folder = URL(filePath: #filePath).appending(path: "../../../../../test/contract/saved").standardized
    static let lists = ["dashboards", "saves", "edits", "places", "bar"]
    static let file = try! JSON.parse(Data(contentsOf: folder.appending(path: "dashboards.json")))

    static func cases(_ lists: String...) -> [Case] {
        lists.flatMap { list in file[list]!.array!.map { Case(json: $0, testDescription: $0["name"]!.string!) } }
    }

    static func apps(_ c: Case) -> [WebApp] { WebApp.all(.array(c.paths("installed").map { object(["name": .string($0)]) })) }

    @Test(arguments: cases("places"), DashboardGrid.allCases) func isWhereTheWebHasIt(_ c: Case, grid: DashboardGrid) {
        let places = Arrangement.of(pages: c["pages"], on: Int(c.number("on")), installed: Self.apps(c), grid: grid)
        let expected = c.expected[grid.rawValue]!.object!
        #expect(Set(places.keys) == Set(expected.keys))
        for (id, place) in places {
            #expect(expected[id] == .array([place.column, place.row, place.width, place.height].map { .number(Double($0)) }), "\(id)")
        }
    }

    /// With every field in the same order, which says nothing in what is saved.
    private static func sorted(_ json: JSON) -> JSON {
        switch json {
        case .array(let all): return .array(all.map(sorted))
        case .object(let object):
            var next = JSON.Object()
            for key in object.keys.sorted() { next[key] = sorted(object[key]!) }
            return .object(next)
        default: return json
        }
    }

    @Test(arguments: cases("edits")) func savesWhatTheWebSaves(_ c: Case) {
        var saved = SavedDashboards(c["pages"]!)
        saved.identify()
        for step in c["do"]!.array! {
            if step["add"] != nil { saved.add(id: "new") }
            if let move = step["move"]?.array { saved.move(from: Int(move[0].number!), to: Int(move[1].number!)) }
            if let at = step["remove"]?.number { saved.remove(at: Int(at)) }
            if let at = step["change"]?.number {
                if let name = step["name"]?.string { saved.rename(at: Int(at), to: name) }
                if let icon = step["icon"]?.string { saved.setIcon(at: Int(at), to: icon) }
            }
        }
        #expect(Self.sorted(.array(saved.pages)) == Self.sorted(c["saved"]!))
    }

    /// A new file or list fails here until something runs it.
    @Test func everyFileAndListIsRun() throws {
        let files = try FileManager.default.contentsOfDirectory(atPath: Self.folder.path).filter { !$0.hasPrefix(".") }
        #expect(files.sorted() == ["dashboards.json", "unit-presets.json"])
        #expect(Set(Self.file.object!.keys) == Set(["about"] + Self.lists))
        for list in Self.lists { #expect(Self.file[list]?.array?.isEmpty == false, "\(list)") }
    }

    @Test(arguments: cases("bar")) func hasWhatFitsInTheBar(_ c: Case) {
        let before = c.paths("dashboards") + c.paths("after")
        let shown = MainMenu.countInBar(before.count)
        let isFull = shown < before.count
        let bar = before.prefix(shown) + ["Notifications", isFull ? "More" : "Settings"]
        #expect(JSON.array(bar.map(JSON.string)) == c.expected["bar"])
        #expect(JSON.array((isFull ? before.dropFirst(shown) + ["Settings"] : []).map(JSON.string)) == c.expected["more"])
    }

    @Test(arguments: cases("dashboards", "saves")) func showsTheDashboards(_ c: Case) {
        // What the web saved, where the case is about saving.
        let own = c["saved"].map { object(["pages": $0]) } ?? c["own"]
        let shown = Home(installed: Self.apps(c), own: own, boat: c["boat"]).dashboards(nil).map { dashboard -> JSON in
            let things = dashboard.items.map { item -> JSON in
                switch item {
                case .app(let app): object(["app": .string(app.id)])
                case .widget(let widget):
                    object(["widget": .string(widget.id), "size": .string("\(widget.size.columns)x\(widget.size.rows)")])
                }
            }
            return object(["id": .string(dashboard.id), "name": .string(dashboard.name), "icon": dashboard.icon.map(JSON.string) ?? .null, "things": .array(things)])
        }
        #expect(JSON.array(shown) == c["dashboards"] ?? c.expected)
    }
}
