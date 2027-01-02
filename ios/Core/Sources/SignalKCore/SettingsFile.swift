import Foundation

/// A page of settings as a file: its form as a schema, and how the form's values map to what the server keeps. The web
/// reads the same files, and the cases in `contract/settings` hold what they mean. docs/specs/settings-forms.md
/// describes the format.
public struct SettingsFile: Sendable, Equatable {
    public let json: JSON

    public init(_ json: JSON) { self.json = json }

    /// The pages of settings that are files, by name, such as "boat".
    public static let all: [String: SettingsFile] = settingsFiles.compactMapValues { text in
        (try? JSON.parse(text)).map(SettingsFile.init)
    }

    /// The ones the app draws itself. The rest open in the web UI.
    public static let drawn = ["antennas", "boat", "timeouts"]

    /// The name of the file for a page of the web UI, where the app draws it.
    public static func drawn(at address: String) -> String? { drawn.first { all[$0]?.address == address } }

    /// The settings an app shows and can't change, by their `id` in the form. A new MMSI makes the boat another one to the app.
    public var fixed: Set<String> { address == "/settings/boat" ? [".mmsi"] : [] }

    public var address: String { json["address"]?.string ?? "" }
    public var title: String { json["title"]?.string ?? "" }
    /// Where the server's answer comes from.
    public var load: String { json["load"]?.string ?? "" }
    public var saveMethod: String { json["save"]?["method"]?.string ?? "PUT" }
    public var saveTo: String { json["save"]?["to"]?.string ?? "" }
    /// Code that maps the values, for a form that pointers can't describe.
    public var convert: String? { json["convert"]?.string }
    public var schema: JSON { json["schema"] ?? .object([:]) }
    /// What the page says when the server's answer didn't come, as the web's page says it.
    public var loadFailure: String { convert == "antennas" ? "Couldn’t load the antennas" : "Couldn’t load" }

    /// Whether the server's answer is one this page can show and save.
    public func isAnswer(_ loaded: JSON) -> Bool { loaded.object != nil && (convert != "antennas" || Antennas.isAnswer(loaded)) }

    /// Whether the server's answer to a save says that it has it. Something in between can answer for it, and only the
    /// antennas' answer tells.
    public func isSaved(_ answer: JSON) -> Bool { convert != "antennas" || Antennas.isSaved(answer) }

    /// What the server's answer to a save asks a restart for, or nothing. Only the antennas' answer says.
    public func restart(in answer: JSON) -> String? { convert == "antennas" && answer["restartRequired"] == true ? title : nil }

    /// What is lost when a setting is turned off.
    public struct Loss: Sendable, Equatable {
        public let title: String
        public let loss: String
    }

    /// The question before saving, in the file's words.
    public struct Question: Sendable, Equatable {
        public let title: String
        public let action: String
    }
}

// MARK: Pointers

/// The steps of a JSON Pointer, where a name's own "/" is written "~1" and its "~" is "~0".
private func steps(_ pointer: String) -> [String] {
    pointer.split(separator: "/", omittingEmptySubsequences: false).dropFirst()
        .map { $0.replacingOccurrences(of: "~1", with: "/").replacingOccurrences(of: "~0", with: "~") }
}

private func pointer(to path: [String]) -> String {
    path.map { "/" + $0.replacingOccurrences(of: "~", with: "~0").replacingOccurrences(of: "/", with: "~1") }.joined()
}

extension JSON {
    /// What is at a JSON Pointer, such as "/options/ssl".
    public func read(_ pointer: String) -> JSON? { read(steps(pointer)) }

    /// What is where the steps lead.
    public func read(_ path: [String]) -> JSON? {
        var value: JSON? = self
        for step in path { value = value?.object?[step] }
        return value
    }
}

extension JSON.Object {
    /// Puts a value where the steps lead, making the groups on the way. Without a value, takes away what is there.
    mutating func write(_ path: some Collection<String>, _ value: JSON?) {
        guard let first = path.first else { return }
        guard path.count > 1 else {
            self[first] = value
            return
        }
        var child = self[first]?.object ?? JSON.Object()
        child.write(path.dropFirst(), value)
        self[first] = .object(child)
    }
}

private func isEmpty(_ value: JSON?) -> Bool { value == nil || value == .null || value == .string("") }

// MARK: Settings

/// One setting, with where its value is in the form.
private struct Found {
    let path: [String]
    let setting: JSON.Object
    /// For one that only shows after a choice: where the choice is in the form, and what it has to be.
    var after: (path: [String], is: JSON?)?

    var at: String? { setting["x-at"]?.string }

    /// Whether the form has the choice that brings the setting up.
    func isChosen(in form: JSON) -> Bool {
        guard let after else { return true }
        return form.read(after.path) == after.is
    }
}

