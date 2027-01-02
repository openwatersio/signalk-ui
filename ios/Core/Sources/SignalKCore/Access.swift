/// What the server lets this device do, from its answer to `/skServer/loginStatus`.
public struct Access: Sendable, Equatable {
    /// With security off, everyone is an admin.
    public let isOpen: Bool
    public let isSignedIn: Bool
    public let canRead: Bool
    public let canWrite: Bool
    public let isAdmin: Bool
    /// Whether a device can ask an admin to approve it, with no password.
    public let canAsk: Bool
    /// Who is signed in. A device that asked for access is named by its ID.
    public let name: String?
    /// The single sign-on the boat uses, if any.
    public let singleSignOn: String?

    /// Whether the server keeps what this person arranges, such as dashboards of their own.
    public var keepsOwn: Bool { isSignedIn && canWrite }

    public var canSignIn: Bool { !isOpen && !isSignedIn }

    /// Whether an answer is the server's at all. A proxy can answer in its place, and that says nothing about a sign-in.
    public static func isAnswer(_ login: JSON) -> Bool { login["status"]?.string != nil }

    public init(_ login: JSON) {
        isOpen = login["authenticationRequired"]?.bool == false
        isSignedIn = !isOpen && login["status"]?.string == "loggedIn"
        let level = isSignedIn ? login["userLevel"]?.string : nil
        isAdmin = isOpen || level == "admin"
        canWrite = isAdmin || level == "readwrite"
        canRead = isOpen || isSignedIn || login["readOnlyAccess"]?.bool == true
        canAsk = !isOpen && !isSignedIn && login["allowDeviceAccessRequests"]?.bool == true
        name = isSignedIn ? login["username"]?.string : nil
        singleSignOn = login["oidcEnabled"]?.bool == true ? login["oidcProviderName"]?.string ?? "single sign-on" : nil
    }
}
