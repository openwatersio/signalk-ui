import Foundation
import Testing

@testable import SignalKCore

/// Runs the cases in test/contract/saved where they are, beside the web's own tests of them. The web UI saves dashboards
/// that this app shows, so a change to what it saves has to pass here too.
@Suite struct SavedDashboardsTests {
    static let cases: [Case] = {
        let file = URL(filePath: #filePath).appending(path: "../../../../../test/contract/saved/dashboards.json").standardized
        let all = try! JSON.parse(Data(contentsOf: file))["phone"]!.array!
        return all.map { Case(json: $0, testDescription: $0["name"]!.string!) }
    }()

    @Test(arguments: cases) func showsWhatAPhoneShows(_ c: Case) {
        let apps = WebApp.all(.array(c.paths("installed").map { object(["name": .string($0)]) }))
        let shown = Home(installed: apps, own: c["own"], boat: c["boat"]).items(nil).map { item -> JSON in
            switch item {
            case .app(let app): object(["app": .string(app.id)])
            case .widget(let widget): object(["widget": .string(widget.id), "size": .string("\(widget.size.columns)x\(widget.size.rows)")])
            }
        }
        #expect(JSON.array(shown) == c.expected)
    }
}
