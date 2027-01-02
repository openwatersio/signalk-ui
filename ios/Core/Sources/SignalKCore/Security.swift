import Foundation

/// How a boat's security stands, which decides what its page offers. The web's page is src/pages/SecurityPage.tsx.
public enum BoatSecurity: Sendable, Equatable {
    /// Nobody has to sign in. A backup holds the users and devices from before security was disabled.
    case off(hasBackup: Bool)
    /// It was enabled, and Signal K has yet to restart.
    case turningOn
    /// Someone can disable it only with a password the server itself keeps.
    case on(canDisable: Bool)
    /// It was disabled, and Signal K has yet to restart.
    case turningOff
    /// Signal K was started with its admin set from outside, and takes no change.
    case fixed

    public var isOn: Bool {
        switch self {
        case .off, .turningOn: false
        case .on, .turningOff, .fixed: true
        }
    }

    /// With security on.
    ///
    /// - Parameters:
    ///   - config: The server's security settings.
    ///   - hasBackup: Nothing when the server didn't say, or is too old to disable security.
    ///   - me: The user name of who is signed in.
    public init(users: [BoatUser], config: JSON, hasBackup: Bool?, me: String?) {
        if users.isEmpty, hasBackup == true {
            self = .turningOff
        } else if config["immutableConfig"]?.bool == true {
            self = .fixed
        } else {
            self = .on(canDisable: hasBackup != nil && users.contains { $0.id == me && $0.isAdmin && !$0.isOIDC })
        }
    }

    /// With security off.
    public init(login: JSON, hasBackup: Bool?) {
        self = login["securityWasEnabled"]?.bool == true ? .turningOn : .off(hasBackup: hasBackup == true)
    }

    /// What to do once security was enabled.
    ///
    /// - Parameter name: The admin it was enabled with, where this device knows.
    public static func howToFinish(as name: String?) -> String {
        "Signal K can’t restart itself until security is enabled, so restart it the way you normally do. Then sign in\(name.map { " as \($0)" } ?? "")."
    }

    /// What is wrong with the first admin's name, or nothing.
    public static func problem(withFirstAdmin name: String) -> String? {
        if name.isEmpty { return "Enter a username" }
        if name.lowercased() == "new" || name.contains("/") || name.contains("\\") { return "Use a name other than “new”, without slashes" }
        return nil
    }

    /// The server's words for why security wasn't disabled. It names the user name too, which nobody typed.
    public static func problem(disabling words: String) -> String { words == "Invalid username or password" ? "That password isn’t right." : words }
}

/// Who security is enabled with.
public enum SecurityAdmin: Sendable, Equatable {
    /// The first one, which leaves behind everyone there was before.
    case new(name: String, password: String, anyoneCanRead: Bool)
    /// One from before security was disabled, who brings back the rest.
    case earlier(name: String, password: String)

    public var name: String {
        switch self {
        case .new(let name, _, _), .earlier(let name, _): name
        }
    }

    public var body: JSON {
        switch self {
        case .new(let name, let password, let anyoneCanRead):
            .object(["userId": .string(name), "password": .string(password), "allow_readonly": .bool(anyoneCanRead)])
        case .earlier(let name, let password):
            .object(["restore": .bool(true), "username": .string(name), "password": .string(password)])
        }
    }
}
