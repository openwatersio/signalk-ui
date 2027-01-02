import Foundation

/// One of the ways instruments reach Signal K, as an admin set it up.
public struct BoatConnection: Sendable, Equatable {
    public let id: String
    /// Everything the server has about it. Saving a change sends all of it back, as Signal K replaces the whole.
    public let fields: JSON.Object

    public init?(_ json: JSON) {
        guard let fields = json.object, let id = fields["id"]?.string else { return nil }
        (self.id, self.fields) = (id, fields)
    }

    public var type: String { fields["type"]?.string ?? "" }
    /// What its type and its way of connecting need, with that way as "type".
    public var options: JSON.Object { fields["options"]?.object ?? [:] }
    public var isEnabled: Bool { fields["enabled"]?.bool != false }
    /// One with a pipeline of its own is set up by hand, in Signal K's settings file.
    public var isEditable: Bool { fields["editable"]?.bool != false }

    /// Whether it is to another Signal K server that can be asked for access, and has none yet.
    public var lacksAccess: Bool {
        let values = ConnectionForm.withoutEmpty(ConnectionForm.values(of: self))
        return ConnectionForm.sendsToken(values) && values["host"] != nil && values["port"] != nil && values["token"] == nil
    }

    /// The web UI's address for it.
    public var page: String { "\(Self.listPage)/\(id.asWebPathPart)" }
    public static let listPage = "/settings/connections"
    public static let addPage = "\(listPage)/new"

    public func enabled(_ isEnabled: Bool) -> BoatConnection {
        var fields = fields
        fields["enabled"] = .bool(isEnabled)
        return BoatConnection(id: id, fields: fields)
    }

    /// What to send to save it in place of the one with this ID.
    public var saved: JSON {
        var fields = fields
        fields["originalId"] = .string(id)
        return .object(fields)
    }

    private init(id: String, fields: JSON.Object) { (self.id, self.fields) = (id, fields) }

    /// How a connection is doing.
    public struct Health: Sendable, Equatable {
        public let text: String
        public let isProblem: Bool
    }

    /// - Parameter rate: How many updates come in each second, once Signal K has said.
    func health(_ statuses: [Housekeeping.Status]?, rate: Double?) -> Health {
        let status = statuses?.first { $0.isConnection && $0.id == id }
        if !isEnabled { return Health(text: "Disabled", isProblem: false) }
        if status?.isError == true { return Health(text: status?.message ?? "", isProblem: true) }
        let flow = rate.map { $0 == 0 ? "No data coming in" : "\(Int(exactly: $0.rounded()) ?? 0) updates a second" }
        let text = [flow, status?.message].compactMap(\.self).filter { !$0.isEmpty }.joined(separator: " · ")
        return Health(text: text.isEmpty ? kind : text, isProblem: rate == 0)
    }

    /// What it connects to, and how.
    public var kind: String {
        guard let known = ConnectionTable.shared.about(type) else { return type }
        return [known["title"], known["kinds"]?[options["type"]?.string ?? ""]?["title"]].compactMap { $0?.string }.joined(separator: " · ")
    }
}

extension Housekeeping {
    /// How a connection is doing, from what the server last said about it.
    public func health(of connection: BoatConnection, rate: Double?) -> BoatConnection.Health { connection.health(statuses, rate: rate) }
}
