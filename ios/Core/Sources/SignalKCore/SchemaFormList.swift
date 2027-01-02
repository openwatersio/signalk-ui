import Foundation

/// The lists in a form: several of the same thing, each with a few settings of its own, such as the GPS antennas.
extension SchemaForm {
    /// One of the things in a list.
    public struct Item: Identifiable, Sendable, Equatable {
        /// Stays the same when another one is removed.
        public let id: String
        public let place: Int
        public let name: String
    }

    /// The form of one thing in a list, for a list that the apps can draw: of groups of settings, with no lists in them.
    /// A schema that says anything else, such as how many there can be, asks for something the form doesn't do. Android's
    /// rule is `isList` in SchemaForm.kt. It also takes lists of plain values, and a `description` of the list or of each
    /// thing in it, which have no place here.
    func itemForm(of schema: JSON) -> SchemaForm? {
        guard schema["type"] == "array", let items = schema["items"],
            Set(schema.object?.keys ?? []).isSubset(of: ["type", "title", "items", "default"]),
            schema["default"] == nil || schema["default"]?.array != nil,
            items["description"] == nil, Self.isDrawn(items)
        else { return nil }
        return SchemaForm(schema: items, requiredWords: requiredWords)
    }

    /// What a schema can say of a setting that the form draws or checks.
    private static let drawn: Set = [
        "type", "title", "description", "default", "enum", "oneOf", "format", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum",
        "minLength", "maxLength", "pattern", "$schema", "$id", "id", "examples", "x-choices"
    ]
    private static let numbers = ["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "minLength", "maxLength"]

    /// Whether the form draws all of a group in a list's item, or of the item itself.
    private static func isDrawn(_ group: JSON, isItem: Bool = true) -> Bool {
        guard Set(group.object?.keys ?? []).isSubset(of: ["type", "title", "description", "properties", "required", "$schema", "$id", "id", "examples"]),
            group["type"] == nil || group["type"] == "object",
            group["required"] == nil || group["required"]?.array != nil,
            // A group is saved once something in it is, so the form can't say what one that isn't there would need.
            isItem || group["required"] == nil && group["description"] == nil,
            let settings = group["properties"]?.object, !settings.keys.isEmpty
        else { return false }
        let required = group["required"]?.array ?? []
        return settings.entries.allSatisfy { name, setting in
            if setting["properties"] != nil || setting["type"] == "object" { return !required.contains(.string(name)) && isDrawn(setting, isItem: false) }
            return isSetting(setting, named: name)
        }
    }

    private static func isSetting(_ setting: JSON, named name: String) -> Bool {
        guard let object = setting.object, Set(object.keys).isSubset(of: drawn),
            setting["format"] == nil || setting["format"] == "password",
            setting["type"] == nil || setting["type"]?.string != nil,
            // Older drafts wrote some rules another way, such as an "exclusiveMinimum" of true.
            numbers.allSatisfy({ setting[$0] == nil || setting[$0]?.number != nil }),
            setting["pattern"] == nil || setting["pattern"]?.string != nil,
            setting["oneOf"] == nil && setting["enum"] == nil || isChoice(setting)
        else { return false }
        return kind(of: setting, named: name) != nil
    }

    /// Choices written as plain values, or each as one value with a title, that are all different. There can be none yet,
    /// as on a boat where nothing reports a position.
    private static func isChoice(_ setting: JSON) -> Bool {
        guard setting["oneOf"] == nil || setting["enum"] == nil, (numbers + ["pattern"]).allSatisfy({ setting[$0] == nil }) else { return false }
        let options = setting["oneOf"]?.array
        guard let values = setting["enum"]?.array ?? options?.compactMap({ $0["const"] }),
            options?.allSatisfy({ $0["const"] != nil && Set($0.object?.keys ?? []).isSubset(of: ["const", "title"]) }) ?? true
        else { return false }
        // A choice of another type than the setting's is one the schema refuses, and null is a setting nobody filled in.
        return Set(values.map(\.text)).count == values.count
            && values.allSatisfy { value in
                switch setting["type"]?.string {
                case nil: value != .null && value.array == nil && value.object == nil
                case "string": value.string != nil
                case "number": value.number != nil
                case "integer": value.number.map { $0 == $0.rounded() } ?? false
                case "boolean": value.bool != nil
                default: false
                }
            }
    }

    /// What is in a list now.
    public func items(of field: Field, in values: JSON) -> [Item] {
        guard case .list(let form) = field.kind else { return [] }
        var seen: [String: Int] = [:]
        return (values.read(field.path)?.array ?? []).enumerated().map { place, item in
            let text = item.text
            seen[text, default: 0] += 1
            return Item(id: "\(field.id) \(seen[text]!) \(text)", place: place, name: form.name(of: item, at: place))
        }
    }

    /// What to call a thing in a list: its own name if it has one, or the first text in it. A default says nothing about
    /// which one it is, so it isn't used. Nor is a choice that the schema writes, which says what a thing is like, as one of
    /// what the boat has (`x-choices`) says which it is. Nor is a secret, which a heading would show. Without a name it is
    /// numbered, as what the schema calls each one.
    private func name(of item: JSON, at place: Int) -> String {
        let texts = (item.object?.entries ?? []).compactMap { key, held -> (key: String, text: String)? in
            guard let listed = schema["properties"]?[key],
                listed["x-choices"] != nil || Self.kind(of: listed, named: key) == .text(isSecret: false),
                let text = held.string, !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty, listed["default"] != held
            else { return nil }
            return (key, text)
        }
        let named = texts.first { $0.key.range(of: "name|title|label", options: [.regularExpression, .caseInsensitive]) != nil }
        if let text = (named ?? texts.first)?.text { return text }
        let title = schema["title"]?.string ?? ""
        return "\(title.isEmpty ? "Item" : title) \(place + 1)"
    }

    /// The values with one more in a list, which starts with its defaults.
    public func adding(to field: Field, in values: JSON) -> JSON {
        guard case .list(let form) = field.kind else { return values }
        return values.writing(.array((values.read(field.path)?.array ?? []) + [form.filled(.object([:]))]), at: field.path)
    }

    /// The values without one of a list, and what is wrong with the rest at their new places.
    public func removing(_ place: Int, of field: Field, from values: JSON, errors: [String: String]) -> (values: JSON, errors: [String: String]) {
        guard var items = values.read(field.path)?.array, items.indices.contains(place) else { return (values, errors) }
        items.remove(at: place)
        var left = errors.filter { !$0.key.hasPrefix("\(field.id).") }
        for now in items.indices {
            let before = now < place ? now : now + 1
            for (id, error) in field.errors(at: before, in: errors) { left["\(field.id).\(now)\(id)"] = error }
        }
        return (values.writing(.array(items), at: field.path), left)
    }

    /// The first setting that is wrong: the row it is in, and what to say about it.
    public func firstWrong(in values: JSON, errors: [String: String]) -> (row: String, title: String, error: String)? {
        for field in groups(for: values).flatMap(\.fields) {
            if let error = errors[field.id] { return (field.id, field.title, error) }
            guard case .list(let form) = field.kind else { continue }
            for item in items(of: field, in: values) {
                let value = values.read(field.path)?.array?[item.place] ?? .null
                if let wrong = form.firstWrong(in: value, errors: field.errors(at: item.place, in: errors)) {
                    return (item.id, "\(item.name), \(wrong.title)", wrong.error)
                }
            }
        }
        return nil
    }
}

extension SchemaForm.Field {
    /// What is wrong with one thing in this list, by the `id` of its own settings.
    public func errors(at place: Int, in errors: [String: String]) -> [String: String] {
        let start = "\(id).\(place)"
        return Dictionary(uniqueKeysWithValues: errors.compactMap { key, error in
            key.hasPrefix("\(start).") ? (String(key.dropFirst(start.count)), error) : nil
        })
    }
}

extension JSON {
    /// This, with another value in place of one in a list. A place the list doesn't have changes nothing.
    public func replacing(_ place: Int, of path: [String], with value: JSON) -> JSON {
        guard var items = read(path)?.array, items.indices.contains(place) else { return self }
        items[place] = value
        return writing(.array(items), at: path)
    }
}
