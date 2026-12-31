import Foundation
import Testing

@testable import SignalKCore

/// Runs the cases in test/contract/saved where they are, beside the web's own tests of them. The web UI saves dashboards
/// that this app shows, so a change to what it saves has to pass here too.
@Suite struct SavedDashboardsTests {
    static let folder = URL(filePath: #filePath).appending(path: "../../../../../test/contract/saved").standardized
    static let lists = ["phone", "saves"]
    static let file = try! JSON.parse(Data(contentsOf: folder.appending(path: "dashboards.json")))

    static let cases: [Case] = lists.flatMap { list in
        file[list]!.array!.map { Case(json: $0, testDescription: $0["name"]!.string!) }
    }

    /// A new file or list fails here until something runs it.
    @Test func everyFileAndListIsRun() throws {
        let files = try FileManager.default.contentsOfDirectory(atPath: Self.folder.path).filter { !$0.hasPrefix(".") }
        #expect(files == ["dashboards.json"])
        #expect(Set(Self.file.object!.keys) == Set(["about"] + Self.lists))
        for list in Self.lists { #expect(Self.file[list]?.array?.isEmpty == false, "\(list)") }
    }

    @Test(arguments: cases) func showsWhatAPhoneShows(_ c: Case) {
        let apps = WebApp.all(.array(c.paths("installed").map { object(["name": .string($0)]) }))
        // What the web saved, where the case is about saving.
        let own = c["saved"].map { object(["pages": $0]) } ?? c["own"]
        let shown = Home(installed: apps, own: own, boat: c["boat"]).items(nil).map { item -> JSON in
            switch item {
            case .app(let app): object(["app": .string(app.id)])
            case .widget(let widget):
                object(["widget": .string(widget.id), "size": .string("\(widget.size.columns)x\(widget.size.rows)")])
            }
        }
        #expect(JSON.array(shown) == c["phone"] ?? c.expected)
    }
}
