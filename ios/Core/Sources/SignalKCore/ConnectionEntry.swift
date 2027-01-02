import Foundation

/// What someone enters in the form for a connection, and what is wrong with it.
public struct ConnectionEntry: Sendable, Equatable {
    /// The one that the form started from, as the server had it. A new one has none.
    public private(set) var connection: BoatConnection?
    public private(set) var start: JSON
    public var values: JSON
    public private(set) var errors: [String: String] = [:]
    /// How many times something wrong was found.
    public private(set) var checks = 0
    /// What Signal K's computer has, which the form offers.
    public var ports: [String] = []
    public var hasCanboat = false

    /// - Parameter start: What a new connection starts with.
    public init(_ start: JSON = .object([:])) { (self.start, values) = (start, start) }

    public var isChanged: Bool { !ConnectionForm.withoutEmpty(values).isSame(as: ConnectionForm.withoutEmpty(start)) }
    public var form: ConnectionForm { ConnectionForm(connection, ports: ports, hasCanboat: hasCanboat) }
    /// A connection's own page has the switch, and a new one has no such page yet.
    public var rows: SchemaForm { form.schemaForm(for: values, hasEnabled: connection == nil) }
    public var firstWrong: (row: String, title: String, error: String)? { rows.firstWrong(in: values, errors: errors) }

    /// Looks for what is wrong. Without any, it can be saved.
    public mutating func check() -> (row: String, title: String, error: String)? {
        errors = rows.errors(in: values)
        guard let wrong = firstWrong else { return nil }
        checks += 1
        return wrong
    }

    /// Takes what the rows of the form have. Another type or way of connecting changes more than itself.
    public mutating func take(_ new: JSON) {
        let before = values
        values = form.updated(before, to: new)
        // A setting that both show can be right in the other.
        if values["type"] != before["type"] || values["kind"] != before["kind"], !errors.isEmpty {
            let wrong = rows.errors(in: values)
            errors = errors.filter { wrong[$0.key] == $0.value }
        }
    }

    /// Shows the connection as it is by now, until someone changes something. From then on a save checks against what they saw.
    public mutating func follow(_ latest: BoatConnection) {
        guard connection == nil || latest != connection && !isChanged else { return }
        begin(with: latest)
    }

    /// Shows the connection as it is by now, such as once it was saved.
    public mutating func begin(with latest: BoatConnection) {
        connection = latest
        start = ConnectionForm(latest).start
        values = start
    }

    /// Goes on with what was entered, once a save was refused because the connection had changed. A token or a password that
    /// would go to another server than it was for has to be entered again, since its dots don't show which one it is.
    public mutating func move(to latest: BoatConnection) {
        guard let connection, latest != connection else { return }
        var next = ConnectionForm.moved(values, from: connection, to: latest)
        if ConnectionForm.givesSecretAway(values, moved: next, to: latest) {
            for name in ConnectionForm.secrets(next) { next = next.writing(.null, at: [name]) }
        }
        begin(with: latest)
        values = next
    }
}
