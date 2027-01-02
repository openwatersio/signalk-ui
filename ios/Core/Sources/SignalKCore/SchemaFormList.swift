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

    /// The form of one thing in a list, for a list that the apps can draw: of things with single settings only. A schema
    /// that says anything else, such as how many there can be, asks for something the apps don't do.
    func itemForm(of schema: JSON) -> SchemaForm? {
        guard schema["type"] == "array", let items = schema["items"], items["type"] == "object",
            Set(schema.object?.keys ?? []).isSubset(of: ["type", "title", "items"]),
            Set(items.object?.keys ?? []).isSubset(of: ["type", "title", "required", "properties"]),
            let settings = items["properties"]?.object, !settings.keys.isEmpty,
            settings.entries.allSatisfy({ Self.kind(of: $0.value, named: $0.key) != nil })
        else { return nil }
        return SchemaForm(schema: items, requiredWords: requiredWords)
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

    /// What to call a thing in a list: its own name if it has one, or the first text in it. Without either it is numbered,
    /// as what the schema calls each one.
    private func name(of item: JSON, at place: Int) -> String {
        let texts = groups(for: item).flatMap(\.fields).filter { field in
            switch field.kind {
            case .text(let isSecret): !isSecret
            case .choice: field.schema["type"] == "string"
            default: false
            }
        }
        let named = texts.first { $0.path.last?.range(of: "name|title|label", options: [.regularExpression, .caseInsensitive]) != nil }
        if let field = named ?? texts.first, let text = item.read(field.path)?.string, !text.trimmingCharacters(in: .whitespaces).isEmpty,
            field.schema["default"] != .string(text)
        {
            guard case .choice(let choices) = field.kind else { return text }
            return choices.first { $0.value == .string(text) }?.title ?? text
        }
        return "\(schema["title"]?.string ?? "Item") \(place + 1)"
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
