import Foundation
import Testing

@testable import SignalKCore

/// The web's cases for the form of a connection, run against the same table the app reads, and what they don't cover.
struct ConnectionFormTests {
    private static let file = "connections/cases"

    private func form(_ c: Case) throws -> ConnectionForm {
        ConnectionForm(try c["connection"].map { try #require(BoatConnection($0)) }, ports: c["ports"]?.array?.compactMap(\.string) ?? [], hasCanboat: c["hasCanboat"]?.bool ?? false)
    }

    private func fields(_ c: Case) throws -> [SchemaForm.Field] {
        try form(c).schemaForm(for: object(["type": c["type"], "kind": c["kind"]])).groups(for: .object([:])).flatMap(\.fields)
    }

    /// The titles that each list of choices, from a case, goes by.
    private func choices(_ kind: SchemaForm.Kind?) -> JSON? {
        guard case .choice(let choices) = kind else { return nil }
        return .array(choices.map { object(["const": $0.value, "title": .string($0.title)]) })
    }

    @Test func runsEveryList() {
        #expect(Set(Case.contract(Self.file).object!.keys) == ["about", "choices", "fields", "errors", "toForm", "toServer", "choose", "found", "notAdded", "describeFound"])
    }

    /// Nothing else would say that what was generated isn't what the cases are for.
    @Test func readsTheWebsTable() throws { #expect(try JSON.parse(connectionKinds) == Case.contract("connections/kinds")) }

    @Test(arguments: Case.all(file, "choices")) func offers(_ c: Case) throws {
        let field = try fields(c).first { $0.path == [c.string("setting")] }
        #expect(same(choices(field?.kind), c.expected))
    }

    @Test(arguments: Case.all(file, "fields")) func shows(_ c: Case) throws {
        let fields = try fields(c)
        #expect(fields.map { $0.path[0] } == c.expected["shows"]?.array?.compactMap(\.string))
        #expect(fields.filter(\.isRequired).map { $0.path[0] } == c.expected["required"]?.array?.compactMap(\.string))
        var defaults = JSON.Object(), suggestions = JSON.Object()
        for field in fields where !["type", "kind"].contains(field.path[0]) {
            defaults[field.path[0]] = field.schema["default"]
            if !field.suggestions.isEmpty { suggestions[field.path[0]] = .array(field.suggestions.map(JSON.string)) }
        }
        #expect(same(.object(defaults), c.expected["defaults"]))
        #expect(same(.object(suggestions), c.expected["suggestions"] ?? .object([:])))
    }

    @Test(arguments: Case.all(file, "errors")) func refuses(_ c: Case) throws {
        let values = try #require(c["form"])
        var errors = JSON.Object()
        for (id, words) in try form(c).schemaForm(for: values).errors(in: values) { errors[String(id.dropFirst())] = .string(words) }
        #expect(same(.object(errors), c.expected))
    }

    @Test(arguments: Case.all(file, "toForm")) func reads(_ c: Case) throws {
        #expect(same(ConnectionForm.values(of: try #require(BoatConnection(c["connection"]!))), c.expected))
    }

    @Test(arguments: Case.all(file, "toServer")) func sends(_ c: Case) throws {
        #expect(same(try form(c).body(for: c["form"]!), c.expected))
    }

    @Test(arguments: Case.all(file, "choose")) func chooses(_ c: Case) throws {
        let (menu, choice) = try #require(c["change"]?.object?.entries.first)
        let form = try form(c), values = try #require(c["values"])
        #expect(form.filled(values) == values, "What a case starts from is complete")
        #expect(same(form.choose(menu, try #require(choice.string), in: values), c.expected))
    }

    @Test(arguments: Case.all(file, "found")) func fillsInWhatWasFound(_ c: Case) throws {
        #expect(same(ConnectionForm.values(ofFound: try #require(BoatConnection(c["connection"]!)), beside: c.paths("existing")), c.expected))
    }

    private func connections(_ c: Case, _ list: String) -> [BoatConnection] { c[list]!.array!.compactMap(BoatConnection.init) }

    @Test(arguments: Case.all(file, "notAdded")) func leavesOutWhatIsThere(_ c: Case) {
        #expect(ConnectionForm.notAdded(connections(c, "found"), beside: connections(c, "existing")).map(\.id) == c.expected.array?.compactMap(\.string))
    }

    @Test(arguments: Case.all(file, "describeFound")) func describes(_ c: Case) {
        let rows = ConnectionForm.describe(connections(c, "found")).map { object(["name": .string($0.name), "line": .string($0.line)]) }
        #expect(same(.array(rows), c.expected))
    }

    // MARK: - What only the apps do

    private static let server = #"{"id":"other","type":"SignalK","enabled":true,"logging":false,"options":{"type":"ws","host":"a","port":"3000"}}"#

    private func connection(_ json: String) throws -> BoatConnection { try #require(BoatConnection(try JSON.parse(json))) }

    @Test func aNewOneStartsAsTheFirstTypeAndItsFirstWay() {
        let start = ConnectionForm().start
        #expect(start["type"] == "NMEA2000" && start["kind"] == "ngt-1-canboatjs" && start["baudrate"] == .number(115200) && start["enabled"] == true)
    }

    @Test func leavesTheSwitchToTheConnectionsPage() throws {
        let form = ConnectionForm(try connection(Self.server))
        #expect(!form.schemaForm(for: form.start, hasEnabled: false).groups(for: form.start).flatMap(\.fields).map(\.id).contains(".enabled"))
    }

    @Test func openingAConnectionAndPuttingAChangeBackChangesNothing() throws {
        let form = ConnectionForm(try connection(Self.server)), start = form.start
        #expect(form.updated(start, to: start) == start)
        let other = form.updated(start, to: start.writing("tcp", at: ["kind"]))
        #expect(other["port"] == .number(8375))
        #expect(ConnectionForm.withoutEmpty(form.updated(other, to: other.writing("ws", at: ["kind"]))).isSame(as: start))
    }

    /// The rows of a form take out what is emptied, where a case has null.
    @Test func aPortTakenOutStaysEmptyInAnotherWay() {
        let form = ConnectionForm()
        let values = form.updated(form.start, to: form.start.writing("NMEA0183", at: ["type"]))
        let tcp = form.updated(values, to: values.writing("tcp", at: ["kind"]))
        let emptied = form.updated(tcp, to: ConnectionForm.withoutEmpty(tcp).writing(nil, at: ["port"]))
        #expect(emptied["port"] == .null)
        let gpsd = form.updated(emptied, to: ConnectionForm.withoutEmpty(emptied).writing("gpsd", at: ["kind"]))
        #expect(gpsd["port"] == .null && gpsd["host"] == "localhost")
    }

    @Test func aTypeTheTableDoesntHaveHasToBeChosenAnew() throws {
        let form = ConnectionForm(try connection(#"{"id":"x","type":"Execute","enabled":true,"logging":false,"options":{"command":"ls"}}"#))
        #expect(form.schemaForm(for: form.start).errors(in: form.start) == [".type": SchemaForm.notListed])
        let next = form.updated(form.start, to: form.start.writing("NMEA0183", at: ["type"]))
        #expect(next["kind"] == "serial" && next["baudrate"] == .number(4800))
    }

    @Test func keepsWhatSomeoneEnteredWhenTheConnectionChanges() throws {
        let old = try connection(Self.server)
        let new = try connection(#"{"id":"other","type":"SignalK","enabled":false,"logging":true,"options":{"type":"ws","host":"b","port":3000,"token":"abc"}}"#)
        let typed = ConnectionForm(old).start.writing("c", at: ["host"]).writing(nil, at: ["port"])
        let moved = ConnectionForm.moved(typed, from: old, to: new)
        #expect(moved["host"] == "c" && moved["port"] == .null)
        #expect(moved["token"] == "abc" && moved["logging"] == true && moved["enabled"] == false)
        #expect(ConnectionForm.moved(ConnectionForm(old).start, from: old, to: new) == ConnectionForm(new).start)
    }

    @Test func asksOnlyTheServerThatIsSaved() throws {
        let form = ConnectionForm(try connection(Self.server)), start = form.start
        #expect(form.isSavedServer(start))
        #expect(!form.isSavedServer(start.writing("b", at: ["host"])))
        #expect(!form.isSavedServer(start.writing("wss", at: ["kind"])))
        #expect(!form.isSavedServer(start.writing(true, at: ["selfsignedcert"])))
        #expect(!ConnectionForm().isSavedServer(start))
    }

    @Test func aTokenIsASecretWithoutTheSpacesAroundIt() throws {
        let form = ConnectionForm(try connection(Self.server))
        #expect(ConnectionForm.tokenForm.groups(for: form.start).flatMap(\.fields).map(\.kind) == [.text(isSecret: true)])
        #expect(form.updated(form.start, to: form.start.writing(" abc\n", at: ["token"]))["token"] == "abc")
        #expect(form.updated(form.start, to: form.start.writing(" ", at: ["token"]))["token"] == nil)
        let taken = form.updated(form.start.writing("abc", at: ["token"]), to: form.start)
        #expect(taken["token"] == .null)
    }
}

/// What JavaScript answers, for what the system's regular expressions read another way.
struct JavaScriptPatternTests {
    @Test(arguments: [
        ("^a$", "a\n", false), ("^a$", "a", true), (#"^\$[$]$"#, "$$", true),
        (#"^\s$"#, "\u{FEFF}", true), (#"^\s$"#, "\u{85}", false), (#"^\S$"#, "\u{85}", true), (#"^[^\s]$"#, "\u{FEFF}", false), (#"^[\S]$"#, "a", true),
        (#"^\d$"#, "٣", false), (#"^\D$"#, "٣", true), (#"^\w$"#, "é", false), (#"^[\W]$"#, "é", true),
        ("^.$", "\u{85}", true), ("^.$", "\u{2028}", false), ("^[.]$", "a", false), ("^.$", "😀", true),
        ("^[[a]$", "[", true), ("^[a&&b]$", "&", true), (#"^\\s$"#, #"\s"#, true), ("^a\r$", "a\r\n", false)
    ])
    func matches(_ pattern: String, _ text: String, _ expected: Bool) {
        #expect(JavaScriptPattern.matches(pattern, text) == expected, "\(pattern)")
    }
}
