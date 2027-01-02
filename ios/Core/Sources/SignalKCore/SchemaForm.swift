import Foundation

/// A form made from a JSON Schema: what to draw for the values someone has entered, what its defaults fill in, and what
/// is wrong with it. A page of settings from a file is one, and so is anything else that describes itself with a
/// schema. The web draws the same schemas with src/settings/SettingsForm.tsx.
public struct SchemaForm: Sendable, Equatable {
    public let schema: JSON
    /// What to say where a setting's pattern isn't met, by its place in the form, such as ".mmsi".
    public var patternWords: [String: String] = [:]
    /// What to say where a required setting is empty, by its name.
    public var requiredWords: [String: String] = [:]

    public init(schema: JSON, patternWords: [String: String] = [:], requiredWords: [String: String] = [:]) {
        self.schema = schema
        self.patternWords = patternWords
        self.requiredWords = requiredWords
    }

    /// Settings under one heading, or under none.
    public struct Group: Identifiable, Sendable, Equatable {
        public let path: [String]
        public let title: String?
        public let fields: [Field]
        public var id: String { "\(path.joined(separator: ".")) \(fields.first?.id ?? "")" }
    }

    public struct Field: Identifiable, Sendable, Equatable {
        /// Where its value is in the form.
        public let path: [String]
        public let title: String
        public let help: String?
        public let kind: Kind
        public let isRequired: Bool
        let schema: JSON

        /// Whether a number below zero is allowed, which takes a keyboard with a minus.
        public var canBeNegative: Bool {
            (schema["minimum"]?.number ?? schema["exclusiveMinimum"]?.number ?? -1) < 0
        }

        /// Whether a choice can be taken back. One with a default would be filled in again, as something nobody chose.
        public var canBeEmpty: Bool { !isRequired && schema["default"] == nil }

        public var isList: Bool { if case .list = kind { true } else { false } }

        /// As the web names it in an error, such as ".advanced.wsCompression".
        public var id: String { path.map { ".\($0)" }.joined() }
    }

    public enum Kind: Sendable, Equatable {
        case text(isSecret: Bool)
        case number(isWhole: Bool)
        case toggle
        case choice([Choice])
        /// Several of the same thing, with the form of each.
        case list(SchemaForm)
    }

    public struct Choice: Identifiable, Sendable, Equatable {
        public let value: JSON
        public let title: String
        public var id: String { value.text }
    }

    public static let notListed = "Choose one from the list"
    /// What a choice that can be left empty offers for that.
    public static let notSet = "Not set"

    /// What to draw, from first to last. A group has its own heading, and the settings outside any share one without.
    public func groups(for values: JSON) -> [Group] {
        var groups: [Group] = []
        func add(_ schema: JSON, _ path: [String], _ title: String?) {
            var loose: [Field] = []
            func flush() {
                if !loose.isEmpty { groups.append(Group(path: path, title: groups.contains { $0.path == path } ? nil : title, fields: loose)) }
                loose = []
            }
            let required = Set(schema["required"]?.array?.compactMap(\.string) ?? [])
            var parts = [schema]
            for (choice, rule) in schema["dependencies"]?.object?.entries ?? [] {
                // The settings that one choice brings up come after the rest.
                let made = values.read(path + [choice])
                parts += (rule["oneOf"]?.array ?? []).filter { branch in
                    guard let asked = branch["properties"]?[choice], let made else { return false }
                    return asked["const"] == made || asked["enum"]?.array?.contains(made) == true
                }
            }
            var seen = Set<String>()
            for part in parts {
                let alsoRequired = required.union(part["required"]?.array?.compactMap(\.string) ?? [])
                for (name, child) in part["properties"]?.object?.entries ?? [] where seen.insert(name).inserted {
                    if child["properties"] != nil || child["type"] == "object" {
                        flush()
                        add(child, path + [name], child["title"]?.string ?? name)
                    } else if let item = itemForm(of: child) {
                        // A list has a heading of its own, as a group has.
                        flush()
                        let title = child["title"]?.string ?? name
                        let list = Field(
                            path: path + [name], title: title, help: nil, kind: .list(item),
                            isRequired: alsoRequired.contains(name), schema: child)
                        groups.append(Group(path: list.path, title: title, fields: [list]))
                    } else if let kind = Self.kind(of: child, named: name) {
                        loose.append(
                            Field(
                                path: path + [name], title: child["title"]?.string ?? name, help: child["description"]?.string,
                                kind: kind, isRequired: alsoRequired.contains(name), schema: child))
                    }
                }
            }
            flush()
        }
        add(schema, [], nil)
        return groups
    }

