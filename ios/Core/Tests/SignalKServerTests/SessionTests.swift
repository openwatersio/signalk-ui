#if canImport(Darwin)
import Foundation
import SignalKCore
import Synchronization
import Testing

@testable import SignalKServer

private final class Pocket: Secrets {
    private let tokens = Mutex<[UUID: [String: String]]>([:])
    func token(for server: UUID, at address: String) -> String? { tokens.withLock { $0[server]?[address] } }
    func setToken(_ token: String?, for server: UUID, at address: String) { tokens.withLock { $0[server, default: [:]][address] = token } }
    func forget(_ server: UUID) { tokens.withLock { $0[server] = nil } }
}

@MainActor private func until(_ what: Comment, within limit: Double = 10, _ isDone: () -> Bool) async {
    let end = Date.now + limit
    while !isDone(), Date.now < end { try? await Task.sleep(for: .milliseconds(50)) }
    #expect(isDone(), what)
}

@MainActor private func session(_ index: Int = 0, secrets: Pocket = Pocket()) async throws -> Session {
    let arrival = try await reach([Live.addresses[index]])
    return Session(SavedServer(name: "Boat", arrival: arrival), secrets: secrets)
}

/// What an admin does in the stock UI.
private func admin(_ index: Int = 0) async throws -> Connection {
    let link = Connection(address: Live.addresses[index])
    let token = try await link.json(
        "/signalk/v1/auth/login", method: "POST", body: .object(["username": "admin", "password": "admin"]))["token"]
    return Connection(address: Live.addresses[index], token: token?.string)
}

