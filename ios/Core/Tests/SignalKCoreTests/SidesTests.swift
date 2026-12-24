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
    /// Meters are for depth, distance and length, and nothing says which a part is.
    @Test func partsAreInUnitsThatHaveOneKind() throws {
        let preferences = try JSON.parse(Data("""
            {"categories": {"speed": {"baseUnit": "m/s", "formula": "value * 1.94384", "symbol": "kn", "displayFormat": "0.0"},
            "depth": {"baseUnit": "m", "formula": "value * 3.28084", "symbol": "ft"}, "distance": {"baseUnit": "m", "symbol": "nmi"}}}
            """.utf8))
        let tree = try JSON.parse(Data("""
            {"environment": {"current": {"value": {"drift": 1.5, "depth": 4, "note": 7},
            "meta": {"properties": {"drift": {"units": "m/s"}, "depth": {"units": "m"}}}}}}
            """.utf8))
        var feed = Feed()
        feed.load(tree: tree)
        #expect(feed.data.items["environment.current"]?.text == "Drift 1.5 m/s, Depth 4 m, Note 7")
        feed.prefer(BoatData.partUnits(from: preferences))
        #expect(feed.data.items["environment.current"]?.text == "Drift 2.9 kn, Depth 4 m, Note 7")
    }

    @Test func asksAgainOnceWhenAnUpdateLeavesSomethingOut() throws {
        var feed = Feed()
        func hear(_ fields: String) throws -> [String] {
            feed.keepMeta(Delta(try JSON.parse(Data(#"{"updates": [{"meta": [{"path": "a.b", "value": \#(fields)}]}]}"#.utf8))))
        }
        #expect(try hear(#"{"units": "m", "displayName": "Keel"}"#) == [])
        #expect(try hear(#"{"units": "m"}"#) == ["a.b"])
        // A source that sends part of it with every value would otherwise be asked about each time.
        #expect(try hear(#"{"units": "m"}"#) == [])
        feed.setMeta(Meta(["units": "m"]), at: "a.b")
        #expect(try hear(#"{"units": "m", "displayName": "Dock"}"#) == [])
        #expect(try hear(#"{"units": "m"}"#) == ["a.b"])
    }

    @Test func aPartKeepsTheUnitsStoredForIt() throws {
        let tree = try JSON.parse(Data("""
            {"navigation": {"attitude": {"value": {"roll": 0.5}, "meta": {"properties": {"roll": {"units": "rad",
            "displayUnits": {"formula": "value", "symbol": "rad", "displayFormat": "0.00"}}}}}}}
            """.utf8))
        #expect(BoatData(tree: tree).items["navigation.attitude"]?.text == "Roll 0.50 rad starboard")
    }

    @Test func someonesOwnUnitsComeFromTheDefinitions() throws {
        let own = try JSON.parse(Data(#"{"categories": {"speed": {"baseUnit": "m/s", "targetUnit": "mph", "displayFormat": "0.0"}}}"#.utf8))
        let definitions = try JSON.parse(Data(#"{"m/s": {"conversions": {"mph": {"formula": "value * 2.236936", "symbol": "mph"}}}}"#.utf8))
        let units = BoatData.partUnits(from: own, definitions: definitions)
        #expect(Units.format(1.5, units["m/s"], units: "m/s") == "3.4 mph")
    }
}