    static func kind(of schema: JSON, named name: String) -> Kind? {
        if let choices = schema["oneOf"]?.array, choices.allSatisfy({ $0["const"] != nil }) {
            return .choice(choices.map { Choice(value: $0["const"]!, title: $0["title"]?.string ?? plainText(of: $0["const"]!)) })
        }
        if let choices = schema["enum"]?.array { return .choice(choices.map { Choice(value: $0, title: plainText(of: $0)) }) }
        switch schema["type"]?.string {
        case "boolean": return .toggle
        case "number": return .number(isWhole: false)
        case "integer": return .number(isWhole: true)
        case "string":
            let isSecret =
                schema["format"] == "password"
                || name.range(of: "passw|passphrase|secret|token|api_?key", options: [.regularExpression, .caseInsensitive]) != nil
            return .text(isSecret: isSecret)
        default: return nil
        }
    }

    /// The values with the schema's defaults filled in, for the settings that show. A list starts empty.
    public func filled(_ values: JSON) -> JSON {
        var filled = values
        // A default can bring up more settings with defaults of their own, and each pass goes one step further.
        for _ in 0..<10 {
            var changed = false
            for field in groups(for: filled).flatMap(\.fields) where filled.read(field.path) == nil {
                guard let value = field.schema["default"] ?? (field.isList ? .array([]) : nil) else { continue }
                filled = filled.writing(value, at: field.path)
                changed = true
            }
            if !changed { break }
        }
        for field in groups(for: filled).flatMap(\.fields) {
            guard case .list(let form) = field.kind, let items = filled.read(field.path)?.array else { continue }
            filled = filled.writing(.array(items.map(form.filled)), at: field.path)
        }
        return filled
    }

    /// What is wrong, by the setting's `id`, for the settings that show. One in a list has its place too, such as
    /// ".antennas.0.source".
    public func errors(in values: JSON) -> [String: String] {
        var errors: [String: String] = [:]
        for field in groups(for: values).flatMap(\.fields) {
            if let error = error(of: field, values.read(field.path)) { errors[field.id] = error }
            guard case .list(let form) = field.kind else { continue }
            for (place, item) in (values.read(field.path)?.array ?? []).enumerated() {
                for (id, error) in form.errors(in: item) { errors["\(field.id).\(place)\(id)"] = error }
            }
        }
        return errors
    }

    private func error(of field: Field, _ value: JSON?) -> String? {
        let schema = field.schema
        guard let value, value != .null, value != .string("") else {
            return field.isRequired ? requiredWords[field.path.last ?? ""] ?? "Required" : nil
        }
        switch field.kind {
        case .choice(let choices):
            return choices.contains { $0.value == value } ? nil : Self.notListed
        case .list:
            return value.array == nil ? "Must be array" : nil
        case .toggle:
            return value.bool == nil ? "Must be boolean" : nil
        case .number(let isWhole):
            guard let number = value.number else { return isWhole ? "Must be integer" : "Must be number" }
            if isWhole, number != number.rounded() { return "Must be integer" }
            if let least = schema["minimum"]?.number, number < least { return "Must be >= \(written(least))" }
            if let most = schema["maximum"]?.number, number > most { return "Must be <= \(written(most))" }
            if let above = schema["exclusiveMinimum"]?.number, number <= above { return "Must be > \(written(above))" }
            if let below = schema["exclusiveMaximum"]?.number, number >= below { return "Must be < \(written(below))" }
            return nil
        case .text:
            guard let text = value.string else { return "Must be string" }
            // The web counts a letter and its accent as two, and so does this.
            if let least = schema["minLength"]?.number, Double(text.unicodeScalars.count) < least {
                return "Must NOT have fewer than \(written(least)) characters"
            }
            if let most = schema["maxLength"]?.number, Double(text.unicodeScalars.count) > most {
                return "Must NOT have more than \(written(most)) characters"
            }
            if let pattern = schema["pattern"]?.string, text.range(of: pattern, options: .regularExpression) == nil {
                return patternWords[field.id] ?? "Must match pattern \"\(pattern)\""
            }
            return nil
        }
    }
}

