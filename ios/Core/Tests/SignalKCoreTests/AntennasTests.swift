import Foundation
import Testing

@testable import SignalKCore

/// The GPS antennas as a form, with the web's tests in src/settings/antennas.test.ts, and the list they are in.
struct AntennasTests {
    private let settings = try! JSON.parse(
        #"{"correction":"replace","sensors":[{"sensorId":"gnss1","$source":"n2k.115","fromBow":4,"fromCenter":-0.5},{"sensorId":"gnss2","$source":"serial.GP","fromBow":null,"fromCenter":null}]}"#)
    private let file = SettingsFile.all["antennas"]!
    private var form: SchemaForm { SchemaForm(file, for: settings, choices: ["positionSources": ["n2k.115", "serial.GP"]]) }

    private func list(_ values: JSON) throws -> SchemaForm.Field {
        let lists = form.groups(for: values).flatMap(\.fields).filter(\.isList)
        return try #require(lists.first)
    }

    @Test func asksForASideAndADistanceInsteadOfASignedNumber() throws {
        let first = try #require(Antennas.form(from: settings)["antennas"]?.array?.first)
        #expect(same(first, try JSON.parse(#"{"id":"gnss1","source":"n2k.115","fromBow":4,"side":"port","fromCenter":0.5}"#)))
    }

    /// As the web has it, so that it shows as wrong and isn't lost.
    @Test func keepsADistanceThatIsNoNumber() throws {
        let given = try JSON.parse(#"{"correction":"off","sensors":[{"sensorId":"gnss1","$source":"n2k.115","fromBow":"far","fromCenter":null}]}"#)
        let values = file.values(from: given)
        #expect(values["antennas"]?.array?.first?["fromBow"] == "far")
        #expect(form.errors(in: values) == [".antennas.0.fromBow": "Must be number"])
        #expect(same(Antennas.body(for: values), given))
    }

    @Test func onlyTheServersOwnYesIsASave() throws {
        #expect(file.isSaved(try JSON.parse(#"{"result":"ok","restartRequired":false}"#)))
        for other in ["{}", #"{"error":"upstream unavailable"}"#, #"{"restartRequired":true}"#, #"{"result":"failed"}"#, #""<!doctype html>""#, "[]"] {
            #expect(!file.isSaved(try JSON.parse(other)), "\(other)")
        }
        let timeouts = try #require(SettingsFile.all["timeouts"])
        #expect(timeouts.isSaved("Saved"))
        let asks = try JSON.parse(#"{"result":"ok","restartRequired":true}"#)
        #expect(file.restart(in: asks) == "GPS antennas" && timeouts.restart(in: asks) == nil)
    }

    @Test func givesBackWhatItWasGiven() {
        #expect(same(Antennas.body(for: Antennas.form(from: settings)), settings))
        #expect(same(file.body(for: form.filled(file.values(from: settings)), from: settings), settings))
    }

    @Test func namesANewAntennaWithoutTakingANameInUse() throws {
        let form = try JSON.parse(#"{"correction":"off","antennas":[{"source":"b","fromCenter":1,"side":"port"},{"id":"gnss1","source":"a"},{"source":"c"}]}"#)
        let sensors = try #require(Antennas.body(for: form)["sensors"]?.array)
        #expect(same(sensors[0], try JSON.parse(#"{"sensorId":"gnss2","$source":"b","fromBow":null,"fromCenter":-1}"#)))
        #expect(sensors.map { $0["sensorId"]?.string } == ["gnss2", "gnss1", "gnss3"])
    }

    @Test func offersSourcesThatReportAPositionAndQuietOnesAlreadySetUp() throws {
        #expect(Antennas.sources(reporting: ["n2k.115", "n2k.3"], in: settings) == ["n2k.115", "n2k.3", "serial.GP"])
    }

    @Test func offersOnlyWhatIsSetUpWhenNothingReports() {
        #expect(Antennas.sources(reporting: [], in: settings) == ["n2k.115", "serial.GP"])
    }

    @Test func leavesOutThePositionsThatSignalKCorrected() throws {
        #expect(Antennas.sources(reporting: ["gnss1.ccrp", "n2k.115"], in: settings) == ["n2k.115", "serial.GP"])
        // One that an antenna already has stays, or the form would say that it isn't listed.
        let saved = try JSON.parse(#"{"correction":"both","sensors":[{"sensorId":"gnss2","$source":"gnss1.ccrp"}]}"#)
        #expect(Antennas.sources(reporting: ["gnss1.ccrp", "gnss2.ccrp", "n2k.115"], in: saved) == ["gnss1.ccrp", "n2k.115"])
    }

    @Test func readsOnlyAListOfSources() throws {
        #expect(Antennas.reporting(try JSON.parse(#"["n2k.115","serial.GP"]"#)) == ["n2k.115", "serial.GP"])
        #expect(Antennas.reporting(.array([])) == [])
        for other in ["{}", #"{"error":"upstream unavailable"}"#, "null", #""<!doctype html>""#, "[1]", #"["n2k.115",null]"#] {
            #expect(Antennas.reporting(try JSON.parse(other)) == nil, "\(other)")
        }
    }

    @Test func drawsTheListUnderItsOwnHeading() throws {
        let values = form.filled(file.values(from: settings))
        #expect(form.groups(for: values).map(\.title) == [nil, "Antennas"])
        guard case .list(let item) = try list(values).kind else {
            Issue.record("It isn’t a list")
            return
        }
        #expect(item.groups(for: .object([:])).flatMap(\.fields).map(\.title) == ["Source", "From the bow (m)", "Side", "From the centerline (m)"])
    }

    /// The same cases as in android/core/src/test/kotlin/io/openwaters/signalk/core/AntennasTest.kt, so that both apps call
    /// an item the same.
    @Test func namesAnItem() throws {
        let sensors = SchemaForm(schema: try JSON.parse("""
        {"properties":{"sensors":{"type":"array","items":{"type":"object","title":"Sensor","properties":{
            "place":{"type":"string"},"label":{"type":"string"},"note":{"type":"string"},"side":{"type":"string","default":"starboard"},
            "unit":{"type":"string","oneOf":[{"const":"c","title":"Celsius"},{"const":"f","title":"Fahrenheit"}]},"mode":{"type":"string","enum":["auto","manual"]},
            "pin":{"type":"string","format":"password"},"wifiToken":{"type":"string"},"depth":{"type":"number"}}}}}}
        """))
        let cases = try #require(try JSON.parse("""
        [
            ["sensors", 0, {"place":"Bow","label":"Fridge"}, "Fridge"],
            ["sensors", 0, {"place":"Bow"}, "Bow"],
            ["sensors", 0, {"note":"Old","place":"Bow"}, "Old"],
            ["sensors", 0, {"label":" ","place":"Bow"}, "Bow"],
            ["sensors", 0, {"side":"port"}, "port"],
            ["sensors", 1, {"side":"starboard"}, "Sensor 2"],
            ["sensors", 0, {"unit":"f"}, "Sensor 1"],
            ["sensors", 1, {"mode":"manual"}, "Sensor 2"],
            ["sensors", 0, {"mode":"manual","unit":"f","place":"Bow"}, "Bow"],
            ["sensors", 2, {"pin":"1234","wifiToken":"abc"}, "Sensor 3"],
            ["sensors", 0, {"depth":"4x"}, "Sensor 1"],
            ["sensors", 0, {"other":"Bow"}, "Sensor 1"],
            ["sensors", 0, {}, "Sensor 1"],
            ["antennas", 0, {"side":"starboard"}, "Antenna 1"],
            ["antennas", 0, {"side":"port"}, "Antenna 1"],
            ["antennas", 1, {"id":"gnss1","source":"n2k.115","side":"port"}, "n2k.115"],
            ["antennas", 0, {"source":"n2k.115"}, "n2k.115"]
        ]
        """).array)
        for test in cases {
            let parts = try #require(test.array)
            let (name, place) = (try #require(parts[0].string), Int(try #require(parts[1].number)))
            let of = name == "antennas" ? form : sensors
            let values = JSON.object([name: .array(Array(repeating: parts[2], count: place + 1))])
            let field = try #require(of.groups(for: values).flatMap(\.fields).first { $0.id == ".\(name)" })
            #expect(of.items(of: field, in: values)[place].name == parts[3].string, "\(test.text)")
        }
    }

    @Test func addsOneWithItsDefaultsAndTakesItOutAgain() throws {
        let start = form.filled(file.values(from: settings))
        let more = form.adding(to: try list(start), in: start)
        #expect(more["antennas"]?.array?.last == .object(["side": "starboard"]))
        #expect(!more.isSame(as: start))
        #expect(form.removing(2, of: try list(more), from: more, errors: [:]).values.isSame(as: start))
    }

    @Test func aListStartsEmpty() {
        #expect(form.filled(.object([:]))["antennas"] == .array([]))
    }

    @Test func asksForASourceAndKeepsWhatIsWrongWithTheRightOne() throws {
        var values = form.adding(to: try list(.null), in: form.filled(file.values(from: settings)))
        values = values.replacing(1, of: ["antennas"], with: .object(["source": "serial.GP", "fromBow": .number(-1)]))
        let errors = form.errors(in: values)
        #expect(errors == [".antennas.1.fromBow": "Must be >= 0", ".antennas.2.source": "Choose a source"])
        let list = try list(values)
        #expect(list.errors(at: 2, in: errors) == [".source": "Choose a source"])
        let first = try #require(form.firstWrong(in: values, errors: errors))
        #expect(first.title == "serial.GP, From the bow (m)" && first.error == "Must be >= 0")
        #expect(first.row == form.items(of: list, in: values)[1].id)

        let ids = form.items(of: list, in: values).map(\.id)
        let left = form.removing(0, of: list, from: values, errors: errors)
        #expect(left.errors == [".antennas.0.fromBow": "Must be >= 0", ".antennas.1.source": "Choose a source"])
        #expect(form.items(of: list, in: left.values).map(\.id) == Array(ids.dropFirst()))
    }

    /// An empty form would save as no antennas.
    @Test(arguments: [
        #"{"error":"upstream unavailable"}"#, #"{"correction":"replace","sensors":null}"#, #"{"correction":"replace","sensors":{}}"#,
        #"{"correction":"replace"}"#, #"{"sensors":[]}"#, #"{"correction":null,"sensors":[]}"#, "[]"
    ]) func refusesAnAnswerAboutSomethingElse(_ answer: String) throws {
        #expect(!file.isAnswer(try JSON.parse(answer)))
    }

    @Test func takesAnAnswerWithoutAntennas() throws {
        #expect(file.isAnswer(settings))
        #expect(file.isAnswer(try JSON.parse(#"{"correction":"off","sensors":[]}"#)))
    }

    /// An empty Side would save as starboard, and an empty Reported position as off.
    @Test func aChoiceWithADefaultCannotBeEmptied() throws {
        let values = form.filled(file.values(from: settings))
        let correction = try #require(form.groups(for: values).flatMap(\.fields).first { $0.id == ".correction" })
        #expect(!correction.canBeEmpty)
        guard case .list(let item) = try list(values).kind else {
            Issue.record("It isn’t a list")
            return
        }
        #expect(item.groups(for: .object([:])).flatMap(\.fields).filter(\.canBeEmpty).map(\.id) == [".fromBow", ".fromCenter"])
        let boat = SchemaForm(SettingsFile.all["boat"]!, for: .object([:])).groups(for: .object([:])).flatMap(\.fields)
        let choices = boat.filter { if case .choice = $0.kind { true } else { false } }
        #expect(choices.count == 2 && choices.allSatisfy(\.canBeEmpty))
    }

    @Test(arguments: [
        #"{"type":"array","items":{"type":"object","properties":{"a":{"type":"string"}}}}"#,
        #"{"type":"array","items":{"properties":{"a":{"type":"string","description":"Some"}}}}"#,
        #"{"type":"array","title":"Ports","default":[{"a":"b"}],"items":{"type":"object","title":"Port","required":["a"],"properties":{"a":{"type":"string","minLength":2}}}}"#,
        #"{"type":"array","items":{"type":"object","properties":{"a":{"type":"object","title":"Log","properties":{"b":{"type":"integer","minimum":1}}}}}}"#,
        #"{"type":"array","items":{"type":"object","properties":{"a":{"enum":["x",1,true]},"b":{"oneOf":[{"const":1,"title":"One"}]},"c":{"type":"string","enum":[]}}}}"#
    ]) func drawsAListOfGroupsOfSettings(_ schema: String) throws {
        let form = SchemaForm(schema: .object(["type": "object", "properties": .object(["list": try JSON.parse(schema)])]))
        #expect(form.groups(for: .object([:])).flatMap(\.fields).map(\.isList) == [true])
    }

    @Test func aListStartsWithItsDefault() throws {
        let form = SchemaForm(
            schema: try JSON.parse(
                #"{"properties":{"list":{"type":"array","default":[{"a":"b"}],"items":{"type":"object","properties":{"a":{"type":"string"},"c":{"type":"number","default":2}}}}}}"#))
        #expect(form.filled(.object([:])).isSame(as: try JSON.parse(#"{"list":[{"a":"b","c":2}]}"#)))
        #expect(form.filled(.object(["list": .array([])])).isSame(as: .object(["list": .array([])])))
    }

    /// The first three are lists that Android draws.
    @Test(arguments: [
        #"{"type":"array","items":{"type":"string"}}"#,
        #"{"type":"array","description":"Some","items":{"type":"object","properties":{"a":{"type":"string"}}}}"#,
        #"{"type":"array","items":{"type":"object","description":"Some","properties":{"a":{"type":"string"}}}}"#,
        #"{"type":"array","items":{"type":"object","properties":{"a":{"type":"object","properties":{}}}}}"#,
        #"{"type":"array","items":{"type":"object","properties":{"a":{"type":"object","required":["b"],"properties":{"b":{"type":"string"}}}}}}"#,
        #"{"type":"array","items":{"type":"object","required":["a"],"properties":{"a":{"type":"object","properties":{"b":{"type":"string"}}}}}}"#,
        #"{"type":"array","items":{"type":"object","properties":{"a":{"type":"array","items":{"type":"string"}}}}}"#,
        #"{"type":"array","items":{"type":"object","properties":{"a":{"type":"string","format":"uri"}}}}"#,
        #"{"type":"array","items":{"type":"object","properties":{"a":{"type":"number","multipleOf":5}}}}"#,
        #"{"type":"array","items":{"type":"object","properties":{"a":{"type":"integer","enum":["x"]}}}}"#,
        #"{"type":"array","items":{"type":"object","properties":{"a":{"enum":["x","x"]}}}}"#,
        #"{"type":"array","minItems":1,"items":{"type":"object","properties":{"a":{"type":"string"}}}}"#,
        #"{"type":"array","default":"a","items":{"type":"object","properties":{"a":{"type":"string"}}}}"#,
        #"{"type":"array","items":{"type":"object","additionalProperties":false,"properties":{"a":{"type":"string"}}}}"#
    ]) func drawsNoOtherList(_ schema: String) throws {
        let form = SchemaForm(schema: .object(["type": "object", "properties": .object(["list": try JSON.parse(schema)])]))
        #expect(form.groups(for: .object([:])).isEmpty)
    }
}
