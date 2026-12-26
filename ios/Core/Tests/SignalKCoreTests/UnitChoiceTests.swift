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

    private func choice(_ level: String?, active: String = "Nautical (Metric)", config: JSON? = nil, own: String? = nil) -> UnitChoice {
        let login: JSON.Object = level.map { ["status": "loggedIn", "authenticationRequired": true, "userLevel": .string($0)] }
            ?? ["status": "notLoggedIn", "authenticationRequired": true, "readOnlyAccess": true]
        return UnitChoice(
            presets: presets, active: .object(["name": .string(active)]), config: config,
            own: .object(own.map { ["activePreset": .string($0)] } ?? [:]), access: Access(.object(login)))
    }

    @Test func someoneWhoMayWriteChoosesTheirOwn() {
        let units = choice("readwrite", own: "metric")
        #expect(units.canChooseOwn && !units.canSetBoat && !units.canShareOwn)
        #expect(units.currentName == "Metric System" && units.boatName == "Nautical (Metric)" && units.boat == "nautical-metric")
        #expect(units.choosing(own: nil).currentName == "Nautical (Metric)")
    }

    @Test(arguments: ["readonly", nil]) func whoeverMayOnlyLookSeesTheBoats(level: String?) {
        let units = choice(level, own: "metric")
        #expect(!units.canChange && units.own == nil && units.currentName == "Nautical (Metric)")
    }

    @Test func anAdminCanMakeTheirOwnTheBoats() {
        let units = choice("admin", config: .object(["activePreset": "metric"]), own: "ours")
        #expect(units.canShareOwn && units.boat == "metric")
        #expect(!units.choosing(boat: "ours").canShareOwn)
        #expect(!units.choosing(own: nil).canShareOwn)
    }

    @Test func withSecurityOffThereIsOnlyTheBoats() {
        let units = UnitChoice(
            presets: presets, active: nil, config: .object(["activePreset": "metric"]), own: .object(["activePreset": "ours"]),
            access: Access(.object(["authenticationRequired": false])))
        #expect(!units.canChooseOwn && units.canSetBoat && !units.canShareOwn && units.currentName == "Metric System")
    }

    @Test func oneThatWasDeletedCountsAsNone() { #expect(choice("readwrite", own: "gone").own == nil) }

    @Test func aBoatWithNoneUsesTheServersOwn() { #expect(choice("admin", active: "", config: .object([:])).boat == "nautical-metric") }

    @Test func theBoatsGoByNameWhereNoPresetHasIt() { #expect(choice("readonly", active: "Renamed").currentName == "Renamed") }

    @Test func oneMadeWithTheIDOfAnotherTakesItsPlace() {
        let list: JSON = .object([
            "builtIn": .array([.object(["name": "metric", "displayName": "Metric System"])]),
            "custom": .array([.object(["name": "metric", "displayName": "Mine"])])
        ])
        #expect(UnitPreset.all(list) == [UnitPreset(id: "metric", name: "Mine")])
    }

    @Test func aSampleHasTheSymbolsOfAFewUnits() {
        func units(_ stored: JSON, _ target: JSON) -> JSON { .object(["baseUnit": stored, "targetUnit": target]) }
        let preset: JSON = .object(["categories": .object([
            "pressure": .object(["symbol": "mbar"]), "speed": units("m/s", "kn"), "depth": units("m", "fathom"), "area": units("m2", "ha")
        ])])
        let definitions: JSON = .object(["m/s": .object(["conversions": .object(["kn": .object(["symbol": "kt"])])])])
        #expect(UnitPreset.sample(of: preset, definitions: definitions) == "kt · fathom · mbar")
    }
}