extension SchemaForm {
    /// Whether the form shows every setting a schema describes. One with a list, or with settings that depend on each
    /// other in a way the form doesn't follow, has more than it can show.
    public static func showsAll(_ schema: JSON) -> Bool {
        let unknown = ["$ref", "allOf", "anyOf", "oneOf", "if", "then", "else", "not", "patternProperties", "dependentSchemas", "dependentRequired"]
        if unknown.contains(where: { schema[$0] != nil }) { return false }
        if let more = schema["additionalProperties"], more != .bool(false), more != .bool(true) { return false }
        let own = Set((schema["properties"]?.object?.entries ?? []).map(\.key))
        var settings = schema["properties"]?.object?.entries ?? []
        for (choice, rule) in schema["dependencies"]?.object?.entries ?? [] {
            // A choice that brings up more settings, which is the one way the form follows.
            guard rule.object?.entries.map(\.key) == ["oneOf"], let branches = rule["oneOf"]?.array else { return false }
            for branch in branches {
                // The form knows a branch by the choice it is for, and asks only for the settings the branch brings.
                guard let marker = branch["properties"]?[choice], marker["const"] != nil || marker["enum"] != nil,
                    (branch.object?.entries ?? []).allSatisfy({ ["properties", "required", "title", "description", "type"].contains($0.key) })
                else { return false }
                let brought = (branch["properties"]?.object?.entries ?? []).filter { !own.contains($0.key) }
                // One that says more about a setting from outside it would go unchecked.
                guard (branch["properties"]?.object?.entries ?? []).allSatisfy({ $0.key == choice || !own.contains($0.key) }) else { return false }
                let asked = branch["required"]?.array?.map(\.string) ?? []
                guard asked.allSatisfy({ name in name == choice || brought.contains { $0.key == name } }) else { return false }
                // A group there can have choices and lists of its own, which nothing checks.
                guard brought.allSatisfy({ $0.value["properties"] == nil && $0.value["type"] != "object" }) else { return false }
                settings += brought
            }
        }
        return settings.allSatisfy { name, child in
            if child["properties"] != nil || child["type"] == "object" { return showsAll(child) }
            if let choices = child["oneOf"]?.array, !choices.allSatisfy({ $0["const"] != nil }) { return false }
            return !["$ref", "anyOf", "allOf", "if", "then", "else", "not"].contains { child[$0] != nil } && kind(of: child, named: name) != nil
        }
    }

    /// Whether nothing is a value the setting can have, as `allowsNull` in src/settings/defaults.ts says. One that says
    /// nothing about its type can have any.
    private static func allowsNothing(_ schema: JSON) -> Bool {
        if let only = schema["const"] { return only == .null }
        if let values = schema["enum"]?.array { return values.contains(.null) }
        if let type = schema["type"] { return type == "null" || schema["nullable"] == true || type.array?.contains("null") == true }
        guard let choices = (schema["anyOf"] ?? schema["oneOf"])?.array else { return true }
        return choices.contains { $0.object == nil || allowsNothing($0) }
    }

    /// What a plugin starts with the first time it is enabled: its defaults, with a place for each group of settings and
    /// an empty list for each list, as the web and the standard admin UI give it. Nothing when it needs a setting that
    /// has no default, or when its schema says more than this form can check.
    public static func startingConfiguration(_ schema: JSON?) -> JSON? {
        var lists: [[String]] = []
        var isKnown = true
        /// The schema without its lists, and without a default of nothing, which the standard admin UI takes as no default.
        func plain(_ schema: JSON, _ path: [String]) -> JSON {
            guard var result = schema.object, let settings = schema["properties"]?.object else { return schema }
            let required = schema["required"]?.array?.compactMap(\.string) ?? []
            var kept = JSON.Object()
            for (name, child) in settings.entries {
                if child["type"] == "array" {
                    // An empty list is only a start for a list that may be empty.
                    let isEmpty = (child["minItems"]?.number ?? 0) == 0 && child["contains"] == nil && (child["default"]?.array ?? []).isEmpty
                    if !isEmpty || (child["default"] != nil && child["default"]?.array == nil) { isKnown = false }
                    lists.append(path + [name])
                    continue
                }
                var setting = plain(child, path + [name])
                if child["default"] == .null, !(required.contains(name) && allowsNothing(child)), var without = setting.object {
                    without["default"] = nil
                    setting = .object(without)
                }
                kept[name] = setting
            }
            result["properties"] = .object(kept)
            // What a choice brings is read the same way. A list or a group there stays, and is more than the form checks.
            if var choices = schema["dependencies"]?.object {
                for (choice, rule) in choices.entries {
                    guard var rule = rule.object, let branches = rule["oneOf"]?.array else { continue }
                    rule["oneOf"] = .array(branches.map { $0["properties"]?.object?.entries.contains { ["array", "object"].contains($0.value["type"]?.string) || $0.value["properties"] != nil } == true ? $0 : plain($0, path) })
                    choices[choice] = .object(rule)
                }
                result["dependencies"] = .object(choices)
            }
            return .object(result)
        }
        /// Whether each choice that was made is one the schema has settings for, as the schema asks.
        func choicesAreKnown(_ schema: JSON, _ path: [String], in values: JSON) -> Bool {
            for (choice, rule) in schema["dependencies"]?.object?.entries ?? [] {
                guard let made = values.read(path + [choice]) else { continue }
                let fitting = (rule["oneOf"]?.array ?? []).filter { branch in
                    branch["properties"]?[choice]?["const"] == made || branch["properties"]?[choice]?["enum"]?.array?.contains(made) == true
                }
                if fitting.count != 1 { return false }
            }
            return (schema["properties"]?.object?.entries ?? []).allSatisfy { name, child in
                child["properties"] == nil || choicesAreKnown(child, path + [name], in: values)
            }
        }
        let schema = plain(.object((schema?.object ?? JSON.Object()).merging(["type": "object"])), [])
        guard isKnown, showsAll(schema) else { return nil }
        let form = SchemaForm(schema: schema)
        var filled = form.filled(.object(JSON.Object()))
        func addGroups(_ schema: JSON, _ path: [String]) {
            for (name, child) in schema["properties"]?.object?.entries ?? [] where child["properties"] != nil || child["type"] == "object" {
                if filled.read(path + [name]) == nil { filled = filled.writing(.object(JSON.Object()), at: path + [name]) }
                addGroups(child, path + [name])
            }
        }
        addGroups(schema, [])
        guard form.errors(in: filled).isEmpty, choicesAreKnown(schema, [], in: filled) else { return nil }
        for path in lists { filled = filled.writing(.array([]), at: path) }
        return filled
    }

