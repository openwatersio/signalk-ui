import Foundation
import Testing
@testable import SignalKCore

@Suite struct StandingTests {
    @Test func anEmergencyIsNeverSilenced() throws {
        func silenced(_ state: String) throws -> BoatNotification {
            let value = JSON.object([
                "state": .string(state), "id": "1", "message": "Adrift", "method": .array(["sound"]),
                "status": .object(["silenced": .bool(true), "canSilence": .bool(true)])
            ])
            return try #require(BoatNotification(path: "notifications.navigation.anchor", value: value))
        }
        #expect(try silenced("alarm").standing(now: .now) == "Alarm · silenced")
        let emergency = try silenced("emergency")
        #expect(emergency.standing(now: .now) == "Emergency")
        #expect(!emergency.canSilence)
    }
}
