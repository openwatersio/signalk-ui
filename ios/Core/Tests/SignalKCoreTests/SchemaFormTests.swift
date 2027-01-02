import Foundation
import Testing

@testable import SignalKCore

/// A form made from a schema: what it draws, fills in and refuses.
struct SchemaFormTests {
    private func open(_ name: String, _ loaded: String) throws -> (SchemaForm, JSON) {
        let file = try #require(SettingsFile.all[name])
        let loaded = try JSON.parse(loaded)
        return (SchemaForm(file, for: loaded), file.values(from: loaded))
    }

    @Test func drawsGroupsInTheFilesOrder() throws {
        let (form, values) = try open("timeouts", #"{"staleness":{"defaultTimeout":"45"},"pruneContextsMinutes":60}"#)
        let groups = form.groups(for: values)
        #expect(groups.map(\.title) == [nil, "Other vessels"])
        #expect(groups[0].fields.map(\.title) == ["Clear values that stop arriving", "Time out everything", "Timeout (seconds)"])
        #expect(groups[0].fields.map(\.kind) == [.toggle, .toggle, .number(isWhole: false)])
        #expect(groups[1].fields.map(\.id) == [".otherBoats.pruneContextsMinutes"])
        #expect(groups[1].fields[0].kind == .number(isWhole: true))
    }

    @Test func fillsInDefaultsOnlyWhereNothingIsSaved() throws {
        let (form, values) = try open("timeouts", #"{"staleness":{}}"#)
        #expect(form.filled(values) == (try JSON.parse(#"{"useDefaultTimeouts":true}"#)))
        let (same, saved) = try open("timeouts", #"{"staleness":{"useDefaultTimeouts":false}}"#)
        #expect(same.filled(saved) == saved)
    }

    @Test func leavesAChoiceNobodyMadeEmpty() throws {
        let (form, values) = try open("boat", #"{"name":"Tern"}"#)
        #expect(form.filled(values) == values)
        #expect(form.errors(in: values).isEmpty)
    }

    @Test func saysWhatIsWrongInTheWebsWords() throws {
        let (form, _) = try open("timeouts", #"{"staleness":{}}"#)
        let wrong = try JSON.parse(#"{"defaultTimeout":86401,"otherBoats":{"pruneContextsMinutes":0.5}}"#)
        #expect(form.errors(in: wrong) == [".defaultTimeout": "Must be <= 86400", ".otherBoats.pruneContextsMinutes": "Must be integer"])
        #expect(form.errors(in: try JSON.parse(#"{"defaultTimeout":-1}"#)) == [".defaultTimeout": "Must be >= 0"])
        #expect(form.errors(in: try JSON.parse(#"{"defaultTimeout":"4x"}"#)) == [".defaultTimeout": "Must be number"])

        let (boat, _) = try open("boat", "{}")
        #expect(boat.errors(in: try JSON.parse(#"{"mmsi":"12","length":0}"#)) == [".mmsi": "Use nine digits", ".length": "Must be > 0"])
        #expect(boat.errors(in: try JSON.parse(#"{"mmsi":"123456789","hullType":"raft"}"#)) == [".hullType": SchemaForm.notListed])
    }

    @Test func showsWhatAChoiceBringsUp() throws {
        let (form, values) = try open("data-logs", #"{"keepMostRecentLogsOnly":true,"logCountToKeep":24,"options":{}}"#)
        let shown = { (values: JSON) in form.groups(for: values).flatMap(\.fields).map(\.id) }
        #expect(shown(values).contains(".logCountToKeep"))
        #expect(!shown(values.writing(false, at: ["keepMostRecentLogsOnly"])).contains(".logCountToKeep"))
    }

    @Test func aFormSomeonePutBackEqualsWhatItStartedAs() throws {
        let start = try JSON.parse(#"{"a":1}"#)
        #expect(start.writing(.number(5), at: ["group", "b"]).writing(nil, at: ["group", "b"]) == start)
    }

    @Test func puttingAValueBackIsNoChange() throws {
        let start = try JSON.parse(#"{"name":"Wren","mmsi":"123456789"}"#)
        let again = start.writing(nil, at: ["name"]).writing("Wren", at: ["name"])
        #expect(again != start && again.isSame(as: start))
        #expect(!again.isSame(as: start.writing("Tern", at: ["name"])))
    }

    @Test func countsALengthAsTheWebDoes() throws {
        let form = SchemaForm(schema: try JSON.parse(#"{"type":"object","properties":{"a":{"type":"string","maxLength":1}}}"#))
        #expect(form.errors(in: try JSON.parse(#"{"a":"e\u0301"}"#)) == [".a": "Must NOT have more than 1 characters"])
        #expect(form.errors(in: try JSON.parse(#"{"a":"😀"}"#)).isEmpty)
    }

    @Test func readsWhatSomeoneTypesForANumber() {
        #expect(JSON.entered(number: " 12,5 ") == .number(12.5))
        #expect(JSON.entered(number: "") == nil)
        #expect(JSON.entered(number: "4x") == .string("4x"))
        #expect(JSON.number(36).entry == "36")
        #expect(JSON.entered(number: "0x10") == .string("0x10") && JSON.entered(number: "nan") == .string("nan"))
        #expect(JSON.entered(number: "-1.5e2") == .number(-150))
    }
}
