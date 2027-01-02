import Foundation

/// The form for a connection, made from the same table as the web's: src/settings/connections.ts says why each value that
/// isn't obvious is there. In its values, null is a setting that is there and empty. One that isn't there gets its default.
public struct ConnectionForm: Sendable, Equatable {
    /// The one it is for, as the server has it. A new one has none.
    public let connection: BoatConnection?
    /// The serial ports to suggest.
    public var ports: [String]
    /// Whether Signal K has canboat's programs.
    public var hasCanboat: Bool

    public init(_ connection: BoatConnection? = nil, ports: [String] = [], hasCanboat: Bool = false) {
        (self.connection, self.ports, self.hasCanboat) = (connection, ports, hasCanboat)
    }

    private static let table = ConnectionTable.shared
    private var options: JSON.Object { connection?.options ?? [:] }

    // MARK: - What it draws

    /// The form for the type and the way of connecting in the values. Choosing another makes another form.
    ///
    /// - Parameter hasEnabled: Whether it has the switch, which a connection's own page has too.
    public func schemaForm(for values: JSON, hasEnabled: Bool = true) -> SchemaForm {
        let table = Self.table
        let type = values["type"]?.string, way = values["kind"]?.string
        var id = table.common("id")
        // One made elsewhere can keep its name, whatever that is.
        if let connection, let pattern = id["pattern"]?.string, !JavaScriptPattern.matches(pattern, connection.id) {
            id["pattern"] = .string("^\(JavaScriptPattern.escaped(connection.id))$|\(pattern)")
        }
        var typeMenu = table.common("type")
        var types = table.typeTitles
        // Execute, which runs a command. Signal K only takes one from here when it was started to, and has no title for it.
        if let other = connection?.type, !other.isEmpty, table.about(other) == nil { types.append((other, other)) }
        typeMenu["oneOf"] = .array(types.map(Self.choice))
        typeMenu["default"] = table.typeTitles.first.map { .string($0.value) }

        var settings: JSON.Object = ["id": .object(id), "enabled": .object(table.common("enabled")), "logging": .object(table.common("logging")), "type": .object(typeMenu)]
        if !hasEnabled { settings["enabled"] = nil }
        var required = ["id", "type"]
        if let type, table.types[type] != nil {
            let ways = ways(of: type)
            var menu = table.common("kind")
            menu["oneOf"] = .array(ways.map(Self.choice))
            menu["default"] = ways.first.map { .string($0.value) }
            settings["kind"] = .object(menu)
            required.append("kind")
        }
        let shown = table.fields(type, way), ownDefaults = table.ownDefaults(type, way)
        let optional = Set(table.way(type, way)?["optional"]?.array?.compactMap(\.string) ?? [])
        for name in shown {
            var field = field(name)
            if let value = ownDefaults[name] { field["default"] = value }
            settings[name] = .object(field)
            if optional.contains(name), !Self.isSet(options[name]) { continue }
            if table.required.contains(name) || table.requiredWithoutDefault.contains(name) && !Self.isSet(ownDefaults[name]) { required.append(name) }
        }
        return SchemaForm(
            schema: .object(["type": "object", "required": .array(required.map(JSON.string)), "properties": .object(settings)]),
            patternWords: table.patternWords, requiredWords: table.requiredWords)
    }

    /// The ways a type can connect. One the table doesn't have, or that needs canboat, is there for the connection that uses it.
    private func ways(of type: String) -> [(value: String, title: String)] {
        let current = connection?.type == type ? options["type"]?.string : nil
        let known = Self.table.types[type]?["kinds"]?.object?.entries ?? []
        var ways = known.filter { way, about in about["needsCanboat"]?.bool != true || hasCanboat || way == current }
            .map { (value: $0.key, title: $0.value["title"]?.string ?? $0.key) }
        if let current, !current.isEmpty, !known.contains(where: { $0.key == current }) { ways.append((current, current)) }
        return ways
    }