    /// The form of a page of settings, for what the server answered.
    public init(_ file: SettingsFile, for loaded: JSON, choices: [String: [String]] = [:]) {
        func words(_ kind: String) -> [String: String] {
            Dictionary(uniqueKeysWithValues: (file.json["errors"]?[kind]?.object?.entries ?? []).compactMap { key, value in
                value.string.map { (key, $0) }
            })
        }
        self.init(schema: file.schema(for: loaded, choices: choices), patternWords: words("pattern"), requiredWords: words("required"))
    }
}

extension JSON {
    /// This, with a value where the steps lead. Without a value, what is there is taken away.
    public func writing(_ value: JSON?, at path: [String]) -> JSON {
        var object = self.object ?? JSON.Object()
        object.write(path, value)
        // A group that the last value left stays out, so a form that someone put back equals what it started as.
        if value == nil {
            for depth in stride(from: path.count - 1, to: 0, by: -1) {
                let group = Array(path.prefix(depth))
                guard JSON.object(object).read(group)?.object?.keys.isEmpty == true else { break }
                object.write(group, nil)
            }
        }
        return .object(object)
    }

    /// What someone typed for a number: the number, nothing when it is empty, or the text when it isn't a number.
    public static func entered(number text: String) -> JSON? {
        let text = text.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: ",", with: ".")
        if text.isEmpty { return nil }
        return decimal(text).map(JSON.number) ?? .string(text)
    }

    /// A value as someone types it: a number without ".0", and text as it is.
    public var entry: String {
        switch self {
        case .string(let text): text
        case .number: text
        default: ""
        }
    }
}

/// The number that text writes in digits. `Double` alone would also read "0x10" and "nan".
func decimal(_ text: String) -> Double? {
    let text = text.trimmingCharacters(in: .whitespacesAndNewlines)
    guard text.range(of: #"^[-+]?([0-9]+\.?[0-9]*|\.[0-9]+)([eE][-+]?[0-9]+)?$"#, options: .regularExpression) != nil else { return nil }
    return Double(text).flatMap { $0.isFinite ? $0 : nil }
}

extension JSON {
    /// Whether two values hold the same, in whatever order their fields are.
    public func isSame(as other: JSON) -> Bool {
        switch (self, other) {
        case (.object(let a), .object(let b)):
            Set(a.keys) == Set(b.keys) && a.keys.allSatisfy { key in a[key]!.isSame(as: b[key]!) }
        case (.array(let a), .array(let b)): a.count == b.count && zip(a, b).allSatisfy { $0.isSame(as: $1) }
        default: self == other
        }
    }
}

private func plainText(of value: JSON) -> String { value.string ?? value.text }
private func written(_ number: Double) -> String { JSON.number(number).text }
