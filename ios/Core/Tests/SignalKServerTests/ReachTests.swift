#if canImport(Darwin)
import Foundation
import SignalKCore
import Testing

@testable import SignalKServer

/// Two servers to test against, such as those `npm run server` starts, with the user admin and the password admin.
enum Live {
    static let addresses = (ProcessInfo.processInfo.environment["SIGNALK_TEST_SERVERS"] ?? "").split(separator: ",").map(String.init)
    /// The first server again, behind a certificate it made for itself.
    static let secure = ProcessInfo.processInfo.environment["SIGNALK_TEST_SECURE_SERVER"]
    static let nowhere = "http://127.0.0.1:9"
}

@Suite struct SavedServerTests {
    @Test func reachesAHostOneWay() {
        var server = SavedServer(
            name: "Boat", arrival: Arrival(address: "https://signalk.local:3443", vessel: "vessels.a"), certificate: "abc")
        server.signedInAt = ["https://signalk.local:3443"]
        server.add("https://boat.example.com")
        #expect(server.addresses == ["https://boat.example.com", "https://signalk.local:3443"])
        server.add("http://signalk.local:3000")
        #expect(server.addresses == ["http://signalk.local:3000", "https://boat.example.com"])
        #expect(server.certificates.isEmpty && server.signedInAt.isEmpty)
    }
}

@Suite(.enabled(if: Live.addresses.count == 2)) struct ReachTests {
    @Test func namesTheBoatBeforeSigningIn() async throws {
        let arrival = try await reach([Live.nowhere, Live.addresses[0]])
        #expect(arrival.address == Live.addresses[0])
        #expect(arrival.vessel.hasPrefix("vessels."))
    }

    @Test func prefersTheFirstThatAnswers() async throws {
        #expect(try await reach(Live.addresses).address == Live.addresses[0])
        #expect(try await reach(Live.addresses.reversed()).address == Live.addresses[1])
    }

    @Test func passesOverAnotherBoat() async throws {
        let second = try await reach([Live.addresses[1]])
        #expect(try await reach(Live.addresses, vessel: second.vessel) == second)
        await #expect(throws: ReachError.otherBoat) { try await reach([Live.addresses[0]], vessel: second.vessel) }
    }

    @Test(.enabled(if: Live.secure != nil)) func believesOnlyTheCertificateItWasToldTo() async throws {
        let address = try #require(Live.secure)
        var certificate: Certificate?
        do throws(ReachError) { _ = try await reach([address]) } catch .unknownCertificate(let found, _) { certificate = found }
        let fingerprint = try #require(certificate?.fingerprint)
        let first = try await reach([Live.addresses[0]])
        #expect(try await reach([address], vessel: first.vessel, certificates: [address: fingerprint]).address == address)
        await #expect(throws: ReachError.changedCertificate(try #require(certificate), address: address)) {
            try await reach([address], certificates: [address: String(repeating: "0", count: 64)])
        }
        // Plain HTTP answers too, and isn't taken instead.
        await #expect(throws: ReachError.changedCertificate(try #require(certificate), address: address)) {
            try await reach([Live.addresses[0], address], certificates: [address: String(repeating: "0", count: 64)])
        }
        #expect(try await reach([Live.addresses[0], address], certificates: [address: fingerprint]).address == Live.addresses[0])
    }

    @Test func saysWhenNothingAnswers() async {
        await #expect(throws: ReachError.unreachable) { try await reach([Live.nowhere]) }
    }
}
#endif