    private func field(_ name: String) -> JSON.Object {
        let table = Self.table
        var field = table.fields[name]?.object ?? [:]
        switch name {
        case "device": if !ports.isEmpty { field["examples"] = .array(ports.map(JSON.string)) }
        case "format": keep(in: &field, options[name])
        case "selfHandling": keep(in: &field, options[name], named: table.manualSelf)
        case "dataType":
            if hasCanboat { field["oneOf"] = .array((field["oneOf"]?.array ?? []) + [table.canboatFile]) }
            keep(in: &field, options[name], named: table.canboatFile)
        default: break
        }
        return field
    }

    /// A value the server has that isn't one of the choices stays one, so saving doesn't change it.
    private func keep(in field: inout JSON.Object, _ value: JSON?, named: JSON? = nil) {
        let choices = field["oneOf"]?.array ?? []
        guard let text = value?.string, !text.isEmpty, !choices.contains(where: { $0["const"] == value }) else { return }
        field["oneOf"] = .array(choices + [named?["const"] == value ? named! : Self.choice((text, text))])
    }

    private static func choice(_ choice: (value: String, title: String)) -> JSON {
        .object(["const": .string(choice.value), "title": .string(choice.title)])
    }

    // MARK: - Its values

    /// What a page starts with.
    public var start: JSON { filled(connection.map(Self.values) ?? .object([:])) }

    /// The values with the defaults filled in. A default type brings up a way of connecting, and that its own settings.
    public func filled(_ values: JSON) -> JSON {
        var filled = values
        for _ in 0..<10 {
            let next = schemaForm(for: filled).filled(filled)
            if next == filled { break }
            filled = next
        }
        return filled
    }

    /// The values without the empty ones, as the rows of a form have them, and to tell whether two are the same.
    public static func withoutEmpty(_ values: JSON) -> JSON {
        var kept = JSON.Object()
        for (name, value) in values.object?.entries ?? [] where value != .null { kept[name] = value }
        return .object(kept)
    }

    /// The values of a connection, as the form has them.
    public static func values(of connection: BoatConnection) -> JSON {
        var values = JSON.Object()
        for (name, value) in connection.options.entries where name != "type" {
            if table.isWhole(name), let text = value.string?.trimmingCharacters(in: .whitespacesAndNewlines), text.allSatisfy({ "0"..."9" ~= $0 }) {
                // The standard admin UI saves some numbers as text, which is empty when cleared. One too large to be a number
                // stays text, which the form refuses.
                values[name] = text.isEmpty ? .null : Double(text).flatMap { $0.isFinite ? .number($0) : nil } ?? value
            } else if value != "" {
                values[name] = value
            }
        }
        values["id"] = .string(connection.id)
        for name in ["enabled", "logging", "type"] { values[name] = connection.fields[name] ?? .null }
        values["kind"] = connection.options["type"] ?? .null
        return .object(values)
    }

    /// What the page has once the rows of the form have other values, which for the type or the way of connecting changes
    /// more. The rows take out what someone emptied, which here stays there and empty.
    public func updated(_ values: JSON, to new: JSON) -> JSON {
        for menu in ["type", "kind"] where new[menu] != values[menu] {
            if let choice = new[menu]?.string { return choose(menu, choice, in: values) }
        }
        var next = new.object ?? [:]
        if let token = next["token"]?.string {
            let trimmed = token.trimmingCharacters(in: .whitespacesAndNewlines)
            next["token"] = trimmed.isEmpty ? nil : .string(trimmed)
        }
        for name in values.object?.keys ?? [] where next[name] == nil { next[name] = .null }
        return .object(next)
    }

