import Foundation
import Testing

@testable import SignalKCore

struct ClearableTests {
    private func canClear(_ status: String, id: String? = "7") throws -> Bool {
        let id = id.map { "\"id\":\"\($0)\"," } ?? ""
        let value = try JSON.parse(Data("{\"state\":\"alarm\",\(id)\"message\":\"Anchor dragging\",\"status\":\(status)}".utf8))
        return try #require(BoatNotification(path: "notifications.navigation.anchor", value: value)).canClear
    }

    @Test func anAcknowledgedOneThatSignalKLetsGoCanBeCleared() throws {
        #expect(try canClear(#"{"canClear":true,"acknowledged":true,"acknowledgedAt":"2026-06-01T10:01:00Z"}"#))
    }

    @Test func oneThatStillWaitsCant() throws {
        #expect(try !canClear(#"{"canClear":true,"acknowledged":false}"#))
        // Signal K keeps the time on one that got worse.
        #expect(try !canClear(#"{"canClear":true,"acknowledged":false,"acknowledgedAt":"2026-06-01T10:01:00Z"}"#))
    }

    @Test func oneSignalKHoldsOnToCant() throws {
        #expect(try !canClear(#"{"canClear":false,"acknowledged":true}"#))
        #expect(try !canClear(#"{"acknowledged":true}"#))
    }

    @Test func oneWithoutAnIDCant() throws {
        #expect(try !canClear(#"{"canClear":true,"acknowledged":true}"#, id: nil))
    }
}
