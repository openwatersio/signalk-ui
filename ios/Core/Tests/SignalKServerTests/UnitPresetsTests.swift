#if canImport(Darwin)
import Foundation
import SignalKCore
import Testing

@testable import SignalKServer

/// Saving and deleting a preset, and what each leaves undone.
@MainActor @Suite struct UnitPresetsTests {
    static let api = "/signalk/v1/unitpreferences"
    static let preset: JSON.Object = ["version": "1.0.0", "name": "Ours", "categories": .object([:])]
    static let notResent = "Pages already open may show the old units until they reload."
    static let unchecked = "Couldn’t check the default units. If it was the default, choose another in Settings › Units."

    /// A boat that answers, or fails where `failing` says, and remembers what it was asked.
    @MainActor final class Boat {
        var config: JSON.Object
        var custom: [JSON]
        var asked: [String] = []
        var failing: [String: Int] = [:]
        /// What it answers in place of its list, such as a page from a proxy.
        var list: JSON?

        init(config: JSON.Object = ["activePreset": "nautical-metric", "other": .number(1)], custom: [JSON] = [.object(["name": "ours", "displayName": "Ours"])]) {
            self.config = config
            self.custom = custom
        }

        var ask: UnitPresetChanges.Ask {
            { [self] path, method, body in
                let short = String(path.dropFirst(UnitPresetsTests.api.count))
                asked.append([method, short, body?.text].compactMap { $0 }.joined(separator: " "))
                if let status = failing["\(method) \(short)"] { throw ServerError(status: status, message: "Disk full") }
                switch (method, short) {
                case ("PUT", "/config"):
                    config = body!.object!
                    return body!
                case ("GET", "/config"): return .object(config)
                case ("GET", "/presets"):
                    if let list { return list }
                    return .object(["builtIn": .array([.object(["name": "nautical-metric", "displayName": "Nautical (Metric)"])]), "custom": .array(custom)])
                case ("GET", "/definitions"): return .object(["m": .object(["conversions": .object([:])])])
                case ("GET", _): return .object(["name": "Ours", "categories": .object([:])])
                default: return .object([:])
                }
            }
        }
    }