    /// The values once someone chooses another type, or another way of connecting, which `menu` names. What shows both before
    /// and after stays, except that a default goes with what it was for.
    public func choose(_ menu: String, _ choice: String, in values: JSON) -> JSON {
        guard let before = values.object, before[menu] != .string(choice) else { return values }
        let table = Self.table
        let oldType = before["type"]?.string, oldWay = before["kind"]?.string
        let type = menu == "type" ? choice : oldType
        var way = menu == "kind" ? choice : oldWay
        let ways = type.flatMap { table.types[$0]?["kinds"]?.object?.keys } ?? []
        if type != oldType, oldWay.map(ways.contains) != true { way = ways.first }

        var next = before
        next[menu] = .string(choice)
        if way != nil || before["kind"] != nil { next["kind"] = way.map(JSON.string) ?? .null }
        let shown = table.fields(oldType, oldWay), shows = table.fields(type, way)
        for name in shown where before[name] != nil && !shows.contains(name) { next[name] = .null }
        for name in shows {
            let wasShown = shown.contains(name)
            // Someone emptied it.
            if wasShown, before[name] == .null { continue }
            let old = wasShown ? table.defaultValue(of: name, oldType, oldWay) : nil
            if let now = before[name], now != .null, now != old { continue }
            // Without a default it is left out, and not empty, so that it gets one again where there is one.
            if let value = table.defaultValue(of: name, type, way) { next[name] = value } else if wasShown { next[name] = nil }
        }
        return .object(next)
    }

    /// What someone entered for a connection that has changed since. What they didn't touch is as it is by now.
    public static func moved(_ values: JSON, from old: BoatConnection, to new: BoatConnection) -> JSON {
        let was = ConnectionForm(old).start
        var moved = ConnectionForm(new).start.object ?? [:]
        for name in Set((was.object?.keys ?? []) + (values.object?.keys ?? [])) {
            // One that is left out gets a default again in another way of connecting, and one that is empty doesn't.
            if values[name] ?? .null != was[name] ?? .null { moved[name] = values[name] }
        }
        // What only the old way of connecting shows can't be saved, so it would be a change that nobody sees.
        let now = ConnectionForm(new).start
        func fields(_ values: JSON) -> [String] {
            table.fields(values["type"]?.string, values["kind"]?.string) + (sendsToken(values) ? ["token"] : [])
        }
        let shows = fields(.object(moved))
        if ["type", "kind"].allSatisfy({ values[$0] ?? .null == was[$0] ?? .null }) {
            for name in fields(was) where !shows.contains(name) { moved[name] = now[name] }
        }
        return .object(moved)
    }

    /// Whether saving the values would send a token or a password to another server than it was entered or saved for, or another
    /// way, such as without encryption, when one of the two was changed here and the other elsewhere. The values are the ones in
    /// the form, and the same once they are moved.
    public static func givesSecretAway(_ entered: JSON, moved: JSON, to new: BoatConnection) -> Bool {
        let now = ConnectionForm(new).start
        let way = ["kind"] + table.fields(moved["type"]?.string, moved["kind"]?.string).filter { ["host", "port", "selfsignedcert"].contains($0) }
        // A switch that was never touched is off.
        func value(_ name: String, in values: JSON) -> JSON { values[name].flatMap { $0 == false ? nil : $0 } ?? .null }
        return secrets(moved).contains { secret in
            func isSame(_ other: JSON) -> Bool { (way + [secret]).allSatisfy { value($0, in: moved) == value($0, in: other) } }
            return !isBlank(moved[secret]) && !isSame(entered) && !isSame(now)
        }
    }

    /// The settings that let it in where it connects to.
    static func secrets(_ values: JSON) -> [String] {
        table.fields(values["type"]?.string, values["kind"]?.string).filter { table.fields[$0]?["format"] == "password" } + (sendsToken(values) ? ["token"] : [])
    }

    private static func isBlank(_ value: JSON?) -> Bool { value == nil || value == .null || value == "" }

    // MARK: - Saving

