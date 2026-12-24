import Foundation
import Testing
@testable import SignalKCore

@Suite struct ClosedNotificationTests {
    private var boat = BoatNotifications()

    init() { hear("alarm") }

    private mutating func hear(_ state: String, id: String? = nil, createdAt: String? = nil, at time: String = "10:00", acknowledged: Bool = false) {
        var value: JSON.Object = ["state": .string(state), "message": "Anchor dragging", "status": .object(["acknowledged": .bool(acknowledged)])]
        value["id"] = id.map(JSON.string)
        value["createdAt"] = createdAt.map(JSON.string)
        let one = JSON.object(["path": "notifications.navigation.anchor", "value": .object(value)])
        boat.apply(Delta(.object(["updates": .array([.object(["timestamp": .string("2026-06-01T\(time):00Z"), "values": .array([one])])])])))
    }

    private var isClosed: Bool { boat.ordered.first.map { boat.closedIDs.contains($0.id) } ?? false }

    private mutating func close() { boat.close(boat.ordered[0]) }

    @Test mutating func staysClosedWhileItGoesOn() {
        #expect(!isClosed)
        close()
        hear("alarm", at: "10:05")
        #expect(isClosed)
    }

    @Test mutating func comesBackWhenItGetsMoreUrgent() {
        close()
        hear("warn")
        #expect(isClosed)
        hear("alarm")
        #expect(!isClosed)
    }

    @Test mutating func comesBackWhenItIsRaisedAgain() {
        close()
        hear("normal")
        hear("alarm")
        #expect(!isClosed)
        close()
        hear("alarm", acknowledged: true)
        hear("alarm")
        #expect(!isClosed)
    }

    @Test(arguments: [(id: "b", createdAt: "1"), (id: "a", createdAt: "2")]) mutating func comesBackAsAnother(_ next: (id: String, createdAt: String)) {
        hear("alarm", id: "a", createdAt: "1")
        close()
        hear("alarm", id: next.id, createdAt: next.createdAt)
        #expect(!isClosed)
    }

    @Test mutating func staysClosedOverAGap() {
        close()
        boat.startOver()
        hear("alarm")
        #expect(isClosed)
    }

    @Test mutating func comesBackWhenItChangedInAGap() {
        close()
        boat.startOver()
        hear("alarm", at: "10:05")
        #expect(!isClosed)
    }

    @Test mutating func closesOnlyWhatWasSeen() {
        let seen = boat.ordered[0]
        hear("emergency")
        boat.close(seen)
        #expect(!isClosed)
        boat.startOver()
        hear("alarm", at: "10:05")
        boat.close(seen)
        #expect(!isClosed)
    }
}

@Suite struct ToldTests {
    /// Which of these are news, one after another. "-" closes the app and opens it again.
    private func news(_ steps: (id: String, loudness: Int, createdAt: String?)...) throws -> [Bool] {
        var told = Told()
        return try steps.compactMap { step in
            guard step.id != "-" else {
                told = try JSONDecoder().decode(Told.self, from: JSONEncoder().encode(told))
                return nil
            }
            return told.tell(step.id, loudness: step.loudness, createdAt: step.createdAt)
        }
    }

    @Test func saysEachOnce() throws {
        #expect(try news(("anchor", 2, nil), ("anchor", 2, nil), ("-", 0, nil), ("anchor", 2, nil), ("depth", 2, nil)) == [true, false, false, true])
    }

    @Test func saysItAgainWhenItGetsLouder() throws {
        #expect(try news(("anchor", 2, nil), ("anchor", 1, nil), ("anchor", 2, nil)) == [true, false, true])
    }

    @Test func saysAnotherOneAtTheSamePlace() throws {
        let first = "2026-06-01T10:00:00Z"
        #expect(try news(("mob", 3, first), ("-", 0, nil), ("mob", 3, first), ("mob", 3, "2026-06-02T10:00:00Z")) == [true, false, true])
    }

    @Test func forgetsWhatIsOver() {
        var told = Told()
        _ = told.tell("anchor", loudness: 2, createdAt: nil)
        _ = told.tell("depth", loudness: 2, createdAt: nil)
        let over = told.forget { $0 == "anchor" }
        #expect(over == ["anchor"])
        let isAnchorNews = told.tell("anchor", loudness: 2, createdAt: nil)
        let isDepthNews = told.tell("depth", loudness: 2, createdAt: nil)
        #expect(isAnchorNews && !isDepthNews)
    }

    @Test func saysAnotherIDAgain() {
        var told = Told()
        let first = told.tell("anchor", loudness: 2, serverID: "a")
        let same = told.tell("anchor", loudness: 2, serverID: "a")
        let another = told.tell("anchor", loudness: 2, serverID: "b")
        #expect([first, same, another] == [true, false, true])
    }
}
