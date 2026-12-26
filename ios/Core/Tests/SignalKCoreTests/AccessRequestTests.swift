import Testing
@testable import SignalKCore

@Suite struct AccessRequestTests {
    private func read(_ text: String) throws -> AccessRequest? { AccessRequest(try JSON.parse(text)) }

    @Test func fromADevice() throws {
        let request = try #require(
            try read(
                """
                {"requestId":"1","accessIdentifier":"abc","accessDescription":" Galley tablet ","requestedPermissions":true,"permissions":"readwrite",
                "ip":"::ffff:192.168.1.23","clientRequest":{"accessRequest":{"clientId":"abc"}}}
                """))
        #expect(request.title == "Galley tablet wants access")
        #expect(request.wanted == .readwrite && request.permission == .readwrite)
        #expect(request.origin == "From 192.168.1.23 · abc")
    }

    /// The server gives every request a permission, which is only its own guess when the device named none.
    @Test func thatNamesNoPermission() throws {
        let request = try #require(try read(#"{"requestId":"1","accessIdentifier":"abc","accessDescription":7,"permissions":"readonly"}"#))
        #expect(request.title == "abc wants access")
        #expect(request.wanted == nil && request.permission == .readonly)
        #expect(try read(#"{"requestId":"1","accessIdentifier":"abc","requestedPermissions":true,"permissions":"captain"}"#)?.permission == .readonly)
    }

    @Test func fromAPerson() throws {
        let request = try #require(
            try read(
                """
                {"requestId":"1","accessIdentifier":"anna","accessDescription":"New User Request","ip":"10.0.0.2",
                "clientRequest":{"accessRequest":{"userId":"anna","password":"secret"}}}
                """))
        #expect(request.title == "anna wants an account")
        #expect(request.isPerson && request.origin == "From 10.0.0.2")
        #expect(!"\(request)".contains("secret"))
    }

    @Test func leavesOutWhatCannotBeAnswered() throws {
        #expect(AccessRequest.all(try JSON.parse(#"[{"requestId":"1"},{"requestId":"2","accessIdentifier":"b"}]"#))?.map(\.id) == ["2"])
        #expect(AccessRequest.all(try JSON.parse("[]")) == [])
        #expect(AccessRequest.all(try JSON.parse(#"{"error":"Busy"}"#)) == nil)
    }

    /// The server gives a device access for it, so its access can run out.
    @Test func isADeviceWhenItSaysBoth() throws {
        let request = try read(
            #"{"requestId":"1","accessIdentifier":"x","accessDescription":"Tablet","clientRequest":{"accessRequest":{"userId":"anna","password":"p","clientId":"x"}}}"#)
        #expect(request?.isPerson == false && request?.title == "Tablet wants access")
    }

    @Test func aDeviceThatCannotAnswerIsNotPressed() {
        #expect(Attempt(.reachingOut, makesSound: true).plain == Attempt(.shown, makesSound: true))
        #expect(Attempt(.sounding, makesSound: false).plain == Attempt(.shown, makesSound: false))
        #expect(Attempt(.listed, makesSound: false).plain == Attempt(.listed, makesSound: false))
    }
}