    @Test func savingTellsOpenPagesBySavingTheBoatsSettingAgain() async throws {
        let boat = Boat()
        let changes = UnitPresetChanges()
        try await changes.save("our own", Self.preset, ask: boat.ask)
        #expect(changes.unfinished == nil)
        #expect(boat.asked == [
            "PUT /presets/custom/our%20own \(JSON.object(Self.preset).text)", "GET /config", #"PUT /config {"activePreset":"nautical-metric","other":1}"#,
        ])
    }

    @Test func aNewPresetGetsAnIDNothingHasNow() async throws {
        // Another admin made one called Summer after the sheet opened.
        let boat = Boat(custom: [.object(["name": "ours", "displayName": "Ours"]), .object(["name": "summer", "displayName": "Summer"])])
        let new: JSON.Object = ["name": "Summer!", "categories": .object([:])]
        try await UnitPresetChanges().saveNew(new, ask: boat.ask)
        #expect(Array(boat.asked.prefix(2)) == ["GET /presets", "PUT /presets/custom/summer%2D2 \(JSON.object(new).text)"])
    }

    @Test func aNewPresetWithANameSomeoneHasTakenSinceIsNotSaved() async {
        let boat = Boat()
        await #expect(throws: ServerError(status: 409, message: "Another preset has this name")) {
            try await UnitPresetChanges().saveNew(Self.preset, ask: boat.ask)
        }
        #expect(boat.asked == ["GET /presets"])
    }

    @Test func aChangeIsSavedOnlyToAPresetThatIsStillThereUnderANameNothingElseHas() async throws {
        let boat = Boat(custom: [.object(["name": "ours", "displayName": "Ours"]), .object(["name": "summer", "displayName": "Summer"])])
        try await UnitPresetChanges().saveChanged("ours", Self.preset, ask: boat.ask)
        #expect(Array(boat.asked.prefix(2)) == ["GET /presets", "PUT /presets/custom/ours \(JSON.object(Self.preset).text)"])
        // Another admin named one Summer after the sheet opened.
        boat.asked = []
        await #expect(throws: ServerError(status: 409, message: "Another preset has this name")) {
            try await UnitPresetChanges().saveChanged("ours", ["name": "Summer", "categories": .object([:])], ask: boat.ask)
        }
        // One of the server's own has a name too.
        await #expect(throws: ServerError(status: 409, message: "Another preset has this name")) {
            try await UnitPresetChanges().saveChanged("ours", ["name": "Nautical (Metric)", "categories": .object([:])], ask: boat.ask)
        }
        // Or deleted this one, which a save would make again.
        await #expect(throws: ServerError(status: 404, message: "There’s no such preset")) {
            try await UnitPresetChanges().saveChanged("winter", Self.preset, ask: boat.ask)
        }
        #expect(boat.asked == ["GET /presets", "GET /presets", "GET /presets"])
    }

    @Test func aNewPresetIsNotSavedWithoutTheList() async {
        let boat = Boat()
        boat.list = "<html>Sign in</html>"
        await #expect(throws: ServerError.self) { try await UnitPresetChanges().saveNew(["name": "Winter", "categories": .object([:])], ask: boat.ask) }
        await #expect(throws: ServerError.self) { try await UnitPresetChanges.read("ours", ask: boat.ask) }
        #expect(!boat.asked.contains { $0.hasPrefix("PUT") })
    }

    @Test func theListForAFileIsOnlyWhatTheBoatSays() async throws {
        let boat = Boat()
        #expect(try await UnitPresetChanges.presets(boat.ask)["custom"]?.array?.count == 1)
        boat.list = "<html>Sign in</html>"
        await #expect(throws: ServerError.self) { try await UnitPresetChanges.presets(boat.ask) }
        // Without the boat's own presets, a file's ID would look free.
        boat.list = .object(["builtIn": .array([])])
        await #expect(throws: ServerError.self) { try await UnitPresetChanges.presets(boat.ask) }
    }

    @Test func theDefaultIsAskedForAgain() async throws {
        let boat = Boat(config: ["activePreset": "ours"])
        #expect(try await UnitPresetChanges.defaultNow(ask: boat.ask) == "ours")
        boat.failing["GET /config"] = 500
        await #expect(throws: ServerError.self) { try await UnitPresetChanges.defaultNow(ask: boat.ask) }
        await #expect(throws: ServerError.self) { try await UnitPresetChanges.defaultNow { _, _, _ in "<html>Sign in</html>" } }
    }

    @Test func aSaveThatFailsIsAFailure() async {
        let boat = Boat()
        boat.failing["PUT /presets/custom/ours"] = 500
        await #expect(throws: ServerError.self) { try await UnitPresetChanges().save("ours", Self.preset, ask: boat.ask) }
    }

    @Test func aSaveThatOpenPagesWerentToldOfSaysSo() async throws {
        let boat = Boat()
        boat.failing["PUT /config"] = 500
        let changes = UnitPresetChanges()
        try await changes.save("ours", Self.preset, ask: boat.ask)
        #expect(changes.unfinished == Self.notResent)
    }

    @Test func deletingOneThatIsNotTheDefaultLeavesTheDefault() async throws {
        let boat = Boat()
        let changes = UnitPresetChanges()
        try await changes.delete("ours", ask: boat.ask)
        #expect(changes.unfinished == nil)
        #expect(boat.asked == ["DELETE /presets/custom/ours", "GET /config", "GET /config", #"PUT /config {"activePreset":"nautical-metric","other":1}"#])
    }

    @Test func deletingTheDefaultGoesBackToTheServersOwn() async throws {
        let boat = Boat(config: ["activePreset": "ours", "other": .number(1)])
        let changes = UnitPresetChanges()
        try await changes.delete("ours", ask: boat.ask)
        #expect(changes.unfinished == nil)
        #expect(JSON.object(boat.config).text == #"{"activePreset":"nautical-metric","other":1}"#)
    }

    @Test func oneThatIsAlreadyGoneIsDeleted() async throws {
        let boat = Boat()
        boat.failing["DELETE /presets/custom/ours"] = 404
        try await UnitPresetChanges().delete("ours", ask: boat.ask)
        boat.failing["DELETE /presets/custom/ours"] = 500
        await #expect(throws: ServerError.self) { try await UnitPresetChanges().delete("ours", ask: boat.ask) }
    }

    @Test func aDefaultThatCouldNotBeCheckedIsSaidUntilItIsKnownToBeThere() async throws {
        let boat = Boat(config: ["activePreset": "ours"], custom: [])
        boat.failing["GET /config"] = 500
        let changes = UnitPresetChanges()
        try await changes.delete("ours", ask: boat.ask)
        #expect(changes.unfinished == "\(Self.unchecked) \(Self.notResent)")
        // The next change still can't tell.
        try await changes.save("other", Self.preset, ask: boat.ask)
        #expect(changes.unfinished == "\(Self.unchecked) \(Self.notResent)")
        // It can read the setting now, which names the one that went.
        boat.failing = [:]
        try await changes.save("other", Self.preset, ask: boat.ask)
        #expect(changes.unfinished == Self.unchecked)
        // Someone chose a default that is there.
        boat.config = ["activePreset": "nautical-metric"]
        try await changes.save("other", Self.preset, ask: boat.ask)
        #expect(changes.unfinished == nil)
    }

    @Test func aDefaultThatCouldNotBeChangedSaysSo() async throws {
        let boat = Boat(config: ["activePreset": "ours"])
        boat.failing["PUT /config"] = 500
        let changes = UnitPresetChanges()
        try await changes.delete("ours", ask: boat.ask)
        #expect(changes.unfinished == "Couldn’t change the default units. If it was the default, choose another in Settings › Units. \(Self.notResent)")
        changes.defaultChanged()
        #expect(changes.unfinished == nil)
    }

    @Test func readsAPresetWithWhatItsPageNeeds() async throws {
        let boat = Boat()
        let page = try await UnitPresetChanges.read("ours", ask: boat.ask)
        #expect(page.preset?["name"]?.string == "Ours" && page.boat == "nautical-metric" && page.definitions?.object != nil)
        #expect(UnitPresets.isCustom("ours", in: page.list) && !UnitPresets.isCustom("nautical-metric", in: page.list))
    }

    @Test func aPresetThatIsGoneIsNotAFailure() async throws {
        let boat = Boat()
        boat.failing = ["GET /presets/gone": 404, "GET /definitions": 500, "GET /config": 403]
        let page = try await UnitPresetChanges.read("gone", ask: boat.ask)
        #expect(page.preset == nil && page.definitions == nil && page.boat == nil)
        boat.failing["GET /presets/gone"] = 500
        await #expect(throws: ServerError.self) { try await UnitPresetChanges.read("gone", ask: boat.ask) }
    }
}
#endif
