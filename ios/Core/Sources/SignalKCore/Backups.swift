import Foundation

/// Backups of what Signal K keeps, and putting one back. The web's page is src/pages/BackupsPage.tsx.
public enum Backups {
    /// The page of the web UI.
    public static let address = "/settings/backups"
    public static let checkPath = "/skServer/validateBackup"
    public static let restorePath = "/skServer/restore"
    /// What a restart is for after a restore, in the web's words.
    public static let restart = "Restored backup"

    public static func path(includingPlugins: Bool) -> String { "/skServer/backup?includePlugins=\(includingPlugins)" }

    /// What a checked backup holds, or nothing when the answer is something else. It comes as plain text, but it's JSON.
    public static func contents(_ answer: JSON) -> [String]? { answer.array.map { $0.compactMap(\.string) } }

    /// What the server is asked to put back. It knows a folder by its name with the slash.
    public static func request(restoring names: [String]) -> JSON {
        var body = JSON.Object()
        for name in names { body[name] = .bool(true) }
        return .object(body)
    }

    /// What one of the names in a backup holds, for those people will recognize.
    public static func description(of name: String) -> String? { descriptions[name.hasSuffix("/") ? String(name.dropLast()) : name] }

    private static let descriptions = [
        "settings.json": "Server options and connections",
        "security.json": "Users, devices and security",
        "security-secret.key": "The key that keeps people signed in",
        "baseDeltas.json": "The boat’s details",
        "defaults.json": "The boat’s details, as older versions keep them",
        "priorities.json": "Source priority",
        "plugin-config-data": "Plugin settings",
        "appstore-cache": "The plugin store’s list, saved for use offline",
        "serverState": "Things Signal K remembers between restarts",
        "package.json": "Which plugins and apps are installed",
        "node_modules": "Plugins and apps themselves",
        "applicationData": "Apps’ saved data",
        "resources": "Routes, waypoints and other resources",
        "unitpreferences": "Unit presets and other unit settings"
    ]
}

/// How a restore is going, from what the server was asked and what it has said since.
public struct Restore: Sendable, Equatable {
    public enum Step: Sendable { case notAsked, asking, accepted }

    /// What the server says of the restore under way, or of the last one.
    public struct Status: Sendable, Equatable {
        let state: String
        let message: String?
        let percent: Double?

        public init?(_ data: JSON?) {
            guard let state = data?["state"]?.string else { return nil }
            self.state = state
            message = data?["message"]?.string
            // It is "-" before there is any.
            percent = data?["percentComplete"]?.number
        }

        public var isComplete: Bool { state == "Complete" }
        fileprivate var hasFailed: Bool { state == "error" }
    }

    private let step: Step
    private let status: Status?

    public init(_ step: Step, _ status: Status?) { (self.step, self.status) = (step, status) }

    public var isDone: Bool { step == .accepted && status?.isComplete == true }
    public var hasFailed: Bool { step == .accepted && status?.hasFailed == true }
    public var isWorking: Bool { step == .asking || step == .accepted && !isDone && !hasFailed }

    /// The server's own words for what went wrong.
    public var problem: String? { hasFailed ? status?.message : nil }

    public var progress: String {
        guard let status else { return "Starting" }
        guard let percent = status.percent else { return status.state }
        return "\(status.state) · \(plain((percent + 0.5).rounded(.down)))%"
    }
}