private func shows(_ setting: JSON.Object, _ loaded: JSON) -> Bool {
    guard let when = setting["x-when"] else { return true }
    if when == .string("present") { return setting["x-at"]?.string.flatMap(loaded.read) != nil }
    let value = when["at"]?.string.flatMap(loaded.read)
    if let types = when["type"]?.array {
        let type =
            switch value {
            case nil: "absent"
            case .null: "null"
            case .bool: "boolean"
            case .number: "number"
            case .string: "string"
            case .array, .object: "object"
            }
        return types.contains(.string(type))
    }
    if let not = when.object?["not"] { return value != not }
    return value == when["is"]
}

/// What a setting holds as the form has it: a number, even when the server keeps it as text, and nothing for empty
/// text. A setting with a default keeps a value the server has as empty, or the form would fill in the default and
/// save it.
private func asField(_ setting: JSON.Object, _ value: JSON?) -> JSON? {
    if isEmpty(value) { return setting["default"] != nil ? value : nil }
    guard setting["type"] == "number" || setting["type"] == "integer" else { return value }
    switch value {
    case .number(let number): return number.isFinite ? value : nil
    case .string(let text):
        return decimal(text).map(JSON.number)
    case .bool(let flag): return .number(flag ? 1 : 0)
    default: return nil
    }
}

/// The settings that have a place in the server's answer, with those that only show after a choice.
private func settingsIn(_ schema: JSON, _ path: [String] = []) -> [Found] {
    var parts: [(part: JSON, after: (path: [String], is: JSON?)?)] = [(schema, nil)]
    for (choice, rule) in schema["dependencies"]?.object?.entries ?? [] {
        for part in rule["oneOf"]?.array ?? [] {
            parts.append((part, (path + [choice], part["properties"]?[choice]?["const"])))
        }
    }
    return parts.flatMap { part, after in
        (part["properties"]?.object?.entries ?? []).flatMap { name, child -> [Found] in
            guard let setting = child.object else { return [] }
            if setting["properties"] != nil { return settingsIn(child, path + [name]) }
            return setting["x-at"] == nil ? [] : [Found(path: path + [name], setting: setting, after: after)]
        }
    }
}

private func withoutKeywords(_ schema: JSON.Object) -> JSON.Object {
    var result = JSON.Object()
    for (key, value) in schema.entries where !key.hasPrefix("x-") { result[key] = value }
    return result
}

extension SettingsFile {
    /// The form for one server's answer: without the settings that don't show for it, and with the ones the answer
    /// brings. `choices` has each named list that a setting chooses from.
    public func schema(for loaded: JSON, choices: [String: [String]] = [:]) -> JSON {
        let named = Set(settingsIn(schema).compactMap(\.at))

        func fit(_ schema: JSON.Object, isChosenLater: Bool = false) -> JSON.Object {
            var properties = JSON.Object()
            for (name, child) in schema["properties"]?.object?.entries ?? [] {
                guard let setting = child.object else { continue }
                if setting["properties"] != nil {
                    let group = fit(setting)
                    // A group with nothing in it has no heading either.
                    if group["properties"]?.object?.keys.isEmpty == false { properties[name] = .object(group) }
                    continue
                }
                guard shows(setting, loaded) else { continue }
                let saved = setting["x-at"]?.string.flatMap { asField(setting, loaded.read($0)) }
                var fitted = withoutKeywords(setting)
                // The form drops a setting it hides, so the default brings back what was saved.
                if isChosenLater, let saved { fitted["default"] = saved }
                let listed = setting["oneOf"]?.array ?? []
                if let other = setting["x-other"]?.string, case .string(let text) = saved, !text.isEmpty,
                    !listed.contains(where: { $0["const"] == saved })
                {
                    let title = JSON.string(other.replacingOccurrences(of: "{value}", with: text))
                    fitted["oneOf"] = .array(listed + [.object(["const": .string(text), "title": title])])
                }
                if let list = setting["x-choices"]?.string {
                    fitted["enum"] = .array((choices[list] ?? []).map(JSON.string))
                    // What the boat has can name an item of a list, and a choice that the file writes can't.
                    fitted["x-choices"] = .string(list)
                }
                if let items = setting["items"]?.object { fitted["items"] = .object(fit(items)) }
                properties[name] = .object(fitted)
            }
            var hasMore = false
            if let others = schema["x-others"]?.string, let kept = loaded.read(others)?.object {
                for name in kept.keys where !named.contains(others + pointer(to: [name])) {
                    properties[name] = .object(["type": "boolean", "title": .string(name)])
                    hasMore = true
                }
            }
            var result = withoutKeywords(schema)
            if let items = schema["items"]?.object { result["items"] = .object(fit(items)) }
            if schema["properties"] != nil || hasMore { result["properties"] = .object(properties) }
            if let dependencies = schema["dependencies"]?.object {
                var fitted = JSON.Object()
                for (name, rule) in dependencies.entries {
                    guard var object = rule.object, let branches = rule["oneOf"]?.array else {
                        fitted[name] = rule
                        continue
                    }
                    object["oneOf"] = .array(branches.map { $0.object.map { .object(fit($0, isChosenLater: true)) } ?? $0 })
                    fitted[name] = .object(object)
                }
                result["dependencies"] = .object(fitted)
            }
            return result
        }
        return .object(fit(schema.object ?? [:]))
    }

