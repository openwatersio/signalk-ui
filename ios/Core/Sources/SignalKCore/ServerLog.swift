import Foundation

/// What Signal K logs, and which of its parts log more. The web's page is src/pages/ServerLogPage.tsx.
public enum ServerLog {
    /// As many lines as the web keeps.
    public static let limit = 1000

    /// One thing the server logged.
    public struct Line: Sendable, Equatable {
        /// As the server wrote it.
        public let time: String
        public let text: String
        public let isError: Bool

        public init(time: String, text: String, isError: Bool = false) {
            self.time = time
            self.text = text
            self.isError = isError
        }

        init?(_ json: JSON?) {
            guard let row = json?["row"]?.string else { return nil }
            self.init(time: json?["ts"]?.string ?? "", text: ServerLog.plain(row), isError: json?["isError"]?.bool == true)
        }
    }

    /// Which parts of Signal K log more than usual, named the way the server names them, such as signalk-server:api:course.
    public struct Debug: Sendable, Equatable {
        public var enabled: [String]
        public var isRemembered: Bool

        public init(enabled: [String], isRemembered: Bool) {
            self.enabled = enabled
            self.isRemembered = isRemembered
        }

        init(_ json: JSON?) {
            self.init(
                enabled: (json?["debugEnabled"]?.string ?? "").split(separator: ",").map(String.init),
                isRemembered: json?["rememberDebug"]?.bool == true)
        }

        /// What the server takes for the whole list.
        public func body(setting part: String, _ isEnabled: Bool) -> JSON {
            let parts = isEnabled ? enabled + (enabled.contains(part) ? [] : [part]) : enabled.filter { $0 != part }
            return .object(["value": .string(parts.joined(separator: ","))])
        }

        /// The row that leads to them says how many log more.
        public var line: String {
            enabled.isEmpty ? "Useful when reporting a problem" : "For \(enabled.count) \(enabled.count == 1 ? "part" : "parts") of Signal K"
        }

        /// The parts to list. Ones turned on by hand may not be known to the server yet.
        public func parts(known: [String], matching find: String = "") -> [String] {
            let find = find.trimmingCharacters(in: .whitespaces).lowercased()
            return Set(enabled + known).filter { find.isEmpty || $0.lowercased().contains(find) }.sorted()
        }
    }

    /// What the server says on its stream that these pages show.
    public enum Event: Sendable, Equatable {
        case line(Line)
        case cleared
        case debug(Debug)

        public init?(_ message: JSON) {
            switch message["type"]?.string {
            case "LOG": if let line = Line(message["data"]) { self = .line(line) } else { return nil }
            case "LOG_CLEARED": self = .cleared
            case "DEBUG_SETTINGS": self = .debug(Debug(message["data"]))
            default: return nil
            }
        }
    }

    /// The server colors what it logs for a terminal.
    public static func plain(_ row: String) -> String {
        var text = row.replacing(/\u{1B}\[[0-9;]*m/, with: "")
        while let last = text.last, last.isWhitespace { text.removeLast() }
        return text
    }
}