@MainActor @Suite(.serialized, .enabled(if: Live.addresses.count == 2)) struct SessionTests {
    @Test func signsInAndReadsTheBoat() async throws {
        let session = try await session()
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        #expect(session.access?.canAsk == true)
        await #expect(throws: ServerError.self) { try await session.signIn(name: "admin", password: "wrong") }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        #expect(session.access?.isAdmin == true)
        await until("learns the boat's name") { session.server.name == "Aurora" }
        await until("lists the apps") { session.apps.value?.contains { $0.id == "@signalk/freeboard-sk" } == true }
        await until("asks about day and night") { session.conditions != nil }

        let reading = Task { await session.readData() }
        await until("loads the boat's data") { session.data.value?.items["navigation.position"] != nil }
        let heard = session.data.value?.items["navigation.position"]?.reading.heardAt ?? 0
        await until("follows its changes") { (session.data.value?.items["navigation.position"]?.reading.heardAt ?? 0) > heard }
        reading.cancel()

        session.signOut()
        await until("forgets the boat") { session.state == .needsSignIn && session.data.value == nil }
        session.stop()
    }

    @Test func isLetInByAnAdmin() async throws {
        let session = try await session()
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        let device = "Test \(UUID().uuidString.prefix(6))"
        func answer(_ how: String) async throws {
            let admin = try await admin()
            let requests = try await admin.json("/skServer/security/access/requests").array ?? []
            let id = try #require(requests.first { $0["accessDescription"]?.string == device }?["accessIdentifier"]?.string)
            _ = try await admin.json(
                "/skServer/security/access/requests/\(id)/\(how)", method: "PUT", body: .object(["permissions": "readwrite", "expiration": "1h"]))
        }
        try await session.ask(as: device)
        #expect(session.server.asked != nil)
        try await answer("denied")
        await until("hears it was turned down") { session.refusal == .denied && session.server.asked == nil }

        try await session.ask(as: device)
        // The app was closed meanwhile.
        session.stop()
        try await answer("approved")
        session.start()
        await until("gets in") { session.state == .open }
        #expect(session.access?.canWrite == true && session.access?.isAdmin == false)
        session.stop()
    }

    @Test func hearsThatARequestWasLost() async throws {
        let arrival = try await reach([Live.addresses[0]])
        var server = SavedServer(name: "Boat", arrival: arrival)
        server.asked = AskedAccess(address: arrival.address, href: "/signalk/v1/requests/\(UUID())", device: "Phone")
        let session = Session(server, secrets: Pocket())
        session.start()
        await until("gives up") { session.refusal == .lost && session.server.asked == nil }
        session.stop()
    }

    @Test func dropsASignInTheServerRefuses() async throws {
        let secrets = Pocket()
        var chosen: [Bool] = []
        let arrival = try await reach([Live.addresses[0]])
        let session = Session(SavedServer(name: "Boat", arrival: arrival), secrets: secrets) { _ in } onSignOut: { chosen.append($0) }
        secrets.setToken("not.a.token", for: session.id, at: arrival.address)
        secrets.setToken("elsewhere", for: session.id, at: Live.nowhere)
        session.start()
        await until("asks again") { session.state == .needsSignIn }
        #expect(session.isSignedOut && secrets.token(for: session.id, at: arrival.address) == nil)
        #expect(secrets.token(for: session.id, at: Live.nowhere) == "elsewhere")
        session.signOut()
        #expect(secrets.token(for: session.id, at: Live.nowhere) == nil && chosen == [false, true])
        session.stop()
    }

    @Test func keepsEachAddressItsOwnSignIn() async throws {
        let secrets = Pocket()
        let session = try await session(secrets: secrets)
        secrets.setToken("elsewhere", for: session.id, at: Live.nowhere)
        session.start()
        await until("asks") { session.state == .needsSignIn }
        #expect(session.token == nil && !session.isSignedOut)
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        #expect(session.token != nil && secrets.token(for: session.id, at: Live.nowhere) == "elsewhere")
        session.stop()
    }

    @Test func asksAgainWhenACertificateChanges() {
        let address = "https://127.0.0.1:9"
        let secrets = Pocket()
        let arrival = Arrival(address: address, vessel: "vessels.a")
        var forgets: [Bool] = []
        var server = SavedServer(name: "Boat", arrival: arrival, certificate: "one")
        server.asked = AskedAccess(address: address, href: "/request", device: "Phone")
        let session = Session(server, secrets: secrets) { _ in } onSignOut: { forgets.append($0) }
        secrets.setToken("secret", for: session.id, at: address)
        _ = session.add(arrival, certificate: "one")
        #expect(secrets.token(for: session.id, at: address) == "secret" && session.server.asked != nil && forgets.isEmpty)
        _ = session.add(arrival, certificate: "two")
        #expect(secrets.token(for: session.id, at: address) == nil && session.server.certificates[address] == "two")
        #expect(session.server.asked == nil && forgets == [true])
        session.stop()
    }

    @Test func keepsASignInFromAnotherBoat() async throws {
        let secrets = Pocket()
        let first = try await reach([Live.addresses[0]])
        var server = SavedServer(name: "Boat", arrival: first)
        server.addresses = [Live.addresses[1]]
        let session = Session(server, secrets: secrets)
        secrets.setToken("secret", for: session.id, at: Live.addresses[1])
        session.start()
        await until("notices") { session.state == .otherBoat }
        #expect(session.link == nil && secrets.token(for: session.id, at: Live.addresses[1]) == "secret")
        await #expect(throws: ServerError.self) { try await session.signIn(name: "admin", password: "admin") }
        session.stop()
    }

    @Test func hearsAnAlarmBeginAndEnd() async throws {
        let session = try await session()
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        let path = "notifications.test.\(UUID().uuidString.prefix(6))"
        let socket = try await admin().stream()
        socket.resume()
        func raise(_ state: String) async throws {
            let value = JSON.object(["state": .string(state), "method": .array(["visual", "sound"]), "message": "Anchor dragging"])
            let values = JSON.array([.object(["path": .string(path), "value": value])])
            try await socket.send(.string(JSON.object(["updates": .array([.object(["values": values])])]).text))
        }
        try await raise("alarm")
        await until("hears it") { session.notifications.contains { $0.path == path && $0.level == .alarm } }
        try await raise("normal")
        await until("hears it end") { !session.notifications.contains { $0.path == path } }
        socket.cancel()
        session.stop()
    }
}
#endif