    /// Every setting the form has for this answer, with the switches the answer brings.
    private func settings(for loaded: JSON) -> [Found] {
        let all = settingsIn(schema)
        let named = Set(all.compactMap(\.at))
        func others(_ schema: JSON, _ path: [String] = []) -> [Found] {
            var found: [Found] = []
            if let at = schema["x-others"]?.string, let kept = loaded.read(at)?.object {
                for key in kept.keys {
                    let kept = at + pointer(to: [key])
                    if !named.contains(kept) {
                        found.append(Found(path: path + [key], setting: ["type": "boolean", "x-at": .string(kept)]))
                    }
                }
            }
            for (name, child) in schema["properties"]?.object?.entries ?? [] where child["properties"] != nil {
                found += others(child, path + [name])
            }
            return found
        }
        return all.filter { shows($0.setting, loaded) } + others(schema)
    }

    /// The server's answer as the form's values. A setting the answer doesn't have is left out, for its default.
    public func values(from loaded: JSON) -> JSON {
        if convert == "antennas" { return Antennas.form(from: loaded) }
        var form = JSON.Object()
        for found in settings(for: loaded) {
            if let at = found.at, let value = asField(found.setting, loaded.read(at)) { form.write(found.path, value) }
        }
        return .object(form)
    }

    /// What to send. A setting that is empty and was empty isn't touched, so what the server had stays as it was. One
    /// that was emptied is left out, or sent as its `x-empty`. One that only shows after a choice is sent while it
    /// shows.
    public func body(for form: JSON, from loaded: JSON) -> JSON {
        if convert == "antennas" { return Antennas.body(for: form) }
        let save = json["save"]
        var body = save?["with"]?.object ?? [:]
        for kept in save?["keep"]?.array?.compactMap(\.string) ?? [] {
            guard let value = loaded.read(kept) else { continue }
            if kept.isEmpty {
                if let fields = value.object { body = body.merging(fields) }
            } else {
                body.write(steps(kept), value)
            }
        }
        for dropped in save?["drop"]?.array?.compactMap(\.string) ?? [] { body.write(steps(dropped), nil) }
        for found in settings(for: loaded) {
            // One that the form has hidden keeps what the server has.
            guard found.isChosen(in: form), let at = found.at else { continue }
            let value = form.read(found.path)
            if !isEmpty(value) {
                body.write(steps(at), value)
            } else if let empty = found.setting["x-empty"] {
                body.write(steps(at), empty)
            } else if !isEmpty(loaded.read(at)) {
                body.write(steps(at), nil)
            }
        }
        if let except = save?["dropEmpty"]?["except"]?.array {
            for (name, value) in body.entries where isEmpty(value) && !except.contains(.string("/\(name)")) {
                body[name] = nil
            }
        }
        return .object(body)
    }

    /// What a restart is asked for after this save, or nothing.
    public func restart(for form: JSON, from loaded: JSON) -> String? {
        if let restart = json["restart"]?.string { return restart }
        let empty = JSON.string("")
        return settings(for: loaded).first { found in
            guard found.setting["x-restart"] != nil, let at = found.at else { return false }
            let before = asField(found.setting, loaded.read(at)) ?? empty
            let now = form.read(found.path) ?? empty
            return (now == .null ? empty : now) != (before == .null ? empty : before)
        }?.setting["x-restart"]?.string
    }

    /// What turning settings off would lose, for the ones that say.
    public func losses(for form: JSON, from loaded: JSON) -> [Loss] {
        settings(for: loaded).compactMap { found in
            guard let loss = found.setting["x-loss"]?.string, let at = found.at,
                isOn(loaded.read(at)), !isOn(form.read(found.path))
            else { return nil }
            return Loss(title: found.setting["title"]?.string ?? found.path.last ?? "", loss: loss)
        }
    }

    public func question(about losses: [Loss]) -> Question? {
        guard let confirm = json["confirm"], let first = losses.first, let action = confirm["action"]?.string else { return nil }
        let title =
            losses.count == 1
            ? confirm["one"]?.string?.replacingOccurrences(of: "{title}", with: first.title)
            : confirm["many"]?.string?.replacingOccurrences(of: "{count}", with: String(losses.count))
        return title.map { Question(title: $0, action: action) }
    }
}

/// Whether a value counts as on, as the web's code reads it.
private func isOn(_ value: JSON?) -> Bool {
    switch value {
    case nil, .null: false
    case .bool(let flag): flag
    case .number(let number): number != 0 && !number.isNaN
    case .string(let text): !text.isEmpty
    case .array, .object: true
    }
}
