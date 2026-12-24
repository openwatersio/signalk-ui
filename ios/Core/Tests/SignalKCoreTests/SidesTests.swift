import Foundation
import Testing
@testable import SignalKCore

/// Angles from the bow or the centerline, which people read as a size and a side.
@Suite struct SidesTests {
    @Test func pointsWithoutASign() throws {
        let meta = Meta(["units": "rad"])
        #expect(BoatData.valueParts(.number(-0.75), meta, path: "environment.wind.angleApparent") == [ValuePart(text: "43°", side: .port, isSided: true)])
        #expect(BoatData.valueParts(.number(0), meta, path: "environment.wind.angleApparent") == [ValuePart(text: "0°", isSided: true)])
        #expect(BoatData.valueParts(.number(-0.75), meta, path: "navigation.leewayAngle") == [ValuePart(text: "-0.75 rad")])
    }

    private func read(_ path: String, _ units: JSON.Object, _ value: Double = 3.7856) -> String {
        let all = (["targetUnit": "degree", "formula": "value * 57.29578", "symbol": "°"] as JSON.Object).merging(units)
        return BoatData.text(.number(value), Meta(["units": "rad", "displayUnits": .object(all)]), path: path)
    }

    /// The web's cases are in src/data/metadata.test.ts.
    @Test func hasTheDecimalsSomeoneChose() {
        let (heading, wind) = ("navigation.headingTrue", "environment.wind.angleApparent")
        let none = JSON.object(JSON.Object())
        #expect(read(heading, ["displayFormat": "0.0", "override": none]) == "217°")
        #expect(read("navigation.magneticVariation", ["displayFormat": "0.0", "override": none]) == "216.9°")
        #expect(read(heading, ["displayFormat": "0.0", "override": .object(["displayFormat": "0.0"])]) == "216.9°")
        #expect(read(heading, ["displayFormat": "0.00", "override": none]) == "216.90°")
        #expect(read(heading, ["displayFormat": "0.0"]) == "216.9°")
        #expect(read(wind, ["displayFormat": "0.0", "override": none], 0.5) == "29° starboard")
        #expect(read(wind, ["displayFormat": "0.0", "override": .object(["displayFormat": "0.0"])], 0.5) == "28.6° starboard")
        let radians: JSON.Object = ["targetUnit": "rad", "formula": "value", "symbol": "rad", "displayFormat": "0.0", "override": .object(["targetUnit": "rad"])]
        #expect(read(heading, radians) == "3.8 rad")
        #expect(read(heading, ["displayFormat": .string("0." + String(repeating: "0", count: 400)), "override": none]).count == 105)
    }
}

@Suite struct PartsTests {
    private func json(_ text: String) throws -> JSON { try JSON.parse(Data(text.utf8)) }

    private func units(primary: String? = nil) throws -> [String: DisplayUnits] {
        try BoatData.partUnits(
            preset: json("""
                {"categories": {"speed": {"targetUnit": "kn", "displayFormat": "0.0"}, "distance": {"targetUnit": "nmi", "displayFormat": "0.00"},
                "depth": {"targetUnit": "ft", "displayFormat": "0"}, "angle": {"targetUnit": "degree", "displayFormat": "0.0"},
                "level": {"targetUnit": "gone"}}}
                """),
            categories: json(#"{"categoryToBaseUnit": {"speed": "m/s", "distance": "m", "depth": "m", "angle": "rad", "level": "lx"}}"#),
            definitions: json("""
                {"m/s": {"conversions": {"kn": {"formula": "value * 1.943844", "symbol": "kn"}}},
                "m": {"conversions": {"nmi": {"formula": "value / 1852", "symbol": "nmi"}, "ft": {"formula": "value * 3.28084", "symbol": "ft"}}},
                "rad": {"conversions": {"degree": {"formula": "value * 57.29578", "symbol": "°"}}}}
                """),
            primary: primary.map(json))
    }

    @Test func aPartIsInTheUnitSomeonePrefersForItsKind() throws {
        func text(_ value: String, _ properties: String, at path: String, _ units: [String: DisplayUnits]) throws -> String {
            BoatData.text(BoatData.valueParts(try json(value), Meta(["properties": try json(properties)]), path: path, partUnits: units))
        }
        let units = try units()
        #expect(try text(#"{"drift": 1.5433}"#, #"{"drift": {"units": "m/s"}}"#, at: "environment.current", units) == "Drift 3.0 kn")
        #expect(try text(#"{"drift": -0.001}"#, #"{"drift": {"units": "m/s"}}"#, at: "environment.current", units) == "Drift 0.0 kn")
        #expect(try text(#"{"setTrue": 1.0472}"#, #"{"setTrue": {"units": "rad"}}"#, at: "environment.current", units) == "Set true 60°")
        #expect(try text(#"{"roll": -0.2094}"#, #"{"roll": {"units": "rad"}}"#, at: "navigation.attitude", units) == "Roll 12° port")
        #expect(try text(#"{"level": 1.5}"#, #"{"level": {"units": "lx"}}"#, at: "a.b", units) == "Level 1.5 lx")
        #expect(try text(#"{"range": 3704}"#, #"{"range": {"units": "m"}}"#, at: "a.b", units) == "Range 2.00 nmi")
        let depths = try self.units(primary: #"{"effectivePrimary": {"m": "depth"}}"#)
        #expect(try text(#"{"range": 10}"#, #"{"range": {"units": "m"}}"#, at: "a.b", depths) == "Range 33 ft")
        let stored = #"{"roll": {"units": "rad", "displayUnits": {"formula": "value", "symbol": "rad", "displayFormat": "0.00"}}}"#
        #expect(try text(#"{"roll": 0.5}"#, stored, at: "navigation.attitude", units) == "Roll 0.50 rad starboard")
    }

    @Test func theFirstKindOfAUnitCountsEvenWithoutAPreference() throws {
        let units = try BoatData.partUnits(
            preset: json(#"{"categories": {"depth": {"targetUnit": "ft"}}}"#), categories: json(#"{"categoryToBaseUnit": {"distance": "m", "depth": "m"}}"#),
            definitions: json(#"{"m": {"conversions": {"ft": {"formula": "value * 3.28084", "symbol": "ft"}}}}"#), primary: nil)
        #expect(units.isEmpty)
    }

    @Test func onlyWhatSaysMoreLaterWaitsForItsWords() throws {
        func waits(_ state: String, _ message: String, source: String = "gps") throws -> Bool {
            let value = JSON.object(["state": .string(state), "message": .string(message)])
            return try #require(BoatNotification(path: "notifications.engineRoom.smoke", value: value, source: source)).waitsForWords
        }
        #expect(try !waits("emergency", ""))
        #expect(try !waits("alarm", "Smoke detected"))
        #expect(try waits("alarm", ""))
        #expect(try waits("alarm", "engineRoom.smoke at 1", source: "self.notificationhandler"))
    }

    @Test func aDurationUnderADayKeepsItsSign() throws {
        func text(_ seconds: String) throws -> String {
            let properties = try json(#"{"left": {"units": "s", "displayUnits": {"formula": "formatDurationDHMS(value)"}}}"#)
            return BoatData.text(try json(#"{"left": \#(seconds)}"#), Meta(["properties": properties]), path: "a.b")
        }
        #expect(try text("-3600") == "Left -0d 01:00:00")
        #expect(try text("-0.4") == "Left 0d 00:00:00")
    }
}
