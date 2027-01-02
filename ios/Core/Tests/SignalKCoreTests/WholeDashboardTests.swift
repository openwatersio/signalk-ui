import Foundation
import Testing

@testable import SignalKCore

@Suite struct WholeDashboardTests {
    /// The sizes in the web's chart.test.ts, and each side of the ones its FramePage.tsx goes by.
    @Test func showsWhereTheWebShowsOne() {
        let sizes: [(Double, Double, DashboardGrid?)] = [
            (940, 820, .wide), (724, 1180, .upright), (648, 1133, .upright), (390, 786, nil), (748, 390, nil),
            (1280, 800, .wide), (768, 1024, .upright), (600, 960, .upright), (560, 480, .wide), (800, 800, .wide),
            (599, 960, nil), (559, 500, nil), (390, 844, nil), (844, 390, nil), (1024, 479, nil)
        ]
        for (width, height, grid) in sizes { #expect(DashboardGrid.fitting(width: width, height: height) == grid, "\(width) x \(height)") }
    }

    @Test func hasItsPanesAndItsSpace() throws {
        let home = try JSON.parse(Data("""
        {"pages":[{"spacing":"none","items":[
            {"type":"frame","id":"x1","app":"b","places":{"8x6":[0,0,6,6]}},{"type":"frame","id":"x2","app":"signalk-gone","places":{"8x6":[6,0,2,2]}},
            {"type":"app","id":"b","places":{"8x6":[7,5,1,1]}},{"type":"app","id":"gone","places":{"8x6":[6,5,1,1]}},
            {"type":"widget","id":"w","widget":"number","size":"1x1","places":{"8x6":[6,2,2,2]}}]},{"items":[]},{"spacing":"odd","items":[]}]}
        """.utf8))
        let apps = WebApp.all(.array([object(["name": .string("b")])]))
        let dashboards = Home(installed: apps, own: home, boat: nil).dashboards(nil)
        #expect(dashboards.map(\.spacing) == [.none, .loose, .loose])
        let placed = dashboards[0].placed(on: .wide)
        #expect(placed.map(\.id) == ["x1", "x2", "w", "b"])
        #expect(placed[0].content == .pane(apps[0], name: apps[0].name))
        #expect(placed[1].content == .pane(nil, name: "Gone"))
        #expect(placed[2].place == DashboardPlace(6, 2, 2, 2))
        // The largest it comes in.
        if case .item(let item) = placed[2].content { #expect(item.size == .wide) }
        #expect(dashboards[0].listed(columns: 4).map(\.id) == ["b", "w"])
    }

    /// As the web reads it, an id counts once.
    @Test func hasAWidgetSavedTwiceOnce() throws {
        func widget(_ at: String) -> String { #"{"type":"widget","id":"w","widget":"number","places":{"8x6":\#(at)}}"# }
        let pages = "{\"pages\":[{\"items\":[\(widget("[0,0,2,2]")),\(widget("[4,0,2,2]"))]},{\"items\":[\(widget("[0,0,1,1]"))]}]}"
        let placed = Home(installed: [], own: try JSON.parse(Data(pages.utf8)), boat: nil).dashboards(nil).map { $0.placed(on: .wide) }
        #expect(placed.map { $0.map(\.place) } == [[DashboardPlace(0, 0, 2, 2)], []])
    }
}
