#if canImport(Darwin)
import Foundation
import SignalKCore
import Testing

@testable import SignalKServer

/// What the Security page asks the server, against a boat that is only pretended.
@MainActor @Suite struct SecurityRequestsTests {
    @MainActor private final class Boat {
        var answers: [String: JSON] = [
            "/skServer/security/users": .array([.object(["userId": "admin", "type": "admin"])]),
            "/skServer/security/hasBackup": .object(["hasBackup": .bool(false)]),
            "/skServer/security/config": .object(["expiration": "1d"]),
            "/skServer/loginStatus": .object(["status": "notLoggedIn", "authenticationRequired": .bool(false)]),
        ]
        var failing: [String: ServerError] = [:]
        /// What it answers once, and then fails.
        var failingNext: [String: ServerError] = [:]
        /// Why a password can't be sent.
        var refusal: ServerError?
        /// Why not, once something was asked.
        var refusalNext: ServerError?
        var asked: [String] = []

        var requests: SecurityRequests {
            SecurityRequests { [self] in
                asked.append("confirm")
                if let refusal { throw refusal }
            } ask: { [self] path, method, body in
                asked.append([method, path, body?.text].compactMap { $0 }.joined(separator: " "))
                if let error = failing[path] { throw error }
                failing[path] = failingNext[path]
                refusal = refusal ?? refusalNext
                return answers[path] ?? "OK"
            }
        }
        var sent: [String] { asked.filter { $0.hasPrefix("POST") } }

        func disableSecurity() {
            answers["/skServer/security/users"] = .array([])
            answers["/skServer/security/hasBackup"] = .object(["hasBackup": .bool(true)])
        }
    }

    private let old = ServerError(status: 404, message: "Not found")
    private let down = ServerError(status: 500, message: "Disk full")

    @Test func readsSecurityThatIsOn() async throws {
        let boat = Boat()
        #expect(try await boat.requests.security(isOpen: false, me: "admin") == .on(canDisable: true))
        boat.answers["/skServer/security/config"] = .object(["immutableConfig": .bool(true)])
        #expect(try await boat.requests.security(isOpen: false, me: "admin") == .fixed)
        boat.disableSecurity()
        #expect(try await boat.requests.security(isOpen: false, me: "admin") == .turningOff)
        #expect(boat.sent.isEmpty)
    }

    @Test func withoutAnAnswerAboutABackupItCannotBeDisabled() async throws {
        let boat = Boat()
        for error in [old, down] {
            boat.failing["/skServer/security/hasBackup"] = error
            #expect(try await boat.requests.security(isOpen: false, me: "admin") == .on(canDisable: false))
        }
    }

    @Test func readsSecurityThatIsOff() async throws {
        let boat = Boat()
        #expect(try await boat.requests.security(isOpen: true, me: nil) == .off(hasBackup: false))
        boat.answers["/skServer/security/hasBackup"] = .object(["hasBackup": .bool(true)])
        #expect(try await boat.requests.security(isOpen: true, me: nil) == .off(hasBackup: true))
        boat.failing["/skServer/security/hasBackup"] = old
        #expect(try await boat.requests.security(isOpen: true, me: nil) == .off(hasBackup: false))
        // Without the answer, someone could start over without knowing that an earlier admin is there.
        boat.failing["/skServer/security/hasBackup"] = down
        await #expect(throws: down) { try await boat.requests.security(isOpen: true, me: nil) }
        boat.answers["/skServer/loginStatus"] = .object(["status": "notLoggedIn", "securityWasEnabled": .bool(true)])
        #expect(try await boat.requests.security(isOpen: true, me: nil) == .turningOn)
    }

    @Test func aPageFromSomethingInBetweenIsNoAnswer() async {
        for path in ["users", "config"] {
            let boat = Boat()
            boat.answers["/skServer/security/\(path)"] = "<html>Sign in</html>"
            await #expect(throws: ServerError.self) { try await boat.requests.security(isOpen: false, me: "admin") }
        }
        for path in ["/skServer/loginStatus", "/skServer/security/hasBackup"] {
            let boat = Boat()
            boat.answers[path] = "<html>Sign in</html>"
            await #expect(throws: ServerError.self) { try await boat.requests.security(isOpen: true, me: nil) }
        }
    }

    @Test func enables() async throws {
        let boat = Boat()
        try await boat.requests.enable(with: .new(name: "anna", password: "x", anyoneCanRead: true))
        try await boat.requests.enable(with: .earlier(name: "anna", password: "x"))
        #expect(boat.asked == [
            "confirm", #"POST /skServer/enableSecurity {"userId":"anna","password":"x","allow_readonly":true}"#,
            "confirm", #"POST /skServer/enableSecurity {"restore":true,"username":"anna","password":"x"}"#,
        ])
    }

    @Test func disablesAfterConfirmingTheBoatAndLookingAtTheUsers() async throws {
        let boat = Boat()
        try await boat.requests.disable(as: "admin", password: "x")
        #expect(boat.asked == ["confirm", "GET /skServer/security/users", "confirm", #"POST /skServer/disableSecurity {"username":"admin","password":"x"}"#])
    }

    @Test func sendsNothingToAnotherBoat() async {
        let boat = Boat()
        let refusal = ServerError(status: nil, message: "Another boat")
        boat.refusal = refusal
        await #expect(throws: refusal) { try await boat.requests.disable(as: "admin", password: "x") }
        await #expect(throws: refusal) { try await boat.requests.enable(with: .earlier(name: "anna", password: "x")) }
        #expect(boat.asked == ["confirm", "confirm"])
    }

    @Test func sendsNoPasswordOnceAnotherBoatComesAfterTheLookAtTheUsers() async {
        let boat = Boat()
        let refusal = ServerError(status: nil, message: "Another boat")
        boat.refusalNext = refusal
        await #expect(throws: refusal) { try await boat.requests.disable(as: "admin", password: "x") }
        #expect(boat.asked == ["confirm", "GET /skServer/security/users", "confirm"])
    }

    /// A second look at the backup that fails would show a form, and saving it would stop Signal K.
    @Test func onceItIsBeingDisabledNothingMoreIsAsked() async throws {
        let boat = Boat()
        boat.disableSecurity()
        boat.failingNext["/skServer/security/hasBackup"] = down
        #expect(try await boat.requests.security(isOpen: false, me: "admin") == .turningOff)
        #expect(boat.asked == ["GET /skServer/security/users", "GET /skServer/security/hasBackup"])
    }

    /// Nothing may change security between disabling it and the restart.
    @Test func changesNothingWhileSecurityIsBeingDisabled() async {
        let boat = Boat()
        boat.disableSecurity()
        let wait = ServerError(status: nil, message: "Signal K has to restart first.")
        await #expect(throws: wait) { try await boat.requests.disable(as: "admin", password: "x") }
        await #expect(throws: wait) { try await boat.requests.checkStillOn() }
        // Nor when it can't tell.
        boat.failing["/skServer/security/hasBackup"] = down
        await #expect(throws: down) { try await boat.requests.disable(as: "admin", password: "x") }
        #expect(boat.sent.isEmpty)
    }
}
#endif
