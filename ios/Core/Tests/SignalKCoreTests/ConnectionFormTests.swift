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

    /// It is sent as a new one, without what only says where it was found.
    @Test func oneThatWasFoundIsAddedAsTheFormHasIt() throws {
        let found = try connection(#"{"id":"ws-boat.local.:3000 (10.0.0.5)","type":"SignalK","enabled":false,"isNew":true,"wasDiscovered":true,"options":{"type":"ws","host":"boat.local.","port":3000,"address":"10.0.0.5","providerId":"x"}}"#)
        let form = ConnectionForm(), start = form.filled(ConnectionForm.values(ofFound: found, beside: ["boat"]))
        #expect(form.schemaForm(for: start).errors(in: start).isEmpty)
        let body = form.body(for: start)
        #expect(body["id"] == "boat-2" && body["enabled"] == false && body["originalId"] == nil && body["wasDiscovered"] == nil)
        #expect(body["options"]?["host"] == "boat.local." && body["options"]?["address"] == nil && body["options"]?["providerId"] == nil)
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

    @Test func aTypeTheTableDoesntHaveComesBackAsItWas() throws {
        let form = ConnectionForm(try connection(#"{"id":"x","type":"Execute","enabled":true,"logging":false,"options":{"command":"ls","dataType":"NMEA0183"}}"#))
        let playback = form.updated(form.start, to: ConnectionForm.withoutEmpty(form.start).writing("FileStream", at: ["type"]))
        let back = form.updated(playback, to: ConnectionForm.withoutEmpty(playback).writing("Execute", at: ["type"]))
        #expect(form.schemaForm(for: back).errors(in: back).isEmpty)
        #expect(same(form.body(for: back)["options"], form.connection.map { .object($0.options) }))
    }

    /// An address that was left out isn't one that someone emptied, also once the connection has changed elsewhere.
    @Test func aSettingLeftOutGetsADefaultAgain() throws {
        let old = try connection(#"{"id":"x","type":"NMEA0183","enabled":true,"logging":false,"options":{"type":"gpsd","host":"localhost","port":2947}}"#)
        let form = ConnectionForm(old)
        let tcp = form.updated(form.start, to: form.start.writing("tcp", at: ["kind"]))
        #expect(tcp["host"] == nil)
        let moved = ConnectionForm.moved(tcp, from: old, to: old.enabled(false))
        #expect(moved["host"] == nil)
        #expect(form.updated(moved, to: moved.writing("gpsd", at: ["kind"]))["host"] == "localhost")
    }

    /// An address that was typed is no change to a connection that someone else made a serial one. A name still is.
    @Test func dropsWhatAnotherWayOfConnectingDoesNotShow() throws {
        let old = try connection(#"{"id":"x","type":"NMEA0183","options":{"type":"tcp","host":"a","port":10110}}"#)
        let new = try connection(#"{"id":"x","type":"NMEA0183","options":{"type":"serial","device":"b","baudrate":4800}}"#)
        let edited = ConnectionForm(old).start.writing("c", at: ["host"]), now = ConnectionForm(new).start
        #expect(ConnectionForm.moved(edited, from: old, to: new) == now)
        #expect(ConnectionForm.moved(edited.writing("y", at: ["id"]), from: old, to: new) == now.writing("y", at: ["id"]))
        // A way that was chosen here stays, with what was entered for it.
        let chosen = ConnectionForm(old).choose("kind", "udp", in: ConnectionForm(old).start).writing(.number(2000), at: ["port"])
        let moved = ConnectionForm.moved(chosen, from: old, to: new)
        #expect(moved["kind"] == "udp" && moved["port"] == .number(2000))
    }

    /// Hundreds of digits are more than a number holds.
    @Test(arguments: [("NMEA0183", "tcp", "port"), ("SignalK", "serial", "baudrate")]) func refusesANumberTooLargeToBeOne(_ type: String, _ way: String, _ name: String) throws {
        let digits = String(repeating: "9", count: 400)
        let form = ConnectionForm(try connection(#"{"id":"x","type":"\#(type)","options":{"type":"\#(way)","host":"a","device":"b","\#(name)":"\#(digits)"}}"#))
        let start = form.start
        #expect(start[name] == .string(digits))
        #expect(form.schemaForm(for: start).errors(in: start) == [".\(name)": "Must be integer"])
        let body = form.body(for: start)
        #expect(try JSON.parse(body.text) == body)
        #expect(body["options"]?[name] == .string(digits))
    }

    @Test func aMenuWithADefaultCantBeTakenBack() {
        let values = object(["type": "SignalK", "kind": "ws"])
        let field = ConnectionForm().schemaForm(for: values).groups(for: values).flatMap(\.fields).first { $0.id == ".selfHandling" }
        #expect(field?.isRequired == false && field?.canBeEmpty == false)
    }

    @Test func keepsWhatSomeoneEnteredWhenTheConnectionChanges() throws {
        let old = try connection(Self.server)
        let new = try connection(#"{"id":"other","type":"SignalK","enabled":false,"logging":true,"options":{"type":"ws","host":"b","port":3000,"token":"abc"}}"#)
        let typed = ConnectionForm(old).start.writing("c", at: ["host"]).writing(.null, at: ["port"])
        let moved = ConnectionForm.moved(typed, from: old, to: new)
        #expect(moved["host"] == "c" && moved["port"] == .null)
        #expect(moved["token"] == "abc" && moved["logging"] == true && moved["enabled"] == false)
        #expect(ConnectionForm.moved(ConnectionForm(old).start, from: old, to: new) == ConnectionForm(new).start)
    }

    @Test func onlyAnotherServerThatCanBeAskedLacksAccess() throws {
        func lacks(_ options: String, type: String = "SignalK") throws -> Bool {
            try connection(#"{"id":"a","type":"\#(type)","options":\#(options)}"#).lacksAccess
        }
        #expect(try lacks(#"{"type":"ws","host":"a","port":3000}"#))
        #expect(try lacks(#"{"type":"wss","host":"a","port":"3443","token":""}"#))
        #expect(try !lacks(#"{"type":"ws","host":"a","port":3000,"token":"abc"}"#))
        #expect(try !lacks(#"{"type":"ws","port":3000}"#))
        #expect(try !lacks(#"{"type":"tcp","host":"a","port":8375}"#))
        #expect(try !lacks(#"{"type":"ws","host":"a","port":3000}"#, type: "NMEA0183"))
    }

    /// The page draws the token's field for whatever `sendsToken` says. A save sends a token then, and never otherwise.
    @Test(arguments: ["ws", "wss", "tcp", "udp", "serial"]) func aTokenThatIsSentIsShownAndCanBeCleared(_ way: String) throws {
        let form = ConnectionForm(try connection(#"{"id":"x","type":"SignalK","options":{"type":"ws","host":"a","port":3000,"token":"abc"}}"#))
        let edited = form.choose("kind", way, in: form.start).writing("b", at: ["host"])
        #expect(ConnectionForm.sendsToken(edited) == (form.body(for: edited)["options"]?["token"] != nil))
        guard ConnectionForm.sendsToken(edited) else { return }
        // Another address keeps it, in sight.
        #expect(edited["token"] == "abc" && form.body(for: edited)["options"]?["token"] == "abc")
        let cleared = form.updated(edited, to: ConnectionForm.withoutEmpty(edited).writing(nil, at: ["token"]))
        #expect(cleared["host"] == "b" && form.body(for: cleared)["options"]?["token"] == "")
    }

    /// Another Signal K server and its token, and a gateway and its password.
    private static let withSecrets = [("SignalK", "ws", "token"), ("SignalK", "wss", "token"), ("NMEA2000", "maretron-ipg-canboatjs", "password")]

    private func server(_ about: (type: String, way: String, secret: String), _ host: String, _ port: Int, _ secret: String) throws -> BoatConnection {
        try connection(#"{"id":"x","type":"\#(about.type)","options":{"type":"\#(about.way)","host":"\#(host)","port":\#(port),"\#(about.secret)":"\#(secret)"}}"#)
    }

    /// A secret and an address that two people changed don't belong together.
    @Test(arguments: withSecrets) func aSecretDoesNotGoToAServerItWasNotSeenWith(_ type: String, _ way: String, _ secret: String) throws {
        func has(_ host: String, _ port: Int, _ value: String) throws -> BoatConnection { try server((type, way, secret), host, port, value) }
        func gives(_ name: String, _ value: JSON, from old: BoatConnection, to new: BoatConnection) -> Bool {
            let entered = ConnectionForm(old).start.writing(value, at: [name])
            return ConnectionForm.givesSecretAway(entered, moved: ConnectionForm.moved(entered, from: old, to: new), to: new)
        }
        #expect(try gives("host", "b", from: has("a", 1, ""), to: has("a", 1, "abc")))
        #expect(try gives("host", "b", from: has("a", 1, "abc"), to: has("a", 1, "xyz")), "One that was replaced")
        #expect(try gives("port", .number(2), from: has("a", 1, "abc"), to: has("a", 1, "xyz")))
        #expect(try gives(secret, "abc", from: has("a", 1, ""), to: has("b", 1, "")))
        #expect(try gives(secret, "abc", from: has("a", 1, ""), to: has("a", 2, "")), "Only the port is another")
        #expect(try !gives("host", "b", from: has("a", 1, "abc"), to: has("a", 1, "abc")))
        #expect(try !gives(secret, .null, from: has("a", 1, "abc"), to: has("b", 1, "abc")))
        #expect(try !gives(secret, "", from: has("a", 1, "abc"), to: has("b", 1, "abc")), "Empty text is none")
        #expect(try !gives("id", "y", from: has("a", 1, ""), to: has("b", 1, "abc")))
    }

    /// Without encryption, or with any certificate, others can read it on the way.
    @Test func aTokenDoesNotGoLessSafelyThanItWasSeenTo() throws {
        func has(_ token: String, _ more: String = "") throws -> BoatConnection {
            try connection(#"{"id":"x","type":"SignalK","options":{"type":"wss","host":"a","port":1,"token":"\#(token)"\#(more)}}"#)
        }
        func gives(_ change: (ConnectionForm) -> JSON, from old: BoatConnection, to new: BoatConnection) -> Bool {
            let entered = change(ConnectionForm(old))
            return ConnectionForm.givesSecretAway(entered, moved: ConnectionForm.moved(entered, from: old, to: new), to: new)
        }
        func toPlain(_ form: ConnectionForm) -> JSON { form.choose("kind", "ws", in: form.start) }
        func toAny(_ form: ConnectionForm) -> JSON { form.start.writing(true, at: ["selfsignedcert"]) }
        func renamed(_ form: ConnectionForm) -> JSON { form.start.writing("y", at: ["id"]) }
        #expect(try gives(toPlain, from: has(""), to: has("abc")))
        #expect(try gives(toPlain, from: has("abc"), to: has("xyz")))
        #expect(try gives(toAny, from: has(""), to: has("abc")))
        func withToken(_ form: ConnectionForm) -> JSON { form.start.writing("abc", at: ["token"]) }
        let plain = try connection(#"{"id":"x","type":"SignalK","options":{"type":"ws","host":"a","port":1,"token":""}}"#)
        #expect(try gives(withToken, from: has(""), to: plain))
        #expect(try gives(withToken, from: has(""), to: has("", #","selfsignedcert":true"#)))
        // One that the form showed goes the way that was chosen with it in sight.
        #expect(try !gives(toPlain, from: has("abc"), to: has("abc")))
        #expect(try !gives(toAny, from: has("abc"), to: has("abc")))
        #expect(try !gives(renamed, from: has(""), to: has("abc", #","selfsignedcert":true"#)))
        #expect(try !gives({ $0.start.writing(false, at: ["selfsignedcert"]) }, from: has(""), to: has("abc")), "Off is as good as never set")
    }

    /// Dots look the same whatever they hide, so after a refusal it has to be entered again.
    @Test(arguments: withSecrets) func aSecretIsEmptiedAfterARefusal(_ type: String, _ way: String, _ secret: String) throws {
        func has(_ host: String, _ port: Int, _ value: String) throws -> BoatConnection { try server((type, way, secret), host, port, value) }
        func sent(_ entry: ConnectionEntry) -> JSON? { entry.form.body(for: entry.values)["options"] }
        var replaced = ConnectionEntry()
        replaced.follow(try has("a", 1, "abc"))
        replaced.values = replaced.values.writing("b", at: ["host"])
        replaced.move(to: try has("a", 1, "xyz"))
        #expect(replaced.values["host"] == "b" && sent(replaced)?["host"] == "b" && sent(replaced)?[secret] == "")

        var typed = ConnectionEntry()
        typed.follow(try has("a", 1, ""))
        typed.values = typed.values.writing("abc", at: [secret])
        typed.move(to: try has("a", 2, ""))
        #expect(sent(typed)?["port"] == .number(2) && sent(typed)?[secret] ?? "" == "")
        #expect(!typed.isChanged)

        // One that goes where it was seen to go stays.
        var renamed = ConnectionEntry()
        renamed.follow(try has("a", 1, "abc"))
        renamed.values = renamed.values.writing("y", at: ["id"])
        renamed.move(to: try has("b", 1, "xyz"))
        #expect(renamed.values["id"] == "y" && sent(renamed)?["host"] == "b" && sent(renamed)?[secret] == "xyz")
    }

    /// What it started from is what a save checks against.
    @Test func aFormWithChangesDoesNotFollowTheServer() throws {
        let about = ("SignalK", "ws", "token")
        let old = try server(about, "a", 1, "abc"), new = try server(about, "b", 1, "abc")
        var entry = ConnectionEntry()
        entry.follow(old)
        entry.values = entry.values.writing("y", at: ["id"])
        entry.follow(new)
        #expect(entry.connection == old && entry.values["host"] == "a")
        entry.values = entry.start
        entry.follow(new)
        #expect(entry.connection == new && entry.values["host"] == "b" && !entry.isChanged)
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

/// Every answer here is what `new RegExp(pattern, 'u').test(text)` gives. Android's JavaScriptPatternTest has the same.
struct JavaScriptPatternTests {
    private func check(_ pattern: String, takes: [String], refuses: [String], sourceLocation: SourceLocation = #_sourceLocation) {
        #expect((takes + refuses).filter { JavaScriptPattern.matches(pattern, $0) } == takes, "\(pattern)", sourceLocation: sourceLocation)
        #expect(throws: Never.self, sourceLocation: sourceLocation) { try NSRegularExpression(pattern: JavaScriptPattern.translated(pattern)) }
    }

    @Test func theEndIsTheEndOfTheText() { check("^a$", takes: ["a"], refuses: ["a\n", "a\r\n", "a\u{85}", "a\u{2028}"]) }

    @Test func aDollarThatIsWrittenOutOrInBracketsIsADollar() {
        check(#"^a\$$"#, takes: ["a$"], refuses: ["a"])
        check("^[$]$", takes: ["$"], refuses: ["a", ""])
    }

    @Test func whiteSpaceIsWhatUnicodeSays() {
        let spaces = [" ", "\t", "\u{B}", "\u{A0}", "\u{1680}", "\u{2003}", "\u{2028}", "\u{202F}", "\u{3000}", "\u{FEFF}"]
        let others = ["\u{85}", "\u{200B}", "\u{180E}", "a"]
        check(#"^\s$"#, takes: spaces, refuses: others)
        check(#"^[x\s]$"#, takes: spaces, refuses: others)
        check(#"^\S$"#, takes: others, refuses: spaces)
        check(#"^[^\s]$"#, takes: others, refuses: spaces)
        check(#"^[^\S]$"#, takes: spaces, refuses: others)
    }

    @Test func digitsAndLettersAreTheOnesOfAscii() {
        check(#"^\d$"#, takes: ["7"], refuses: ["٧", "a"])
        check(#"^[\D]$"#, takes: ["٧", "a"], refuses: ["7"])
        check(#"^\w$"#, takes: ["a", "_", "7"], refuses: ["é", "-"])
        check(#"^\W$"#, takes: ["é", "-"], refuses: ["a"])
        check(#"\bb"#, takes: ["éb", "a b"], refuses: ["ab"])
        check(#"\Bb"#, takes: ["ab"], refuses: ["éb"])
    }

    @Test func aDotIsAnythingButTheEndOfALine() { check("^.$", takes: ["a", "\u{85}", "😀"], refuses: ["\n", "\r", "\u{2028}", "\u{2029}"]) }

    @Test func bracketsHoldWhatIsInThem() {
        check("^[a&&b]$", takes: ["a", "&", "b"], refuses: ["c"])
        check("^[[a]$", takes: ["[", "a"], refuses: ["b"])
        check(#"^[\]a]$"#, takes: ["]", "a"], refuses: ["b"])
        check("a[]", takes: [], refuses: ["a", "a]"])
        check("^[^]$", takes: ["\n", "😀"], refuses: [""])
    }

    @Test func readsACharacterByItsNumber() {
        check(#"^\u{1F600}$"#, takes: ["😀"], refuses: ["u"])
        check(#"^[\u0041\0]$"#, takes: ["A", "\0"], refuses: ["0"])
    }
}