    /// What to send to save the values.
    public func body(for values: JSON) -> JSON {
        func value(_ name: String) -> JSON? { values[name].flatMap { $0 == .null ? nil : $0 } }
        let type = value("type")?.string ?? "", way = value("kind")?.string
        // Without ways of connecting, all that it has stays.
        let isSameWay = connection.map { $0.type == type && (Self.table.types[type] == nil || $0.options["type"]?.string == way) } ?? false
        let defaults = Self.table.ownDefaults(type, way)
        let fields = Self.table.fields(type, way)
        var shown = JSON.Object()
        for name in fields { shown[name] = value(name) ?? defaults[name] }
        // The server keeps what it has for anything left out.
        if fields.contains("password"), isSameWay, Self.isSet(options["password"]), !Self.isSet(shown["password"]) { shown["password"] = "" }
        // Set by hand means the boat it names, which the form doesn't show.
        if let byHand = shown["selfHandling"], byHand == Self.table.manualSelf["const"], let boat = value("remoteSelf") { shown["remoteSelf"] = boat }
        if Self.sendsToken(values), Self.isSet(value("token")) || Self.isSet(options["token"]) { shown["token"] = value("token") ?? "" }
        var hidden = isSameWay ? options : hiddenOptions(type, way)
        // With no address it would send to every device on the network, so it only listens until it has one.
        if way == "ydwg02-udp-canboatjs" {
            if !Self.isSet(shown["host"]), !isSameWay {
                hidden["createDevice"] = nil
            } else if Self.isSet(shown["host"]), !Self.isSet(options["host"]), hidden["createDevice"] ?? .null == .null {
                hidden["createDevice"] = true
            }
        }
        // What the form shows and is empty isn't sent as it was.
        for name in fields { hidden[name] = nil }
        if let way { hidden["type"] = .string(way) }
        var body: JSON.Object = [
            "id": value("id") ?? "", "enabled": value("enabled") ?? true, "logging": value("logging") ?? false, "type": .string(type),
            "options": .object(hidden.merging(shown))
        ]
        if let connection { body["originalId"] = .string(connection.id) }
        return .object(body)
    }

    /// What to save besides the fields. A connection that only connects another way still has the same devices, so it keeps
    /// what it has, set or not. What its old way never had starts as it does for a new connection.
    private func hiddenOptions(_ type: String, _ way: String?) -> JSON.Object {
        let ofType = Self.table.about(type)?["hidden"]?.object ?? [:], ofWay = Self.table.way(type, way)?["hidden"]?.object ?? [:]
        guard let connection, connection.type == type else { return ofType.merging(ofWay) }
        let had = Self.table.way(type, options["type"]?.string)?["hidden"]?.object ?? [:]
        let names = ofType.keys + ofWay.keys + (Self.table.about(type)?["older"]?.array?.compactMap(\.string) ?? [])
        var hidden = JSON.Object()
        for (name, value) in ofWay.entries where had[name] == nil { hidden[name] = value }
        for (name, value) in options.entries where names.contains(name) { hidden[name] = value }
        return hidden
    }

    /// Whether a value counts as one in JavaScript, where nothing, empty text, zero and false don't.
    private static func isSet(_ value: JSON?) -> Bool {
        switch value {
        case nil, .null?, .string("")?, .number(0)?, .bool(false)?: false
        default: true
        }
    }

    // MARK: - Another server's permission

    /// What lets Signal K in to another server, which only a WebSocket sends.
    public static let tokenForm = SchemaForm(
        schema: .object(["type": "object", "properties": .object(["token": .object(["type": "string", "title": "Authentication token"])])]))

    public static func sendsToken(_ values: JSON) -> Bool {
        values["type"] == "SignalK" && (values["kind"] == "ws" || values["kind"] == "wss")
    }

    fileprivate static func plain(_ value: JSON?) -> String { value.map { $0.string ?? $0.text } ?? "undefined" }
}

// MARK: - What Signal K found on the network

extension ConnectionForm {
    public struct Found: Sendable, Equatable {
        public let connection: BoatConnection
        public let name: String
        /// Its type, and how it connects where only that tells two apart.
        public let line: String
    }

    public static func describe(_ found: [BoatConnection]) -> [Found] {
        found.enumerated().map { index, one in
            let isAlike = found.enumerated().contains { $0 != index && $1.type == one.type && name(of: $1) == name(of: one) }
            return Found(connection: one, name: name(of: one), line: isAlike ? one.kind : table.types[one.type]?["title"]?.string ?? one.type)
        }
    }

    /// Signal K names another server by its protocol, host, port and address together. The host is what people know.
    private static func name(of found: BoatConnection) -> String {
        guard found.type == "SignalK", let host = found.options["host"]?.string else { return found.id }
        let name = host.hasSuffix(".") ? String(host.dropLast()) : host
        return name.isEmpty ? found.id : name
    }

