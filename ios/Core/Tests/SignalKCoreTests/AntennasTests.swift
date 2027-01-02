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
        #expect(Antennas.reporting(try JSON.parse(#"{"$source":"a.1","values":{"a.1":{},"b.2":{}}}"#)) == ["a.1", "b.2", "a.1"])
        #expect(Antennas.reporting(try JSON.parse(#"{"$source":"a.1","value":{}}"#)) == ["a.1"])
        #expect(Antennas.reporting(.null).isEmpty)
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

    @Test func namesEachByItsSourceOrANumber() throws {
        let values = form.adding(to: try list(.null), in: form.filled(file.values(from: settings)))
        #expect(form.items(of: try list(values), in: values).map(\.name) == ["n2k.115", "serial.GP", "Antenna 3"])
        // The side someone chose is no name for it.
        let port = values.replacing(2, of: ["antennas"], with: .object(["side": "port"]))
        #expect(form.items(of: try list(port), in: port).last?.name == "Antenna 3")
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
        #"{"type":"array","items":{"type":"string"}}"#,
        #"{"type":"array","items":{"type":"object","properties":{"a":{"type":"object","properties":{}}}}}"#,
        #"{"type":"array","items":{"type":"object","properties":{"a":{"type":"array","items":{"type":"string"}}}}}"#,
        #"{"type":"array","minItems":1,"items":{"type":"object","properties":{"a":{"type":"string"}}}}"#,
        #"{"type":"array","description":"Some","items":{"type":"object","properties":{"a":{"type":"string"}}}}"#,
        #"{"type":"array","default":[],"items":{"type":"object","properties":{"a":{"type":"string"}}}}"#,
        #"{"type":"array","items":{"properties":{"a":{"type":"string"}}}}"#,
        #"{"type":"array","items":{"type":"object","additionalProperties":false,"properties":{"a":{"type":"string"}}}}"#
    ]) func drawsNoOtherList(_ schema: String) throws {
        let form = SchemaForm(schema: .object(["type": "object", "properties": .object(["list": try JSON.parse(schema)])]))
        #expect(form.groups(for: .object([:])).isEmpty)
    }
}
