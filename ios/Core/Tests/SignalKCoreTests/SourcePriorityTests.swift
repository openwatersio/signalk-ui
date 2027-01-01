import Foundation
import Testing
@testable import SignalKCore

/// The web's cases for the same rules are in src/settings/data.test.ts.
@Suite struct SourcePriorityTests {
    private func group(_ paths: [String]) -> SourceGroup { SourceGroup(id: "x", sources: [], paths: paths) }

    @Test func namesAFewValuesAndCountsTheRest() {
        #expect(group(["navigation.position"]).title == "Position")
        #expect(group(["a.position", "b.position", "a.speedOverGround"]).title == "Position and Speed over ground")
        #expect(group(["a.position", "a.courseOverGroundTrue", "a.speedOverGround"]).title == "Position, Course over ground true, and Speed over ground")
        #expect(group(["a.one", "a.two", "a.three", "a.four"]).title == "One, Two and 2 more")
        #expect(group([]).title == "No values yet")
    }

    @Test func movesOnePlaceAndNotPastEitherEnd() {
        #expect(Priorities.move(["a", "b", "c"], from: 2, by: -1) == ["a", "c", "b"])
        #expect(Priorities.move(["a", "b", "c"], from: 0, by: 1) == ["b", "a", "c"])
        #expect(Priorities.move(["a", "b"], from: 0, by: -1) == ["a", "b"])
        #expect(Priorities.move(["a", "b"], from: 1, by: 1) == ["a", "b"])
    }

    @Test func readsTheGroupsTheServerFound() throws {
        let found = try JSON.parse(#"""
            [{"id":"a\u0001b","matchedSavedId":null,"sources":["a","b"],"paths":["navigation.position"],"newcomerSources":[]},
             {"id":"c+d","matchedSavedId":"saved","sources":["d","c"],"paths":[],"inactive":true},
             {"sources":["no id"]}]
            """#)
        #expect(SourceGroup.all(found) == [
            SourceGroup(id: "a\u{1}b", sources: ["a", "b"], paths: ["navigation.position"]),
            SourceGroup(id: "c+d", savedId: "saved", sources: ["d", "c"], isInactive: true),
        ])
        #expect(SourceGroup.all(try JSON.parse(#"{"error":"no"}"#)) == nil)
    }

    private let saved = #"{"groups":[{"id":"saved","sources":["e","f"]}],"overrides":{"navigation.position":[{"sourceRef":"x","timeout":0}]},"defaults":{}}"#
    private let found = [
        SourceGroup(id: "a+b", sources: ["b", "a"]), SourceGroup(id: "c+d", sources: ["c", "d"]),
        SourceGroup(id: "e+f", savedId: "saved", sources: ["e", "f", "new"]),
    ]

    /// A source that turned up since a group was saved isn't put in its order by saving something else.
    @Test func savesTheGroupsChangedHereAndTheOnesAlreadySavedAsTheyWereAndKeepsPerValueOrders() throws {
        let sent = Priorities.toServer(saved: try JSON.parse(saved), groups: found, changed: ["a+b"], delay: 20_000)
        #expect(sent.text == #"{"groups":[{"id":"saved","sources":["e","f"]},{"id":"a+b","sources":["b","a"]}],"#
            + #""overrides":{"navigation.position":[{"sourceRef":"x","timeout":0}]},"defaults":{"fallbackMs":20000}}"#)
    }

    @Test func keepsASavedGroupThatIsNotShownSuchAsBeforeAnyDataArrives() throws {
        let before = try JSON.parse(#"{"groups":[{"id":"gps","sources":["x","y"]}],"overrides":{},"defaults":{"fallbackMs":5000,"other":1}}"#)
        let sent = Priorities.toServer(saved: before, groups: [], changed: [], delay: nil)
        #expect(sent.text == #"{"groups":[{"id":"gps","sources":["x","y"]}],"overrides":{},"defaults":{"fallbackMs":5000,"other":1}}"#)
    }

    @Test func saysWhenAGroupsOrderIsSetAside() throws {
        var group = found[2]
        group.isInactive = true
        let sent = Priorities.toServer(saved: try JSON.parse(saved), groups: [group], changed: ["e+f"], delay: nil)
        #expect(sent["groups"]?.text == #"[{"id":"saved","sources":["e","f","new"],"inactive":true}]"#)
    }

    @Test func takesADelayOfMoreThanNone() throws {
        #expect(Priorities.delay(typed: "15") == 15_000)
        #expect(Priorities.delay(typed: " 2.5 ") == 2_500)
        #expect(Priorities.delay(typed: "2,5") == 2_500)
        for wrong in ["", "0", "-1", "soon", "0.0001", "10000000000000000", "1e400"] { #expect(Priorities.delay(typed: wrong) == nil, "\(wrong)") }
        #expect(Priorities.delay(of: try JSON.parse(saved)) == 15_000)
        #expect(Priorities.delay(of: try JSON.parse(#"{"defaults":{"fallbackMs":20000}}"#)) == 20_000)
        #expect(Priorities.delay(of: try JSON.parse(#"{"defaults":{"fallbackMs":1e19}}"#)) == 15_000)
        #expect(Priorities.seconds(15_000) == "15")
        #expect(Priorities.seconds(2_500) == "2.5")
        #expect(Priorities.overrides(of: try JSON.parse(saved)) == 1)
    }
}
