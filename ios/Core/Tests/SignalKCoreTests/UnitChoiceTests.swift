import Testing
@testable import SignalKCore

/// Which units someone sees, and which they may choose.
@Suite struct UnitChoiceTests {
    private let presets: JSON = .object([
        "builtIn": .array([
            .object(["name": "metric", "displayName": "Metric System"]), .object(["name": "nautical-metric", "displayName": "Nautical (Metric)"])
        ]),
        "custom": .array([.object(["name": "ours", "displayName": "Our own"])])
    ])

    private func choice(_ level: String?, active: String = "Nautical (Metric)", config: JSON? = nil, own: String? = nil) throws -> UnitChoice {
        let login: JSON.Object = level.map { ["status": "loggedIn", "authenticationRequired": true, "userLevel": .string($0)] }
            ?? ["status": "notLoggedIn", "authenticationRequired": true, "readOnlyAccess": true]
        return try #require(UnitChoice(
            presets: presets, active: .object(["name": .string(active)]), config: config,
            own: .object(own.map { ["activePreset": .string($0)] } ?? [:]), access: Access(.object(login))))
    }

    @Test func someoneWhoMayWriteChoosesTheirOwn() throws {
        let units = try choice("readwrite", own: "metric")
        #expect(units.canChooseOwn && !units.canSetBoat && !units.canShareOwn)
        #expect(units.currentName == "Metric System" && units.boatName == "Nautical (Metric)" && units.boat == "nautical-metric")
        #expect(units.choosing(own: nil).currentName == "Nautical (Metric)")
    }

    @Test(arguments: ["readonly", nil]) func whoeverMayOnlyLookSeesTheBoats(level: String?) throws {
        let units = try choice(level)
        #expect(!units.canChange && units.own == nil && units.currentName == "Nautical (Metric)")
    }

    /// The server still shows them what they chose while they could.
    @Test func whoeverMayNoLongerWriteKeepsTheirOwn() throws {
        let units = try choice("readonly", own: "metric")
        #expect(!units.canChange && units.currentName == "Metric System")
    }

    @Test func anAdminCanMakeTheirOwnTheBoats() throws {
        let units = try choice("admin", config: .object(["activePreset": "metric"]), own: "ours")
        #expect(units.canShareOwn && units.boat == "metric")
        #expect(!units.choosing(boat: "ours").canShareOwn)
        #expect(!units.choosing(own: nil).canShareOwn)
    }

    @Test func withSecurityOffThereIsOnlyTheBoats() throws {
        let units = try #require(UnitChoice(
            presets: presets, active: .object([:]), config: .object(["activePreset": "metric"]), own: .object(["activePreset": "ours"]),
            access: Access(.object(["authenticationRequired": false]))))
        #expect(!units.canChooseOwn && units.canSetBoat && !units.canShareOwn && units.currentName == "Metric System")
    }

    @Test func oneThatWasDeletedCountsAsNone() throws { #expect(try choice("readwrite", own: "gone").own == nil) }

    @Test func aBoatWithNoneUsesTheServersOwn() throws { #expect(try choice("admin", active: "", config: .object([:])).boat == "nautical-metric") }

    @Test func theBoatsGoByNameWhereNoPresetHasIt() throws { #expect(try choice("readonly", active: "Renamed").currentName == "Renamed") }

    @Test func theBoatsThatWasDeletedGivesWayToTheOneInUse() throws {
        let units = try choice("admin", active: "Metric System", config: .object(["activePreset": "gone"]))
        #expect(units.boat == "metric" && units.boatName == "Metric System")
    }

    @Test func aPageFromAProxyIsNoAnswer() {
        let access = Access(.object(["status": "loggedIn", "authenticationRequired": true, "userLevel": "readwrite"]))
        #expect(UnitChoice(presets: presets, active: .object([:]), config: nil, own: "<html>", access: access) == nil)
    }

    @Test func oneMadeWithTheIDOfAnotherTakesItsPlace() throws {
        let list: JSON = .object([
            "builtIn": .array([.object(["name": "metric", "displayName": "Metric System"])]),
            "custom": .array([.object(["name": "metric", "displayName": "Mine"])])
        ])
        #expect(UnitPreset.all(list) == [UnitPreset(id: "metric", name: "Mine")])
    }

    @Test func aSampleHasTheSymbolsOfAFewUnits() throws {
        func units(_ stored: JSON, _ target: JSON) -> JSON { .object(["baseUnit": stored, "targetUnit": target]) }
        let preset: JSON = .object(["categories": .object([
            "pressure": .object(["symbol": "mbar"]), "speed": units("m/s", "kn"), "depth": units("m", "fathom"), "area": units("m2", "ha")
        ])])
        let definitions: JSON = .object(["m/s": .object(["conversions": .object(["kn": .object(["symbol": "kt"])])])])
        #expect(UnitPreset.sample(of: preset, definitions: definitions) == "kt · fathom · mbar")
    }
}