    /// The values for one that was found, with a name that can be used. Another server is off unless Signal K says
    /// otherwise, since it can be someone else's boat.
    public static func values(ofFound found: BoatConnection, beside existing: [String]) -> JSON {
        let name = name(of: found)
            .replacingOccurrences(of: #"\.local\z"#, with: "", options: [.regularExpression, .caseInsensitive])
            .replacingOccurrences(of: #"[^\p{L}\p{N}_-]+"#, with: "-", options: .regularExpression)
            .replacingOccurrences(of: #"^-+|-+\z"#, with: "", options: .regularExpression)
        var id = name, number = 2
        while id.lowercased() == "new" || existing.contains(id) {
            id = "\(name)-\(number)"
            number += 1
        }
        var values = values(of: found).object ?? [:]
        values["id"] = .string(id)
        values["enabled"] = found.fields["enabled"] ?? .bool(found.type != "SignalK")
        values["logging"] = false
        return .object(values)
    }

    /// Leaves out what is already a connection. The server misses one whose port was saved as a number, or as text.
    public static func notAdded(_ found: [BoatConnection], beside existing: [BoatConnection]) -> [BoatConnection] {
        found.filter { one in
            !existing.contains { other in
                let (its, others) = (one.options, other.options)
                guard one.type == other.type, its["type"] == others["type"], plain(its["port"]) == plain(others["port"]) else { return false }
                // One that sends to everyone has no address to tell it by.
                return !isSet(its["host"]) || its["host"] == others["host"] || its["address"] == others["host"]
            }
        }
    }
}

/// src/settings/connection-kinds.json, read once.
struct ConnectionTable: Sendable {
    static let shared = ConnectionTable(try! JSON.parse(connectionKinds))

    let types: JSON.Object
    /// The one type with fields of its own instead of ways of connecting.
    let playback: JSON
    let playbackType: String
    let fields: JSON.Object
    let required, requiredWithoutDefault: Set<String>
    let canboatFile, manualSelf: JSON
    let patternWords, requiredWords: [String: String]
    private let common: JSON

    private init(_ json: JSON) {
        func names(_ key: String) -> Set<String> { Set(json[key]?.array?.compactMap(\.string) ?? []) }
        func words(_ key: String) -> [String: String] {
            Dictionary(uniqueKeysWithValues: (json["errors"]?[key]?.object?.entries ?? []).compactMap { key, value in value.string.map { (key, $0) } })
        }
        types = json["types"]?.object ?? [:]
        playback = json["playback"] ?? .null
        playbackType = json["playback"]?["type"]?.string ?? ""
        fields = json["fields"]?.object ?? [:]
        common = json["common"] ?? .null
        (required, requiredWithoutDefault) = (names("required"), names("requiredWithoutDefault"))
        (canboatFile, manualSelf) = (json["canboatFile"] ?? .null, json["manualSelf"] ?? .null)
        (patternWords, requiredWords) = (words("pattern"), words("required"))
    }

    func common(_ name: String) -> JSON.Object { common[name]?.object ?? [:] }
    func about(_ type: String?) -> JSON? { type == playbackType ? playback : type.flatMap { types[$0] } }
    func way(_ type: String?, _ way: String?) -> JSON? { way.flatMap { way in type.flatMap { types[$0]?["kinds"]?[way] } } }

    var typeTitles: [(value: String, title: String)] {
        (types.entries + [(playbackType, playback)]).map { ($0.key, $0.value["title"]?.string ?? $0.key) }
    }

    /// The settings that a type and a way of connecting show, besides what every connection has.
    func fields(_ type: String?, _ way: String?) -> [String] {
        ((type == playbackType ? playback : self.way(type, way))?["fields"]?.array ?? []).compactMap(\.string)
    }

    func ownDefaults(_ type: String?, _ way: String?) -> JSON.Object { self.way(type, way)?["defaults"]?.object ?? [:] }
    func defaultValue(of name: String, _ type: String?, _ way: String?) -> JSON? { ownDefaults(type, way)[name] ?? fields[name]?["default"] }
    func isWhole(_ name: String) -> Bool { fields[name]?["type"] == "integer" }
}
