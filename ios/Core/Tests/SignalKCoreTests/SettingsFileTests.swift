import Foundation
import Testing

@testable import SignalKCore

/// The web's cases for the pages of settings that are files, run against the same files the app reads.
struct SettingsFileTests {
    /// The cases whose values the file itself maps. One with `convert` has code for that.
    static let cases = Case.all("settings/cases", "cases").filter { SettingsFile.all[$0.string("form")]?.convert == nil }

    @Test func hasEveryFile() {
        #expect(Set(SettingsFile.all.keys) == Set(Case.all("settings/cases", "cases").map { $0.string("form") }))
    }

    /// Where each setting's value is in the form, in order.
    private func settings(of schema: JSON, _ path: [String] = []) -> [String] {
        (schema["properties"]?.object?.entries ?? []).flatMap { name, child in
            child["properties"] == nil ? [(path + [name]).joined(separator: ".")] : settings(of: child, path + [name])
        }
    }

    @Test(arguments: cases) func showsTheSettingsForThisServer(_ c: Case) throws {
        let file = try #require(SettingsFile.all[c.string("form")])
        let loaded = try #require(c["loaded"])
        #expect(settings(of: file.schema(for: loaded)) == c.paths("shows"))
        #expect(same(file.values(from: loaded), c["values"]))
    }

    @Test(arguments: cases) func sendsEachSave(_ c: Case) throws {
        let file = try #require(SettingsFile.all[c.string("form")])
        let loaded = try #require(c["loaded"])
        for (index, save) in try #require(c["saves"]?.array).enumerated() {
            let form = try #require(save["form"])
            #expect(same(file.body(for: form, from: loaded), save["body"]), "body of save \(index)")
            #expect(JSON(file.restart(for: form, from: loaded)) ?? .null == save["restart"], "restart of save \(index)")
            guard let asks = save["asks"] else { continue }
            let losses = file.losses(for: form, from: loaded)
            #expect(losses.map(\.title) == save["losses"]?.array?.compactMap(\.string) ?? [], "losses of save \(index)")
            #expect(JSON(file.question(about: losses)?.title) ?? .null == asks, "question of save \(index)")
        }
    }

    @Test func keepsTheBoatsIdentityAsItIs() throws {
        let boat = try #require(SettingsFile.all["boat"])
        #expect(boat.fixed == [".mmsi"])
        #expect(SchemaForm(boat, for: .object([:])).groups(for: .object([:])).flatMap(\.fields).contains { boat.fixed.contains($0.id) })
        #expect(try #require(SettingsFile.all["timeouts"]).fixed.isEmpty)
    }

    @Test func leavesTheFormatsOwnWordsOutOfTheForm() throws {
        let file = try #require(SettingsFile.all["network"])
        #expect(!file.schema(for: .object(["options": .object([:])])).text.contains("\"x-"))
    }

    @Test func choosesFromANamedList() throws {
        let file = try #require(SettingsFile.all["antennas"])
        let schema = file.schema(for: .object([:]), choices: ["positionSources": ["a.1", "b.2"]])
        #expect(schema.text.contains(#""enum":["a.1","b.2"]"#))
    }

    @Test func leavesAloneWhatAnAppNeedsToReachTheBoat() throws {
        let file = try #require(SettingsFile.all["features"])
        let answer = file.forApp(try JSON.parse(#"{"options":{},"interfaces":{"rest":true,"ws":true,"mine":true}}"#))
        let values = file.values(from: answer)
        #expect(values == (try JSON.parse(#"{"sharing":{"rest":true},"tools":{"mine":true}}"#)))
        // Signal K keeps a setting that a save doesn't name.
        #expect(same(file.body(for: values, from: answer)["interfaces"], try JSON.parse(#"{"rest":true,"mine":true}"#)))
        let network = try #require(SettingsFile.all["network"])
        let other = try JSON.parse(#"{"interfaces":{"ws":true},"options":{}}"#)
        #expect(network.forApp(other) == other)
    }

    @Test func saysWhatSavingWouldLose() throws {
        let file = try #require(SettingsFile.all["features"])
        let loaded = try JSON.parse(#"{"options":{},"interfaces":{"rest":true,"ws":true,"tcp":true}}"#)
        let off = { (names: [String]) in names.reduce(file.values(from: loaded)) { $0.writing(false, at: ["sharing", $1]) } }
        let one = try #require(file.question(about: file.losses(for: off(["rest"]), from: loaded)))
        #expect(one.message == "The boat’s data can’t be read here, or by many apps.")
        let two = try #require(file.question(about: file.losses(for: off(["rest", "ws"]), from: loaded)))
        #expect(two.title == "Disable 2 features?" && two.message.components(separatedBy: "\n\n").count == 2)
        #expect(two.message.hasSuffix(": Live data and notifications stop, here and in most apps."))
        // One that nothing depends on isn't asked about.
        #expect(file.question(about: file.losses(for: off(["tcp"]), from: loaded)) == nil)
    }

    @Test func readsANameWithASlashInItAsOneStep() throws {
        let file = try #require(SettingsFile.all["features"])
        let loaded = try JSON.parse(#"{"options":{},"interfaces":{"a/b":true,"c~d":false}}"#)
        let form = file.values(from: loaded)
        #expect(form == (try JSON.parse(#"{"tools":{"a/b":true,"c~d":false}}"#)))
        #expect(file.body(for: form, from: loaded)["interfaces"] == loaded["interfaces"])
    }
}

/// Whether two values are the same, in whatever order their fields are.
func same(_ one: JSON?, _ other: JSON?) -> Bool {
    switch (one, other) {
    case (.object(let a)?, .object(let b)?): Set(a.keys) == Set(b.keys) && a.keys.allSatisfy { same(a[$0], b[$0]) }
    case (.array(let a)?, .array(let b)?): a.count == b.count && zip(a, b).allSatisfy { same($0, $1) }
    default: one == other
    }
}
