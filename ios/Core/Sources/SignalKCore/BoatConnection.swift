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

    public var isEnabled: Bool { fields["enabled"]?.bool != false }
    /// One with a pipeline of its own is set up by hand, in Signal K's settings file.
    public var isEditable: Bool { fields["editable"]?.bool != false }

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
        guard let type = fields["type"]?.string else { return "" }
        if type == "FileStream" { return "Playback from a file" }
        guard let known = Self.kinds[type] else { return type }
        return [known.title, fields["options"]?["type"]?.string.flatMap { known.ways[$0] }].compactMap(\.self).joined(separator: " · ")
    }

    private static let kinds: [String: (title: String, ways: [String: String])] = [
        "NMEA2000": ("NMEA 2000", [
            "ngt-1-canboatjs": "Actisense NGT-1, over USB",
            "ikonvert-canboatjs": "Digital Yacht iKonvert, over USB",
            "ydwg02-usb-canboatjs": "Yacht Devices YDNU-02 or YDWG-02, over USB",
            "ydwg02-canboatjs": "Yacht Devices YDWG-02 or YDEN-02, over TCP",
            "ydwg02-udp-canboatjs": "Yacht Devices YDWG-02 or YDEN-02, over UDP",
            "navlink2-tcp-canboatjs": "Digital Yacht NavLink 2, over TCP",
            "w2k-1-n2k-ascii-canboatjs": "Actisense W2K-1, N2K ASCII",
            "w2k-1-n2k-actisense-canboatjs": "Actisense W2K-1, Actisense format",
            "canbus-canboatjs": "CAN bus on Signal K’s computer (SocketCAN)",
            "maretron-ipg-canboatjs": "Maretron IPG100, over TCP",
            "n2k-ip-gateway-canboatjs": "Another gateway, over TCP",
            "canboat-csv-canboatjs": "canboat-pipeline, over TCP",
            "ngt-1": "Actisense NGT-1, over USB, read by canboat",
            "canbus": "CAN bus on Signal K’s computer, read by canboat",
        ]),
        "NMEA0183": ("NMEA 0183", [
            "serial": "Serial port or USB",
            "tcp": "TCP, from another device",
            "tcpserver": "TCP, sent to Signal K, usually on port 10110",
            "udp": "UDP",
            "gpsd": "gpsd",
        ]),
        "SignalK": ("Signal K", [
            "ws": "WebSocket",
            "wss": "Secure WebSocket",
            "tcp": "TCP",
            "udp": "UDP",
            "serial": "Serial port or USB",
        ]),
        "Seatalk": ("SeaTalk 1, through GPIO", [
            "gpiod": "gpiod",
            "pigpio": "pigpio",
        ]),
    ]
}

extension Housekeeping {
    /// How a connection is doing, from what the server last said about it.
    public func health(of connection: BoatConnection, rate: Double?) -> BoatConnection.Health { connection.health(statuses, rate: rate) }
}
