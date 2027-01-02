import Testing
@testable import SignalKCore

@Suite struct AccessTests {
    /// Signal K takes a request for access there, and nobody can ever approve it.
    @Test func aBoatWithoutAnyoneNeedsAnAdminFirst() throws {
        func access(_ more: String) throws -> Access {
            Access(try JSON.parse(#"{"authenticationRequired":true,"allowDeviceAccessRequests":true,\#(more)}"#))
        }
        let empty = try access(#""status":"notLoggedIn","noUsers":true"#)
        #expect(empty.needsFirstAdmin && empty.canSignIn && !empty.canAsk && !empty.needsSetupCode)
        #expect(try access(#""status":"notLoggedIn","noUsers":true,"securitySetupCodeRequired":true"#).needsSetupCode)
        // A device that was let in before the last user went is still in.
        #expect(try !access(#""status":"loggedIn","noUsers":true"#).needsFirstAdmin)
        let usual = try access(#""status":"notLoggedIn""#)
        #expect(usual.canAsk && !usual.needsFirstAdmin)
    }
}
