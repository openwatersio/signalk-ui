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

    /// Whether the server takes a file of this name as a backup. It refuses any other before it has read the file.
    public static func isName(_ name: String) -> Bool { name.hasPrefix("signalk-") && (name.hasSuffix(".backup") || name.hasSuffix(".backup.zip")) }

    public static let naming = "A backup’s name starts with “signalk-” and ends with “.backup”."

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

        fileprivate var isComplete: Bool { state == "Complete" }
        fileprivate var hasFailed: Bool { state == "error" }
        fileprivate var isOver: Bool { isComplete || hasFailed }
    }

    private enum Step { case notAsked, asking, accepted, lost }

    private var step = Step.notAsked
    private var status: Status?
    /// Whether the connection that says how it goes was lost before the server had answered.
    private var hasMissed = false
    /// Whether the last restore failed, whoever asked for it.
    private var lastHasFailed = false

    public init() {}

    public mutating func ask() { (step, status, hasMissed) = (.asking, nil, false) }
    public mutating func accept() { if step == .asking { step = hasMissed ? .lost : .accepted } }
    /// The server refused it, or nobody follows it any more.
    public mutating func forget() { (step, status) = (.notAsked, nil) }

    /// The connection that says how it goes is gone. The server repeats only its last word on the next one, which can be
    /// that it is complete after a failure nobody heard.
    public mutating func lose() {
        guard status?.isOver != true else { return }
        if step == .asking { hasMissed = true }
        if step == .accepted { step = .lost }
    }

    /// Takes what the server says, and answers whether it means that a restart is needed.
    public mutating func hear(_ said: Status) -> Bool {
        // The server starts every copy before one can fail, so a copy after a failure is another restore's.
        if said.state == "Copying Files" { lastHasFailed = false }
        if said.hasFailed { lastHasFailed = true }
        follow(said)
        return said.isComplete && !lastHasFailed
    }

    private mutating func follow(_ said: Status) {
        guard step == .asking || step == .accepted else { return }
        // The server sends the last restore's end to whoever connects. It says that it is working on this one before it says
        // how it ended, so an end that comes first is the last one's. Only a failure to read the backup it unpacked comes
        // alone, after the answer.
        if status == nil, said.isComplete || step == .asking && said.hasFailed { return }
        // After a failure the server goes on, and says that it is complete. After an end, what it says is another restore's.
        if status?.isOver != true { status = said }
    }

    public var isDone: Bool { step == .accepted && status?.isComplete == true }
    public var isWorking: Bool { step == .asking || step == .accepted && status?.isOver != true }

    /// What went wrong, with the server's own words when it has any.
    public var problem: String? {
        if step == .lost { return "Can’t reach the server." }
        guard step == .accepted, let status, status.hasFailed else { return nil }
        return [Self.failure, status.message].compactMap(\.self).filter { !$0.isEmpty }.joined(separator: ". ")
    }

    public static let failure = "Couldn’t restore it"

    public var progress: String {
        guard let status else { return "Starting" }
        guard let percent = status.percent else { return status.state }
        return "\(status.state) · \(plain((percent + 0.5).rounded(.down)))%"
    }
}
