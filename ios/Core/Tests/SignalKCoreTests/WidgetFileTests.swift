import Foundation
import Testing

@testable import SignalKCore

/// The web's cases for which values a widget draws at a size, run against the same files the app reads.
struct WidgetFileTests {
    @Test func hasEveryBuiltInWidget() {
        #expect(Set(WidgetFile.all.keys) == Set(Case.contract("widgets/index").array!.map { $0.string! }))
    }

    @Test(arguments: Case.all("widgets/cases", "cases")) func draws(_ c: Case) throws {
        let file = try #require(WidgetFile.all[c.string("widget")])
        let reported = Set(c.paths("reported"))
        let states = c["states"]?.object
        let part = file.layOut(
            CellSize(c.string("size"))!, absent: Set(file.slots.filter { !$0.isRequired }.map(\.id)).subtracting(reported)
        ) { slot in
            UrgentLevel(rawValue: states?[slot]?.string ?? "").map { UrgentLevel.allCases.firstIndex(of: $0)! + 1 } ?? 0
        }
        #expect(part?.slots ?? [] == c.paths("shows"))
        #expect(part?.main == c["main"]?.string)
    }

    private func drawing(_ kind: String, _ choice: String, _ tree: String) throws -> WidgetDrawing {
        let widget = try JSON.parse(Data(#"{"type": "widget", "id": "w", "widget": "\#(kind)", \#(choice)}"#.utf8))
        return try BoatData(tree: JSON.parse(Data(tree.utf8))).draw(Widget(id: "w", widget))
    }

    /// The switch of something, by what the boat reports of it.
    private func light(_ reported: String, puts: Bool = true) throws -> WidgetSlot {
        let tree = #"{"electrical": {"light": {\#(reported), "$source": "a", "meta": {"supportsPut": \#(puts)}}}}"#
        let drawing = try drawing("switch", #""paths": {"value": {"path": "electrical.light"}}"#, tree)
        #expect(drawing.hasControl && drawing.opens == "electrical.light")
        return try #require(drawing.slots["value"])
    }

    @Test func aSwitchIsOnOffOrNeither() throws {
        #expect(try light(#""value": true"#).isOn == true)
        #expect(try light(#""value": false"#).number.text == "Off")
        #expect(try light(#""value": true"#).canSwitch)
        #expect(try !light(#""value": true"#, puts: false).canSwitch)
        // It is neither, and nothing says that a write of on or off would be right for it.
        #expect(try !light(#""value": 3"#).canSwitch)
        // A pump may have to stop when its sensor goes quiet.
        let lost = try light(#""value": null, "state": {"timedOut": true}"#)
        #expect(lost.isStale && lost.isOn == nil && lost.canSwitch)
        // It keeps the place it was in, without saying that it still is.
        let quiet = try light(#""value": null, "state": {"timedOut": true, "lastValue": {"value": true}}"#)
        #expect(quiet.isOn == true && quiet.canSwitch && quiet.number.text == "—")
        #expect(try !light(#""value": null, "state": {"timedOut": true, "lastValue": {"value": 1}}"#).canSwitch)
    }

    @Test func keepsWhatAQuietSwitchLastWas() throws {
        var data = BoatData()
        let delta = #"{"updates": [{"$source": "a", "values": [{"path": "a.light", "value": null, "#
            + #""state": {"timedOut": true, "lastValue": {"value": true}}}]}]}"#
        data.apply(Delta(try JSON.parse(Data(delta.utf8))), now: 0)
        #expect(data.items["a.light"]?.reading.lastValue == .bool(true) && data.items["a.light"]?.values["a"]?.lastValue == .bool(true))
    }

    /// The range of a dial where the boat says nothing of one, or only part of one.
    @Test func fillsARangeFromTheDefaults() throws {
        func dial(_ path: String, _ value: Double, _ meta: String) throws -> WidgetSlot {
            let tree = path.split(separator: ".").reversed().reduce(#"{"value": \#(value), "meta": {\#(meta)}}"#) { #"{"\#($1)": \#($0)}"# }
            return try #require(try drawing("gauge", #""paths": {"value": {"path": "\#(path)"}}"#, tree).slots["value"])
        }
        let engine = try dial("propulsion.port.revolutions", 58.33335, #""units": "Hz""#)
        #expect(engine.share == 0.5 && engine.ends?.lower == "0" && engine.ends?.upper == "117")
        let rudder = try dial("steering.rudderAngle", 0, #""units": "rad""#)
        #expect(rudder.share == 0.5 && abs(rudder.dial.sweep + 70) < 0.001 && abs(rudder.dial.start - 215) < 0.001)
        let own = try dial("steering.rudderAngle", 0, #""units": "rad", "displayScale": {"upper": 0.8, "zero": "top"}"#)
        #expect(own.dial.sweep > 80 && own.dial.start < 0)
    }

    @Test func aGraphsLinesShareTheFirstOnesAxis() throws {
        let tree = #"{"wind": {"true": {"value": 10, "meta": {"units": "m/s", "displayName": "True", "#
            + #""displayUnits": {"formula": "value * 2", "symbol": "kn", "displayFormat": "0"}}}, "#
            + #""apparent": {"value": 12, "meta": {"units": "m/s", "displayName": "Apparent", "zones": [{"lower": 11, "state": "warn"}]}}, "#
            + #""angle": {"value": -1, "meta": {"units": "rad", "displayScale": {"lower": -3.14, "upper": 3.14}}}, "#
            + #""old": {"value": null, "state": {"timedOut": true, "lastValue": {"value": 3}}, "meta": {"units": "m/s", "displayName": "Old"}}}}"#
        func graph(_ paths: String, _ more: String = #""size": "2x1""#) throws -> WidgetDrawing {
            try drawing("graph", #""paths": {\#(paths)}, \#(more)"#, tree)
        }
        func lines(_ drawing: WidgetDrawing) -> [String] { drawing.part?.slots ?? [] }
        let both = try graph(#""value": {"path": "wind.true"}, "value2": {"path": "wind.apparent"}"#)
        #expect(lines(both) == ["value", "value2"] && both.spoken == "20 kn, Apparent 12 m/s, Warning" && both.level == .warn)
        #expect(both.slots["value2"]?.line?.value == 12 && both.slots["value"]?.line?.text(4).text == "8")
        // One in another unit has no place on it, and one not heard lately has no number now.
        #expect(try lines(graph(#""value": {"path": "wind.true"}, "value2": {"path": "wind.angle"}"#)) == ["value"])
        #expect(try graph(#""value": {"path": "wind.old"}"#).slots["value"]?.line?.value == nil)
        // The zones of the first are ignored for all of them, and a line of the same value says nothing more.
        let quiet = try graph(#""value": {"path": "wind.apparent", "ignoreZones": true}, "value2": {"path": "wind.apparent"}"#)
        #expect(quiet.level == nil && quiet.spoken == "12 m/s")
    }

    @Test func aGraphsTimeRunsTheWayThatShowsMore() throws {
        func part(_ more: String, _ units: String = "m/s") throws -> (span: Double, isVertical: Bool)? {
            let tree = #"{"a": {"value": 1, "meta": {"units": "\#(units)", "displayScale": {"lower": -3, "upper": 3}}}}"#
            func find(_ part: WidgetPart?) -> (Double, Bool)? {
                switch part {
                case .row(let parts, _), .column(let parts, _): parts.compactMap(find).first
                case .graph(_, let span, let isVertical, _): (span, isVertical)
                default: nil
                }
            }
            return find(try drawing("graph", #""paths": {"value": {"path": "a"}}, \#(more)"#, tree).part)
        }
        let usual = try #require(try part(#""size": "2x2""#))
        #expect(usual.span == 3600 && !usual.isVertical)
        #expect(try part(#""size": "1x2""#)?.isVertical == true)
        #expect(try part(#""size": "2x2""#, "rad")?.isVertical == true)
        let chosen = try #require(try part(#""size": "1x2", "options": {"direction": "horizontal", "span": 86400}"#, "rad"))
        #expect(chosen.span == 86400 && !chosen.isVertical)
        // Only a length of time that is one of the choices counts.
        #expect(try part(#""options": {"span": 17, "direction": "sideways"}"#)?.span == 3600)
    }

    @Test func saysEverythingItShows() throws {
        let tank = #"{"tanks": {"fuel": {"0": {"currentLevel": {"value": 0.62, "meta": {"units": "ratio"}}, "#
            + #""currentVolume": {"value": 0.124, "meta": {"units": "m3"}}}}}}"#
        #expect(try drawing("tank", #""root": "tanks.fuel.0""#, tank).spoken.hasSuffix(", 0.124 m3"))
        let engine = #"{"propulsion": {"port": {"revolutions": {"value": 30, "meta": {"units": "Hz"}}, "#
            + #""oilPressure": {"value": 1000, "meta": {"units": "Pa", "zones": [{"upper": 2000, "state": "alarm", "message": "Low"}]}}}}}"#
        let drawn = try drawing("engine", #""root": "propulsion.port""#, engine)
        #expect(drawn.spoken == "30 Hz, Oil 1000 Pa, Alarm, Low")
        #expect(drawn.level == .alarm && drawn.opens == "propulsion.port.revolutions")
        #expect(try drawing("number", #""paths": {"value": {"path": "a.b"}}"#, "{}").spoken == "No value")
    }
}

extension WidgetPart {
    /// What it leads with, or nothing when its values matter alike.
    fileprivate var main: String? {
        switch self {
        case .row(let parts, _), .column(let parts, _): parts.first?.main
        case .readings, .equals: nil
        default: slots.first
        }
    }
}
