import Foundation
import Testing

@testable import SignalKCore

/// Runs the unit preset cases in test/contract/saved where they are, beside the web's own tests of them.
@Suite struct SavedUnitPresetsTests {
    static let lists = ["ids", "names", "shown", "saves", "deletes", "files", "imports"]
    static let file = try! JSON.parse(Data(contentsOf: SavedDashboardsTests.folder.appending(path: "unit-presets.json")))

    static func cases(_ list: String) -> [Case] { file[list]!.array!.map { Case(json: $0, testDescription: $0["name"]!.string!) } }

    /// A new list fails here until something runs it.
    @Test func everyListIsRun() {
        #expect(Set(Self.file.object!.keys) == Set(["about"] + Self.lists))
        for list in Self.lists { #expect(Self.file[list]?.array?.isEmpty == false, "\(list)") }
    }

    @Test(arguments: cases("ids")) func savesUnderAnIDTheServerAccepts(_ c: Case) {
        #expect(UnitPresets.id(for: c.string("displayName"), taken: c.paths("taken")) == c.expected.string)
    }

    @Test(arguments: cases("names")) func knowsANameAnotherPresetHas(_ c: Case) {
        let id = c.string("id")
        #expect(UnitPresets.isTaken(c.string("typed"), by: id.isEmpty ? nil : id, in: c["list"]) == c.expected.bool)
    }

    @Test(arguments: cases("shown")) func showsTheKindsWithAChoice(_ c: Case) {
        let shown = UnitPresets.kinds(c["preset"]?["categories"], definitions: c["definitions"]).map { kind in
            object([
                "category": .string(kind.category), "title": .string(kind.title),
                "units": .array(kind.units.map { .array([.string($0.id), .string($0.label)]) }), "hasDecimals": .bool(kind.hasDecimals),
            ])
        }
        #expect(JSON.array(shown) == c.expected)
    }

    @Test(arguments: cases("saves")) func sendsWhatTheWebSends(_ c: Case) {
        let preset = c["preset"]!.object!
        var categories = preset["categories"]!.object!
        for (category, change) in c["change"]!.object!.entries {
            for (key, value) in change.object!.entries { categories = UnitPresets.with(categories, category, key, value.string) }
        }
        let typed = c.string("typed").trimmingCharacters(in: .whitespaces)
        let sent: JSON.Object
        let id: String
        if let from = c["from"]?.string {
            id = UnitPresets.id(for: typed, taken: UnitPresets.ids(in: c["list"]))
            sent = UnitPresets.copied(preset, from: from, name: typed, categories: categories)
        } else {
            id = c.string("id")
            sent = UnitPresets.changed(preset, name: typed, categories: categories)
        }
        #expect(id == c.expected["id"]?.string)
        #expect(Self.same(.object(sent), c.expected["preset"]!), "\(JSON.object(sent).text)")
    }

    @Test(arguments: cases("files")) func knowsAFileThatIsAPreset(_ c: Case) {
        #expect((UnitPresets.fromFile(c.string("text")) != nil) == c.expected.bool)
    }

    @Test(arguments: cases("imports")) func putsAFileWhereTheWebDoes(_ c: Case) {
        let target = UnitPresets.importTarget(fileName: c.string("file"), preset: c["preset"]!.object!, list: c["list"])
        #expect(target.id == c.expected["id"]?.string)
        #expect(target.replaces == c.expected["replaces"]?.bool)
        #expect(Self.same(.object(target.preset), c.expected["preset"]!), "\(JSON.object(target.preset).text)")
    }

    @Test func writesAFileThatReadsBackTheSame() {
        let preset = UnitPresets.fromFile(#"{"name":"Feet","list":[1,[],{}],"categories":{"depth":{"baseUnit":"m","targetUnit":"foot"}}}"#)!
        let text = UnitPresets.fileText(preset)
        #expect(text.hasPrefix("{\n  \"name\": \"Feet\",\n  \"list\": [\n    1,\n    [],\n    {}\n  ],\n  \"categories\": {\n    \"depth\": {"))
        #expect(UnitPresets.fromFile(text) == preset)
    }

    @Test func readsAFilesTextAsABrowserDoes() {
        func read(_ text: String) -> String { UnitPresets.text(ofFile: Data(text.utf8), most: 100) }
        #expect(read("\u{FEFF}{}") == "{}")
        #expect(read(String(repeating: "é", count: 50)) == String(repeating: "é", count: 50))
        #expect(read(String(repeating: "é", count: 50) + "!") == "")
        #expect(read("") == "")
    }

    @Test(arguments: cases("deletes")) func saysWhatDeletingDoes(_ c: Case) {
        #expect(UnitPresets.whatDeletingDoes(c.string("id"), boat: c["boat"]?.string, list: c["list"]) == c.expected.string)
    }

    /// Whether two values hold the same, whatever order their fields are in.
    static func same(_ a: JSON, _ b: JSON) -> Bool {
        switch (a, b) {
        case (.object(let a), .object(let b)): Set(a.keys) == Set(b.keys) && a.keys.allSatisfy { same(a[$0]!, b[$0]!) }
        case (.array(let a), .array(let b)): a.count == b.count && zip(a, b).allSatisfy(same)
        default: a == b
        }
    }

    @Test func aSettingTakenAwayAndChosenAgainIsNoChange() {
        let before: JSON.Object = ["speed": .object(["baseUnit": "m/s", "displayFormat": "0.0", "targetUnit": "kn"])]
        let again = UnitPresets.with(UnitPresets.with(before, "speed", "displayFormat", nil), "speed", "displayFormat", "0.0")
        #expect(again != before)
        #expect(JSON.object(again).isSame(as: .object(before)))
        #expect(!JSON.object(UnitPresets.with(before, "speed", "displayFormat", nil)).isSame(as: .object(before)))
        #expect(!JSON.object(UnitPresets.with(before, "speed", "targetUnit", "km/h")).isSame(as: .object(before)))
    }
}
