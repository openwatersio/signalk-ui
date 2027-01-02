#if canImport(Darwin)
import Foundation
import Network
import Synchronization
import Testing

@testable import SignalKCore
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
    @Test func writesToTheBoat() async throws {
        let way = try await Way(to: Live.addresses[0])
        // From the start, so that no connection stays open past an answer that is given later.
        way.answer("/nothing", with: "{}")
        let arrival = try await reach([way.address])
        let session = Session(SavedServer(name: "Boat", arrival: arrival), secrets: Pocket())
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }

        let pump = "/signalk/v1/api/vessels/self/electrical/switches/bilge-pump/state"
        func put() async throws { try await session.put(.bool(true), at: "electrical.switches.bilge-pump.state") }
        // Nothing on the test server takes it, and the server says so.
        let refusal = await #expect(throws: ServerError.self) { try await put() }
        #expect(refusal?.message == "PUT not supported for electrical.switches.bilge-pump.state")
        way.answer(pump, with: #"{"state": "COMPLETED", "statusCode": 200}"#)
        try await put()
        #expect(way.asked.contains("PUT \(pump)"))
        // One that takes its time is asked about until it is over.
        way.answer(pump, with: #"{"state": "PENDING", "statusCode": 202, "href": "/signalk/v1/requests/1"}"#, status: 202)
        way.answer("/signalk/v1/requests/1", with: #"{"state": "COMPLETED", "statusCode": 502, "message": "The relay did not answer"}"#)
        await #expect(throws: ServerError(status: 502, message: "The relay did not answer")) { try await put() }
        #expect(way.asked.contains("GET /signalk/v1/requests/1"))
        for answer in [#"{"hello": true}"#, #"{"state": "COMPLETED", "statusCode": 1e20}"#] {
            way.answer(pump, with: answer)
            await #expect(throws: ServerError(status: nil, message: "The server answered with something else.")) { try await put() }
        }
        // Once the connection is gone, another boat can have the address, and nothing more is asked there.
        way.answer(pump, with: #"{"state": "PENDING", "statusCode": 202, "href": "/signalk/v1/requests/2"}"#, status: 202)
        let last = Task { try await put() }
        try await Task.sleep(for: .milliseconds(300))
        session.stop()
        await #expect(throws: ServerError(status: nil, message: "Can’t reach the server.")) { try await last.value }
        #expect(!way.asked.contains("GET /signalk/v1/requests/2"))
    }

    @Test func signsInAndReadsTheBoat() async throws {
        let session = try await session()
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        #expect(session.access?.canAsk == true)
        await #expect(throws: ServerError.self) { try await session.signIn(name: "admin", password: "wrong") }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        #expect(session.access?.isAdmin == true)
        await until("learns what the boat's settings need") { session.hasWebUI != nil }
        #expect(session.serverVersion?.wholeMatch(of: /\d+\.\d+\..+/) != nil)
        await until("learns the boat's name") { session.server.name == "Aurora" }
        await until("lists the apps") { session.home.value?.installed.contains { $0.id == "@signalk/freeboard-sk" } == true }
        await until("asks about day and night") { session.conditions != nil }

        let reading = Task { await session.readData() }
        await until("loads the boat's data") { session.data.value?.items["navigation.position"] != nil }
        let heard = session.data.value?.items["navigation.position"]?.reading.heardAt ?? 0
        await until("follows its changes") { (session.data.value?.items["navigation.position"]?.reading.heardAt ?? 0) > heard }
        reading.cancel()

        session.signOut()
        // Nothing raised, and known to be so, takes this boat's alarms off the lock screen.
        #expect(session.notifications.isEmpty && session.hasSaidNotifications)
        await until("forgets the boat") { session.state == .needsSignIn && session.data.value == nil }
        session.stop()
    }

    /// While the app is away someone else may answer, so nothing gets louder until the boat is heard again.
    @Test func isBehindOnceItStops() async throws {
        let session = try await session()
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("has heard what the boat raises") { session.state == .open && !session.isCatchingUp }
        session.stop()
        try await Task.sleep(for: .milliseconds(500))
        #expect(session.isCatchingUp)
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
        await until("hears it was denied") { session.refusal == .denied && session.server.asked == nil }

        try await session.ask(as: device)
        // The app was closed meanwhile.
        session.stop()
        try await answer("approved")
        session.start()
        await until("gets in") { session.state == .open }
        #expect(session.access?.canWrite == true && session.access?.isAdmin == false)
        session.stop()
    }

    @Test func aLateAnswerChangesNothing() async throws {
        for leave in [Session.discard, Session.signOut] {
            let session = try await session()
            session.start()
            await until("asks for a sign-in") { session.state == .needsSignIn }
            let asking = Task { try await session.ask(as: "Late \(UUID().uuidString.prefix(6))") }
            // A server this near answers before the next look.
            while !session.isAsking { await Task.yield() }
            leave(session)()
            try await asking.value
            #expect(session.server.asked == nil)
            session.stop()
        }
    }

    @Test func aRemovedBoatTakesNoSignIn() async throws {
        let secrets = Pocket()
        let session = try await session(secrets: secrets)
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        let signingIn = Task { try await session.signIn(name: "admin", password: "admin") }
        // Long enough to be on its way, and shorter than the server takes over a password.
        try await Task.sleep(for: .milliseconds(20))
        // The app removes a boat in these two steps. If the server was quick, the sign-in is already kept.
        session.discard()
        secrets.forget(session.id)
        try await signingIn.value
        #expect(secrets.token(for: session.id, at: Live.addresses[0]) == nil)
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
        // The app can be closed before anyone sees that, and this device still counts on alarms.
        let kept = try JSONDecoder().decode(SavedServer.self, from: JSONEncoder().encode(session.server))
        #expect(kept.hasSignedIn && !session.isVisitor)
        session.signOut()
        #expect(!session.server.hasSignedIn)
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
        await until("hears that all have come", within: 3) { session.hasSaidNotifications }
        func isClosed() -> Bool { session.notifications.contains { $0.path == path && session.closedIDs.contains($0.id) } }
        session.close(try #require(session.notifications.first { $0.path == path }))
        #expect(isClosed())
        session.stop()
        session.start()
        await until("connects again") { session.link != nil && session.state == .open }
        try await Task.sleep(for: .seconds(2))
        #expect(isClosed())
        session.stop()
        try await raise("normal")
        try await raise("alarm")
        session.start()
        await until("shows one raised while away") { session.notifications.contains { $0.path == path } && !isClosed() }
        let raised = try #require(session.notifications.first { $0.path == path })
        #expect(session.answers(to: raised) == [.acknowledge, .silence])
        try await session.answer(raised, with: .silence)
        await until("hears that it is silenced") { session.notifications.first { $0.path == path }?.isSilenced == true }
        let silenced = try #require(session.notifications.first { $0.path == path })
        #expect(session.answers(to: silenced) == [.acknowledge])
        try await session.answer(silenced, with: .acknowledge)
        await until("hears that someone has seen it") { session.notifications.first { $0.path == path }?.isAcknowledged == true }
        try await raise("normal")
        await until("hears it end") { !session.notifications.contains { $0.path == path } }
        socket.cancel()
        session.stop()
    }

    @Test func clearsOnlyWhatIsStillAcknowledged() async throws {
        let session = try await session()
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        let boat = try await admin()
        let api = "/signalk/v2/api/notifications"
        let message = "Hatch is open \(UUID().uuidString.prefix(6))"
        let raised = try await boat.json(api, method: "POST", body: .object(["state": "warn", "message": .string(message)]))
        let id = try #require(raised["id"]?.string)
        func heard() -> BoatNotification? { session.notifications.first { $0.serverID == id } }
        func acknowledge() async throws -> BoatNotification {
            let before = heard()?.acknowledgedAt
            _ = try await boat.data("\(api)/\(id)/acknowledge", method: "POST")
            await until("hears that someone has seen it") { heard()?.canClear == true && heard()?.acknowledgedAt != before }
            return try #require(heard())
        }
        await until("hears it") { heard() != nil }
        #expect(!session.answers(to: try #require(heard())).contains(.clear))
        let acknowledged = try await acknowledge()
        #expect(session.answers(to: acknowledged) == [.clear])

        // Signal K would clear it at any level, so the check is here.
        _ = try await boat.data("\(api)/\(id)", method: "PUT", body: .object(["state": "emergency"]))
        await until("hears it get worse") { heard()?.level == .emergency && heard()?.isAcknowledged == false }
        await #expect(throws: ServerError.self) { try await session.answer(acknowledged, with: .clear) }
        let again = try await acknowledge()
        // The row that was touched is from before it got worse.
        await #expect(throws: ServerError.self) { try await session.answer(acknowledged, with: .clear) }
        try await Task.sleep(for: .milliseconds(500))
        #expect(heard() != nil)

        try await session.answer(again, with: .clear)
        await until("hears it end") { heard() == nil }
        // One that has ended needs nothing more.
        try await session.answer(again, with: .clear)
        session.stop()
    }

    /// The boat's answer was on its way when the boat went away. What was heard last stays on screen.
    @Test func clearsNothingOnceTheBoatIsAway() async throws {
        let way = try await Way(to: Live.addresses[0])
        let api = "/signalk/v2/api/notifications"
        // From the start, so that no request shares a connection that was opened before the answer below is there.
        way.answer("\(api)/none", with: "{}")
        let session = Session(SavedServer(name: "Boat", arrival: try await reach([way.address])), secrets: Pocket())
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        let boat = try await admin()
        let message = "Hatch is open \(UUID().uuidString.prefix(6))"
        let raised = try await boat.json(api, method: "POST", body: .object(["state": "warn", "message": .string(message)]))
        let id = try #require(raised["id"]?.string)
        func heard() -> BoatNotification? { session.notifications.first { $0.serverID == id } }
        _ = try await boat.data("\(api)/\(id)/acknowledge", method: "POST")
        await until("hears that someone has seen it") { heard()?.canClear == true }
        let acknowledged = try #require(heard())
        let time = try #require(acknowledged.acknowledgedAt)

        // The app asks with the dashes of the ID escaped. Longer than a connection that went quiet takes to be noticed.
        let asked = "\(api)/\(id.replacing("-", with: "%2D"))"
        way.answer(asked, with: #"{"value":{"state":"warn","status":{"acknowledged":true,"acknowledgedAt":"\#(time)"}}}"#, after: 20)
        let clearing = Task { try await session.answer(acknowledged, with: .clear) }
        try await Task.sleep(for: .milliseconds(200))
        way.isOpen = false
        await until("notices", within: 20) { session.state == .lost }
        await #expect(throws: ServerError(status: nil, message: "Can’t reach the server.")) { try await clearing.value }
        #expect(way.asked.contains("GET \(asked)"))
        #expect(!way.asked.contains("DELETE \(asked)"))
        #expect(heard() != nil)
        session.stop()
        _ = try await boat.data("\(api)/\(id)", method: "DELETE")
    }

    @Test func answersARequestForAccess() async throws {
        let (admin, device) = (try await session(), try await session())
        admin.start()
        device.start()
        await until("asks for a sign-in") { admin.state == .needsSignIn && device.state == .needsSignIn }
        try await admin.signIn(name: "admin", password: "admin")
        await until("knows who is asking") { admin.requests.value != nil }
        #expect(!device.answersRequests)
        let name = "Test \(UUID().uuidString.prefix(6))"
        func request() -> AccessRequest? { admin.requests.value?.first { $0.title == "\(name) wants access" } }

        try await device.ask(as: name)
        await until("hears of it") { request() != nil }
        try await admin.answer(try #require(request()), approves: false, permission: .readwrite, expiration: .never)
        #expect(request() == nil)
        await until("hears the no") { device.refusal == .denied }

        try await device.ask(as: name)
        await until("hears of the next") { request() != nil }
        #expect(request()?.wanted == .readwrite)
        // Less than it asked for.
        try await admin.answer(try #require(request()), approves: true, permission: .readonly, expiration: .day)
        await until("gets in") { device.access?.isSignedIn == true && device.state == .open }
        #expect(device.access?.canWrite == false)
        admin.signOut()
        guard case .waiting = admin.requests else { return #expect(Bool(false), "Still says who asked") }
        admin.stop()
        device.stop()
    }

    private func signedInAdmin(at address: String = Live.addresses[0]) async throws -> Session {
        let admin = Session(SavedServer(name: "Boat", arrival: try await reach([address])), secrets: Pocket())
        admin.start()
        await until("asks for a sign-in") { admin.state == .needsSignIn }
        try await admin.signIn(name: "admin", password: "admin")
        await until("connects") { admin.state == .open }
        return admin
    }

    @Test func addsChangesAndRemovesAUser() async throws {
        let admin = try await signedInAdmin()
        // A name the address has to carry whole.
        let name = "Test Ünï \(UUID().uuidString.prefix(6))"
        func user() async throws -> BoatUser? { try await admin.people().users.first { $0.id == name } }
        func signsIn(with password: String) async -> Bool {
            let body = JSON.object(["username": .string(name), "password": .string(password)])
            return (try? await Connection(address: Live.addresses[0]).json("/signalk/v1/auth/login", method: "POST", body: body))?["token"]?.string != nil
        }

        try await admin.add(user: name, password: "first", permission: .readonly)
        #expect(try await user()?.type == "readonly")
        #expect(try await admin.people().isTurningOff == false)
        #expect(await signsIn(with: "first"))

        try await admin.save(user: name, permission: .readwrite, password: nil)
        #expect(try await user()?.type == "readwrite")
        #expect(await signsIn(with: "first"), "No new password keeps the old one")

        try await admin.save(user: name, permission: nil, password: "second")
        #expect(await signsIn(with: "second"))
        #expect(try await user()?.type == "readwrite", "A new password alone leaves what they may do as the server has it")
        #expect(await !signsIn(with: "first"))

        try await admin.remove(user: name)
        #expect(try await user() == nil)
        #expect(await !signsIn(with: "second"))
        admin.stop()
    }

    @Test func renamesAndRemovesADevice() async throws {
        let (admin, device) = (try await signedInAdmin(), try await session())
        device.start()
        await until("asks for a sign-in") { device.state == .needsSignIn }
        await until("knows who is asking") { admin.requests.value != nil }
        let name = "Test \(UUID().uuidString.prefix(6))"
        func request() -> AccessRequest? { admin.requests.value?.first { $0.title == "\(name) wants access" } }
        try await device.ask(as: name)
        await until("hears of it") { request() != nil }
        try await admin.answer(try #require(request()), approves: true, permission: .readonly, expiration: .day)
        await until("gets in") { device.access?.isSignedIn == true && device.state == .open }

        let listed = try #require(try await admin.accessDevices().first { $0.name == name })
        #expect(listed.permissions == "readonly")
        #expect(listed.accessUntil().hasPrefix("Expires "))
        func now() async throws -> AccessDevice? { try await admin.accessDevices().first { $0.id == listed.id } }

        try await admin.save(device: listed.id, permission: .readwrite, name: "\(name) renamed")
        #expect(try await now()?.name == "\(name) renamed")
        #expect(try await now()?.permissions == "readwrite")
        try await admin.save(device: listed.id, permission: nil, name: "\(name) again")
        #expect(try await now()?.name == "\(name) again")
        #expect(try await now()?.permissions == "readwrite", "A new name alone leaves what it may do as the server has it")

        try await admin.remove(device: listed.id)
        #expect(try await now() == nil)
        admin.stop()
        device.stop()
    }

    /// Security was disabled and Signal K has yet to restart: it has put its users away.
    @Test func changesNoUserOrDeviceWhileSecurityIsBeingDisabled() async throws {
        let way = try await Way(to: Live.addresses[0])
        way.answer("/skServer/security/users", with: "[]")
        way.answer("/skServer/security/hasBackup", with: #"{"hasBackup":true}"#)
        let admin = try await signedInAdmin(at: way.address)
        #expect(try await admin.people() == People(users: [], isTurningOff: true))
        let restartFirst = ServerError(status: nil, message: "Signal K has to restart first.")
        await #expect(throws: restartFirst) { try await admin.add(user: "never", password: "x", permission: .admin) }
        await #expect(throws: restartFirst) { try await admin.remove(device: "never") }
        #expect(!way.asked.contains { $0.contains("/security/") && !$0.hasPrefix("GET ") })

        // An older server has nothing to say about it, and can't disable security.
        way.answer("/skServer/security/hasBackup", with: "Not found", status: 404)
        #expect(try await admin.people() == People(users: [], isTurningOff: false))
        admin.stop()
    }

    /// The page was opened while there was another admin, who has lost it since. The server would remove its last one.
    @Test func keepsTheOnlyAdminWhoeverElseChangedSince() async throws {
        let way = try await Way(to: Live.addresses[0])
        way.answer("/skServer/security/users", with: #"[{"userId":"admin","type":"admin"},{"userId":"never","type":"readonly"}]"#)
        let admin = try await signedInAdmin(at: way.address)
        let isYou = ServerError(status: nil, message: "This is you. Sign in as another admin to change it.")
        await #expect(throws: isYou) { try await admin.remove(user: "admin") }
        await #expect(throws: isYou) { try await admin.save(user: "admin", permission: .readonly, password: nil) }
        way.answer("/skServer/security/users", with: #"[{"userId":"only","type":"admin"},{"userId":"never","type":"readonly"}]"#)
        let isOnly = ServerError(status: nil, message: "This is the only admin. Make someone else an admin first.")
        await #expect(throws: isOnly) { try await admin.remove(user: "only") }
        await #expect(throws: isOnly) { try await admin.save(user: "only", permission: .readwrite, password: "x") }
        #expect(!way.asked.contains { $0.contains("/security/") && !$0.hasPrefix("GET ") })
        admin.stop()
    }

    @Test func readsAndSavesTheSourcePriority() async throws {
        let admin = try await signedInAdmin()
        let saved = try await admin.priorities()
        let groups = try await admin.sourceGroups()
        _ = await admin.sourceNames()
        let longer = Priorities.delay(of: saved) + 6_000
        let result = await Task { @MainActor in
            try await admin.save(priorities: Priorities.toServer(saved: saved, groups: groups, changed: [], delay: longer))
            let now = try await admin.priorities()
            #expect(Priorities.delay(of: now) == longer)
            #expect(now["groups"] == saved["groups"], "A group nobody put in order isn’t saved")
            #expect(now["overrides"] == saved["overrides"])
        }.result
        await #expect(throws: Never.self) { try await admin.save(priorities: saved) }
        try result.get()
        #expect(try await admin.priorities() == saved)
        admin.stop()
    }

    @Test func ignoresCoursesFromInstrumentsWhenTold() async throws {
        let admin = try await signedInAdmin()
        let before = try #require(try await admin.ignoresInstrumentCourses())
        let result = await Task { @MainActor in
            try await admin.ignoreInstrumentCourses(!before)
            #expect(try await admin.ignoresInstrumentCourses() == !before)
        }.result
        await #expect(throws: Never.self) { try await admin.ignoreInstrumentCourses(before) }
        try result.get()
        #expect(try await admin.ignoresInstrumentCourses() == before)
        admin.stop()
    }

    @Test func choosesUnits() async throws {
        let (admin, config, own) = (try await admin(), "/signalk/v1/unitpreferences/config", "/signalk/v1/applicationData/user/unitpreferences/1.0.0")
        let custom = "/signalk/v1/unitpreferences/presets/custom/test-\(UUID().uuidString.lowercased())"
        let (boatBefore, ownBefore) = (try await admin.json(config), try await admin.json(own))
        let result = await Task { @MainActor in try await chooseUnits(admin: admin, own: own, custom: custom) }.result
        // The test may have deleted it already. One that can't be put back doesn't stop the next.
        _ = try? await admin.json(custom, method: "DELETE")
        for (path, method, body) in [(config, "PUT", boatBefore), (own, "POST", ownBefore)] {
            await #expect(throws: Never.self) { _ = try await admin.json(path, method: method, body: body) }
        }
        try result.get()
    }

    private func chooseUnits(admin: Connection, own: String, custom: String) async throws {
        let session = try await session()
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        #expect(session.units == nil)
        try await session.signIn(name: "admin", password: "admin")
        await until("knows the units") { session.units != nil }
        let before = try #require(session.units?.boat)
        try await session.chooseUnits(nil)
        #expect(session.units?.own == nil)
        await session.loadUnitSamples()
        #expect(session.unitSamples["nautical-metric"] == "kn · m · °C · mbar")

        let reading = Task { await session.readData() }
        func speed() -> String? { session.data.value?.items["navigation.speedOverGround"]?.text }
        try await session.chooseUnits("nautical-metric")
        await until("reads a speed") { speed()?.hasSuffix("kn") == true }
        try await session.chooseUnits("metric")
        #expect(session.units?.own == "metric" && session.units?.boat == before)
        await until("shows it in the new units") { speed()?.hasSuffix("km/h") == true }
        reading.cancel()

        try await session.setBoatUnits("metric")
        #expect(session.units?.boat == "metric")
        try await session.setBoatUnits(before)

        // Chosen on another device, then deleted by an admin.
        var preset = try #require(try await admin.json("/signalk/v1/unitpreferences/presets/metric").object)
        preset["name"] = "Test units"
        _ = try await admin.json(custom, method: "PUT", body: .object(preset))
        _ = try await admin.json(
            own, method: "POST", body: .array([.object(["op": "add", "path": "/activePreset", "value": .string(String(custom.split(separator: "/").last!))])]))
        await until("hears of it") { session.units?.currentName == "Test units" }
        _ = try await admin.json(custom, method: "DELETE")
        try await session.setBoatUnits(before)
        await until("goes back to the boat's") { session.units?.own == nil }
        try await session.chooseUnits(nil)
        try await session.chooseUnits(nil)

        let units = session.units
        session.stop()
        await #expect(throws: ServerError.self) { try await session.chooseUnits("metric") }
        #expect(session.units == units)
        session.signOut()
        #expect(session.units == nil && session.unitSamples.isEmpty)
        session.stop()
    }

    @Test func managesConnectionsAsTheyAreByNow() async throws {
        let session = try await session()
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        await session.loadConnections()
        #expect(session.connections.list.value == nil)
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        let admin = try await admin()
        // Nothing sends to it.
        let id = "test \(UUID().uuidString.prefix(6))", path = "/skServer/providers"
        let made = try JSON.parse(#"{"id":"\#(id)","type":"NMEA0183","enabled":true,"logging":false,"options":{"type":"udp","port":"41999","kept":[1.5,{"a":null}]}}"#)
        _ = try await admin.json(path, method: "POST", body: made)
        func there() async throws -> JSON? { try await admin.json(path).array?.first { $0["id"]?.string == id } }
        let before = try #require(try await there())
        await session.loadConnections()
        func shown() -> BoatConnection? { session.connections.list.value?.first { $0.id == id } }
        #expect(shown()?.isEnabled == true)

        let keeping = Task { await session.keepHousekeeping() }
        await until("hears that nothing comes in") { shown().map(session.health)?.isProblem == true }
        keeping.cancel()
        await keeping.value
        #expect(session.connections.rates.isEmpty, "Nobody was there to hear another number")

        // Someone else changes its port, which enabling and disabling it leaves alone.
        var changed = try #require(before.object), options = try #require(before["options"]?.object)
        options["port"] = "41998"
        (changed["options"], changed["originalId"]) = (.object(options), .string(id))
        _ = try await admin.json("\(path)/\(id.asPathPart)", method: "PUT", body: .object(changed))
        try await session.setEnabled(false, connection: id)
        #expect(shown()?.isEnabled == false)
        let after = try await there()
        #expect(after?["enabled"] == false)
        #expect(after?["options"] == .object(options))
        try await session.setEnabled(true, connection: id)
        #expect(try await there()?["enabled"] == true)

        try await session.name(" Mast ", source: "\(id).GP")
        #expect(session.connections.sources.title(of: "\(id).GP") == "Mast")
        #expect(try await admin.json("/skServer/sourceAliases")["\(id).GP"] == "Mast")
        try await session.name("", source: "\(id).GP")
        #expect(session.connections.sources.title(of: "\(id).GP") == "GPS")
        #expect(try await admin.json("/skServer/sourceAliases")["\(id).GP"] == nil)

        try await session.removeConnection(id)
        #expect(shown() == nil)
        #expect(try await there() == nil)
        await #expect(throws: ServerError(status: nil, message: "The connection has changed.")) { try await session.setEnabled(true, connection: id) }
        session.signOut()
        #expect(session.connections.list.value == nil)
        session.stop()
    }

    /// A list that can't be read says why, and one that was read before stays.
    @Test func saysWhyThereAreNoConnections() async throws {
        let way = try await Way(to: Live.addresses[0]), path = "/skServer/providers"
        way.answer(path, with: "<html>")
        let session = Session(SavedServer(name: "Boat", arrival: try await reach([way.address])), secrets: Pocket())
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        await session.loadConnections()
        guard case .failed("The server answered with something else.") = session.connections.list else {
            Issue.record("It says nothing")
            return
        }
        way.answer(path, with: #"[{"id":"gps","type":"NMEA0183"},{"id":"by hand","editable":false}]"#)
        await session.loadConnections()
        way.answer(path, with: #"{"message":"Disk full"}"#, status: 500)
        await session.loadConnections()
        #expect(session.connections.list.value?.map(\.id) == ["gps", "by hand"])
        // A save that fails leaves it as it was, and says why.
        way.answer(path, with: #"[{"id":"gps","type":"NMEA0183"},{"id":"by hand","editable":false}]"#)
        way.answer("\(path)/gps", with: #"{"message":"Disk full"}"#, status: 500)
        await #expect(throws: ServerError(status: 500, message: "Disk full")) { try await session.setEnabled(false, connection: "gps") }
        #expect(session.connections.list.value?.first?.isEnabled == true)
        // One set up by hand has more than the server says, which a save would lose.
        await #expect(throws: ServerError(status: nil, message: "The connection has changed.")) { try await session.setEnabled(false, connection: "by hand") }
        #expect(!way.asked.contains { $0.hasPrefix("PUT") && $0.contains("hand") })
        session.stop()
    }

    /// The server gives the answer to whichever asked first, so a no goes to both.
    @Test func approvesNoneOfTwoWithTheSameName() async throws {
        let session = try await session()
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("knows who is asking") { session.requests.value != nil }
        let name = "same-\(UUID().uuidString.prefix(6))"
        func waiting() -> [AccessRequest] { session.requests.value?.filter { $0.identifier == name } ?? [] }
        let anyone = Connection(address: session.address)
        let admin = try await admin()
        for body: JSON in [
            .object(["clientId": .string(name), "description": "Tablet", "permissions": "readwrite"]),
            .object(["userId": .string(name), "password": "secret"])
        ] { _ = try await anyone.json("/signalk/v1/access/requests", method: "POST", body: body) }
        await until("hears of both") { waiting().count == 2 }
        #expect(waiting().map(\.isPerson) == [false, true])
        let person = try #require(waiting().last)
        await #expect(throws: ServerError.self) { try await session.answer(person, approves: true, permission: .admin, expiration: .never) }
        #expect(waiting().count == 2)
        try await session.answer(person, approves: false, permission: .readonly, expiration: .never)
        #expect(waiting().isEmpty)
        let left = try await admin.json("/skServer/security/access/requests")
        #expect(AccessRequest.count(named: name, in: left) == 0, "One is still there to approve")
        // The one that was on the screen is gone, whoever has the name next.
        _ = try await anyone.json("/signalk/v1/access/requests", method: "POST", body: .object(["clientId": .string(name), "description": "Another"]))
        await until("hears of the next") { waiting().count == 1 }
        await #expect(throws: ServerError.self) { try await session.answer(person, approves: true, permission: .admin, expiration: .never) }
        #expect(waiting().count == 1)
        try await session.answer(try #require(waiting().first), approves: false, permission: .readonly, expiration: .never)
        #expect(waiting().isEmpty)
        session.stop()
    }

    /// The server is answered for, so that nothing is installed: what a stranger published doesn't run on this computer.
    @Test func asksForAnInstallAndSaysHowItGoes() async throws {
        let (package, ask) = ("signalk-anchoralarm-plugin", "/skServer/appstore/install-with-deps")
        let way = try await Way(to: Live.addresses[1])
        way.answer(ask, with: #"{"error": "No such plugin: \#(package)"}"#, status: 404)
        let session = Session(SavedServer(name: "Boat", arrival: try await reach([way.address])), secrets: Pocket())
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        let keeping = Task { await session.keepHousekeeping() }
        defer {
            keeping.cancel()
            session.stop()
        }
        await until("hears what the store has", within: 60) { !session.plugins.isStorePending }
        let offered = try #require(session.plugins.all.first { $0.id == package })
        #expect(offered.installed == nil && offered.change == nil)
        #expect(!session.isStoreOffline)

        // What the server says when it refuses is what someone reads.
        let refusal = await #expect(throws: ServerError.self) { try await session.install(package, version: offered.version) }
        #expect(refusal?.message == "No such plugin: \(package)")

        #expect(session.installsAsked.isEmpty)
        func asked(_ request: String) -> Int { way.asked.filter { $0 == request }.count }

        // A page from something in between is no answer, and the store couldn't be read after it either, so whether
        // it is on its way isn't known. Nothing is asked twice meanwhile, and Signal K isn't restarted.
        let store = "/skServer/appstore/available/"
        way.answer(ask, with: #""<html>Bad gateway</html>""#, status: 502)
        way.answer(store, with: "{}", status: 503)
        way.answer("/skServer/restart", with: "{}")
        await #expect(throws: ServerError.self) { try await session.install(package, version: offered.version) }
        #expect(session.installsAsked == [package] && session.isInstalling && session.isStoreOffline)
        try await session.install(package, version: offered.version)
        #expect(asked("POST \(ask)") == 2)
        await session.restartServer()
        #expect(asked("PUT /skServer/restart") == 0)

        // What the store lists settles nothing for one whose answer was lost: Signal K looks the package up before it
        // queues it, and a failure it lists can be an earlier try's. Only npm's log for that version does.
        let log = "/skServer/appstore/installLog/\(package)"
        way.answer(store, with: #"{"available": [{"name": "\#(package)", "version": "9.9.9"}], "installed": [], "updates": [], "installing": [{"name": "\#(package)", "installFailed": true}]}"#)
        await until("reads the store again", within: 20) { !session.isStoreOffline }
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        way.answer(log, with: #"{"log": "added 1 package", "code": 0, "version": "\#(offered.version)"}"#)
        await until("hears from npm's log that it finished", within: 20) { session.installsAsked.isEmpty }
        // A page in place of the server's answer is no answer either. The log Signal K had before it was asked is the
        // earlier try's, and settles nothing.
        way.answer(store, with: #"{"available": [{"name": "\#(package)", "version": "9.9.9"}], "installed": [], "updates": [], "installing": []}"#)
        way.answer(ask, with: #""<html>Sign in</html>""#)
        await #expect(throws: ServerError.self) { try await session.install(package, version: offered.version) }
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package] && asked("POST \(ask)") == 3)
        // npm ended by a signal has a code of nothing, which is a result too.
        way.answer(log, with: #"{"log": "killed", "code": null, "version": "\#(offered.version)"}"#)
        await until("hears from npm's log that it was ended", within: 20) { session.installsAsked.isEmpty }
        // A try that ends just as the one before did is told apart once npm was seen at work on it.
        await #expect(throws: ServerError.self) { try await session.install(package, version: offered.version) }
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        way.answer(log, with: #"{"log": "", "version": "\#(offered.version)"}"#)
        await session.reloadHousekeeping()
        way.answer(log, with: #"{"log": "killed", "code": null, "version": "\#(offered.version)"}"#)
        await until("hears that the same happened again", within: 20) { session.installsAsked.isEmpty }
        // One that waits its turn still has the earlier try's log, which goes on settling nothing when a later answer
        // from the store leaves the package out.
        let plain = #"{"available": [{"name": "\#(package)", "version": "9.9.9"}], "installed": [], "updates": [], "installing": []}"#
        way.answer(ask, with: #"{"queued": ["\#(package)"]}"#)
        way.answer(store, with: #"{"available": [], "installed": [], "updates": [], "installing": [{"name": "\#(package)", "isWaiting": true, "pendingVersion": "\#(offered.version)"}]}"#)
        try await session.install(package, version: offered.version)
        way.answer(store, with: plain)
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        way.answer(log, with: #"{"log": "added 1 package", "code": 0, "version": "\#(offered.version)"}"#)
        await until("hears that it finished after its turn", within: 20) { session.installsAsked.isEmpty }
        // When something else than Signal K says there is no log, a finished one found later can be the earlier try's.
        way.answer(log, with: #""<html>Not found</html>""#, status: 404)
        way.answer(store, with: #"{"available": [], "installed": [], "updates": [], "installing": [], "storeAvailable": false}"#)
        try await session.install(package, version: offered.version)
        way.answer(log, with: #"{"log": "added 1 package", "code": 0, "version": "\#(offered.version)"}"#)
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        way.answer(log, with: #"{"log": "", "version": "\#(offered.version)"}"#)
        await session.reloadHousekeeping()
        way.answer(log, with: #"{"log": "added 1 package", "code": 0, "version": "\#(offered.version)"}"#)
        await until("hears that it finished once npm had begun", within: 20) { session.installsAsked.isEmpty }
        way.answer(store, with: plain)
        await session.reloadHousekeeping()
        // Without knowing what the log said before, what it says after couldn't be told from the earlier try's, so
        // nothing is asked. A page from something in between is no log either.
        let before = asked("POST \(ask)")
        for (answer, status) in [("{}", 503), (#""<html>Sign in</html>""#, 200), (#"{"log": "", "code": "unknown"}"#, 200)] {
            way.answer(log, with: answer, status: status)
            await #expect(throws: ServerError.self) { try await session.install(package, version: offered.version) }
            #expect(session.installsAsked.isEmpty && asked("POST \(ask)") == before)
        }
        way.answer(log, with: #"{"error": "No install log for \#(package)"}"#, status: 404)

        // The server looks a package up before it lists it as changing. A restart meanwhile would cut the install off.
        way.answer(ask, with: #"{"queued": ["\#(package)"]}"#, after: 2)
        let asking = Task { try await session.install(package, version: offered.version) }
        await until("asks for it") { session.installsAsked == [package] }
        await session.restartServer()
        #expect(session.serverRestart == nil && asked("PUT /skServer/restart") == 0)
        way.answer(store, with: #"{"available": [{"name": "\#(package)", "version": "9.9.9"}], "installed": [], "updates": [], "installing": [{"name": "\#(package)", "isInstalling": true}]}"#)
        try await asking.value
        #expect(asked("POST \(ask)") == 7)
        // It is read again at once, without waiting for an event. One the store lists as under way stays asked for,
        // since a later answer can leave it out, as when the server is refused part of the store.
        #expect(session.plugins.all.first { $0.id == package }?.change == Plugin.Change(step: .working, kind: .install))
        #expect(session.installsAsked == [package] && session.isInstalling)
        way.answer(store, with: #"{"available": [], "installed": [], "updates": [], "installing": []}"#)
        await session.reloadHousekeeping()
        await session.restartServer()
        #expect(session.installsAsked == [package] && asked("PUT /skServer/restart") == 0)
        // The copy of the store a server without the internet keeps is from before the install.
        way.answer(store, with: #"{"available": [], "installed": [], "updates": [], "installing": [{"name": "\#(package)", "installFailed": true}], "storeAvailable": false, "fromCache": true}"#)
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])

        way.answer("/skServer/appstore/available/", with: #"{"available": [{"name": "\#(package)", "version": "9.9.9"}], "installed": [], "updates": [], "installing": [{"name": "\#(package)", "installFailed": true}]}"#)
        await until("hears that it failed", within: 20) { session.plugins.all.first { $0.id == package }?.change?.step == .failed }
        await until("lets go of it", within: 20) { session.installsAsked.isEmpty }
        way.answer("/skServer/appstore/installLog/\(package)", with: #"{"log": "npm error code E404", "code": 1}"#)
        let said = try await session.installLog(package)
        #expect(said.log == "npm error code E404" && said.code == 1)
        way.answer("/skServer/appstore/installLog/\(package)", with: #"{"log": "added 1 package"}"#)
        #expect(try await session.installLog(package).code == nil)
        way.answer(log, with: #"{"error": "No install log for \#(package)"}"#, status: 404)

        // Signal K says so itself when it can't look the package up, and has then queued nothing.
        way.answer(ask, with: #"{"error": "getaddrinfo ENOTFOUND registry.npmjs.org"}"#, status: 500)
        await #expect(throws: ServerError.self) { try await session.install(package, version: offered.version) }
        #expect(session.installsAsked.isEmpty && !session.isInstalling)

        // A server that can't reach the store lists only what is installed, so one being installed for the first time
        // isn't in what it lists as changing. It stays asked for, and Signal K isn't restarted, until npm's log says
        // that it finished with that version. What npm said about another version, an earlier time, settles nothing.
        way.answer(store, with: #"{"available": [], "installed": [], "updates": [], "installing": [], "storeAvailable": false}"#)
        way.answer(ask, with: #"{"queued": ["\#(package)"]}"#)
        way.answer(log, with: #"{"log": "npm error", "code": 1, "version": "0.0.1"}"#)
        try await session.install(package, version: offered.version)
        #expect(session.installsAsked == [package] && session.isInstalling)
        // Why a restart waits is on the plugin's page and row, in the words of an install under way.
        #expect(session.plugins.all.first { $0.id == package }?.changeInProgress == "Installing…")
        await session.restartServer()
        #expect(session.installsAsked == [package] && asked("PUT /skServer/restart") == 0)
        // A server with its store turned off says nothing of it either.
        way.answer(store, with: #"{"error": "Not found"}"#, status: 404)
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package] && session.plugins.all.first { $0.id == package }?.changeInProgress == "Installing…")
        way.answer(store, with: #"{"available": [], "installed": [], "updates": [], "installing": [], "storeAvailable": false}"#)
        // Signal K has no log for one that waits its turn.
        way.answer(log, with: #"{"error": "No install log for \#(package)"}"#, status: 404)
        await session.restartServer()
        #expect(session.installsAsked == [package] && asked("PUT /skServer/restart") == 0)
        way.answer(log, with: #"{"log": "added 1 package", "code": 0, "version": "\#(offered.version)"}"#)
        await until("hears from npm's log that it finished", within: 20) { session.installsAsked.isEmpty }
        #expect(session.plugins.all.first { $0.id == package }?.change == nil)

        // An install Signal K took is held through a new connection, which the app makes on every change of network.
        // Signal K gives each start an id, and the same one says it hasn't restarted and still has its queue.
        func reconnect() async {
            let logsRead = asked("GET \(log)")
            way.isOpen = false
            await until("loses the connection", within: 30) { session.state != .open }
            // The id is the connection's: the next one can be to a Signal K that has restarted since.
            #expect(session.serverStart == nil)
            way.isOpen = true
            await until("connects again", within: 30) { session.state == .open }
            // The app keeps house again on each connection.
            Task { await session.keepHousekeeping() }
            await until("reads the log on the new connection", within: 30) { asked("GET \(log)") > logsRead }
            await session.reloadHousekeeping()
        }
        let noLog = #"{"error": "No install log for \#(package)"}"#
        way.answer(log, with: noLog, status: 404)
        try await session.install(package, version: offered.version)
        #expect(session.serverStart != nil)
        await reconnect()
        #expect(session.installsAsked == [package])
        // However long ago it was asked: Signal K has it, so only Signal K ends it.
        session.installLookupLimit = 0
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        session.installLookupLimit = 3000
        way.answer(log, with: #"{"log": "added 1 package", "code": 0, "version": "\#(offered.version)"}"#)
        await until("hears from npm's log that it finished", within: 20) { session.installsAsked.isEmpty }
        // Nothing is asked before the connection has said which start of Signal K it is to.
        let (start, sent) = (session.serverStart, asked("POST \(ask)"))
        session.serverStart = nil
        await #expect(throws: ServerError.self) { try await session.install(package, version: offered.version) }
        #expect(session.installsAsked.isEmpty && asked("POST \(ask)") == sent && start != nil)
        session.serverStart = start
        // Which start took the request is known once Signal K has sent news of itself since its answer. Until then
        // an id says nothing: after a power cut the old connection looks alive for a while, with the id from before.
        way.answer(log, with: noLog, status: 404)
        try await session.install(package, version: offered.version)
        session.installsHeld[package]?.start = "a start before"
        session.installsHeld[package]?.isStartKnown = false
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        await until("hears from Signal K", within: 20) { session.installsHeld[package]?.isStartKnown == true }
        #expect(session.installsHeld[package]?.start == start)
        // Another id then says it restarted, and forgot its queue with that, whether or not its log can be read.
        way.answer(log, with: "{}", status: 503)
        session.installsHeld[package]?.start = "a start before"
        await until("hears that Signal K restarted", within: 20) { session.installsAsked.isEmpty }
        // One that npm's log shows at work is there, whatever the id says.
        way.answer(log, with: noLog, status: 404)
        try await session.install(package, version: offered.version)
        await until("hears from Signal K", within: 20) { session.installsHeld[package]?.isStartKnown == true }
        way.answer(log, with: #"{"log": "npm http fetch", "version": "\#(offered.version)"}"#)
        session.installsHeld[package]?.start = "a start before"
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        way.answer(log, with: #"{"log": "added 1 package", "code": 0, "version": "\#(offered.version)"}"#)
        await until("hears from npm's log that it finished", within: 20) { session.installsAsked.isEmpty }

        // One that got no answer can have reached Signal K all the same, so it stays asked too. An answer that isn't
        // what Signal K says it queued is no answer. Signal K can still be looking the package up, with no log and
        // nothing in the store, so a new connection doesn't end it, whatever the log says then.
        way.answer(log, with: noLog, status: 404)
        way.answer(ask, with: #"{"queued": ["another-plugin"]}"#)
        await #expect(throws: ServerError.self) { try await session.install(package, version: offered.version) }
        #expect(session.installsAsked == [package] && session.isInstalling)
        await reconnect()
        #expect(session.installsAsked == [package])
        way.answer(log, with: #"{"log": "npm http fetch", "version": "\#(offered.version)"}"#)
        await session.reloadHousekeeping()
        // A page in the log's place says nothing.
        way.answer(log, with: #""<html>Sign in</html>""#)
        await session.reloadHousekeeping()
        way.answer(log, with: #"{"log": "<html>Not found</html>"}"#, status: 404)
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])

        // It may never have reached Signal K at all. Once Signal K has had longer than a lookup can take, it is let go,
        // but only when nothing says it could be on its way. The store's saved copy is from before it.
        let offline = #"{"available": [], "installed": [], "updates": [], "installing": [], "storeAvailable": false}"#
        way.answer(log, with: noLog, status: 404)
        session.installLookupLimit = 0
        way.answer(store, with: #"{"available": [], "installed": [], "updates": [], "installing": [], "storeAvailable": false, "fromCache": true}"#)
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        // The log can't be read.
        way.answer(store, with: offline)
        way.answer(log, with: "{}", status: 503)
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        // npm began on the package since, if on another version.
        way.answer(log, with: #"{"log": "", "version": "0.0.1"}"#)
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        // Signal K hasn't had that long yet.
        way.answer(log, with: noLog, status: 404)
        session.installLookupLimit = 3000
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        session.installLookupLimit = 0
        await until("lets go of one that never began", within: 20) { session.installsAsked.isEmpty }
        // One the store has listed as waiting did reach Signal K, which can have it wait longer than any lookup takes.
        // It stays held after the store leaves it out, until Signal K says what came of it.
        session.installLookupLimit = 3000
        await #expect(throws: ServerError.self) { try await session.install(package, version: offered.version) }
        way.answer(store, with: #"{"available": [], "installed": [], "updates": [], "installing": [{"name": "\#(package)", "isWaiting": true, "pendingVersion": "\#(offered.version)"}]}"#)
        await session.reloadHousekeeping()
        way.answer(store, with: offline)
        session.installLookupLimit = 0
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        way.answer(log, with: #"{"log": "added 1 package", "code": 0, "version": "\#(offered.version)"}"#)
        await until("hears from npm's log that it finished", within: 20) { session.installsAsked.isEmpty }

        // Signal K can queue it long before its answer is known to be lost. What the store lists meanwhile counts.
        session.installLookupLimit = 3000
        way.answer(log, with: noLog, status: 404)
        way.answer(ask, with: #""<html>Gateway timeout</html>""#, status: 504, after: 3)
        way.answer(store, with: #"{"available": [], "installed": [], "updates": [], "installing": [{"name": "\#(package)", "isWaiting": true, "pendingVersion": "\#(offered.version)"}]}"#)
        var posts = asked("POST \(ask)")
        let sending = Task { try await session.install(package, version: offered.version) }
        await until("sends it") { asked("POST \(ask)") > posts }
        await session.reloadHousekeeping()
        way.answer(store, with: offline)
        _ = try? await sending.value
        session.installLookupLimit = 0
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        way.answer(log, with: #"{"log": "added 1 package", "code": 0, "version": "\#(offered.version)"}"#)
        await until("hears from npm's log that it finished", within: 20) { session.installsAsked.isEmpty }
        session.installLookupLimit = 3000

        // What it lists for another version, or from a reading begun before the request, is of something else.
        way.answer(log, with: noLog, status: 404)
        way.answer(ask, with: #""<html>Gateway timeout</html>""#, status: 504)
        way.answer(store, with: #"{"available": [], "installed": [], "updates": [], "installing": [{"name": "\#(package)", "isWaiting": true, "pendingVersion": "0.0.1"}]}"#, after: 2)
        let early = Task { await session.reloadHousekeeping() }
        await #expect(throws: ServerError.self) { try await session.install(package, version: offered.version) }
        await early.value
        #expect(session.installsHeld[package]?.wasListed == false)
        await session.reloadHousekeeping()
        way.answer(store, with: offline)
        #expect(session.installsHeld[package]?.wasListed == false)
        // A store that answers 404 hasn't left it out, so the limit doesn't run on its word.
        way.answer(store, with: "Not found", status: 404)
        session.installLookupLimit = 0
        await session.reloadHousekeeping()
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        way.answer(store, with: offline)
        await until("lets go of one that was never listed", within: 20) { session.installsAsked.isEmpty }
        session.installLookupLimit = 3000

        // Another device's removal of the package waits its turn, which Signal K lists without a version, and ends.
        // Neither is of this install, which Signal K can still be looking up.
        way.answer(log, with: noLog, status: 404)
        way.answer(ask, with: #""<html>Gateway timeout</html>""#, status: 504)
        await #expect(throws: ServerError.self) { try await session.install(package, version: offered.version) }
        way.answer(store, with: #"{"available": [], "installed": [], "updates": [], "installing": [{"name": "\#(package)", "isWaiting": true}]}"#)
        await session.reloadHousekeeping()
        #expect(session.installsHeld[package]?.wasListed == false)
        session.installsHeld[package]?.wasListed = true
        way.answer(store, with: #"{"available": [], "installed": [], "updates": [], "installing": [{"name": "\#(package)", "isRemove": true}]}"#)
        await session.reloadHousekeeping()
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        way.answer(store, with: offline)
        way.answer(log, with: #"{"log": "added 1 package", "code": 0, "version": "\#(offered.version)"}"#)
        await until("hears from npm's log that it finished", within: 20) { session.installsAsked.isEmpty }

        // The start of Signal K changes while the log from before is read: the install isn't sent to another start.
        way.answer(log, with: noLog, status: 404, after: 2)
        var counts = (asked("POST \(ask)"), asked("GET \(log)"))
        let moved = Task { try await session.install(package, version: offered.version) }
        await until("reads the log from before") { asked("GET \(log)") > counts.1 }
        session.serverStart = "another start"
        await #expect(throws: ServerError.self) { try await moved.value }
        #expect(session.installsAsked.isEmpty && asked("POST \(ask)") == counts.0)
        session.serverStart = start
        way.answer(log, with: noLog, status: 404)

        // The connection is lost while the request is out, and the store on the new one still lists how an earlier
        // try ended. That reading is from before the answer, and of a lost install besides.
        way.answer(ask, with: #""<html>Gateway timeout</html>""#, status: 504, after: 4)
        way.answer(store, with: #"{"available": [], "installed": [], "updates": [], "installing": [{"name": "\#(package)", "installFailed": true, "isRemove": false, "pendingVersion": "\#(offered.version)"}]}"#)
        counts.0 = asked("POST \(ask)")
        let dropped = Task { try await session.install(package, version: offered.version) }
        await until("sends it") { asked("POST \(ask)") > counts.0 }
        way.isOpen = false
        await until("loses the connection", within: 30) { session.state != .open }
        way.isOpen = true
        await until("connects again", within: 30) { session.state == .open }
        Task { await session.keepHousekeeping() }
        _ = try? await dropped.value
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        way.answer(store, with: offline)
        // Signal K restarted before it said anything after its answer: the next start is taken for the install's own.
        session.installsHeld[package]?.start = "a start before"
        session.installsHeld[package]?.isStartKnown = false
        await until("hears from Signal K", within: 20) { session.installsHeld[package]?.isStartKnown == true }
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package] && session.installsHeld[package]?.start == start)
        way.answer(log, with: #"{"log": "added 1 package", "code": 0, "version": "\#(offered.version)"}"#)
        await until("hears from npm's log that it finished", within: 20) { session.installsAsked.isEmpty }

        // Plain text or other JSON from something in between is no refusal, nor is a status Signal K doesn't send for
        // an install. Signal K's own reason, in its field, is.
        for (answer, status) in [("Internal error", 500), (#"{"message": "Upstream request timed out"}"#, 500), (#""Internal Server Error""#, 500), ("Too many requests", 429), (#"{"error": "Request timeout"}"#, 408), ("Not found", 404)] {
            way.answer(log, with: noLog, status: 404)
            way.answer(ask, with: answer, status: status)
            await #expect(throws: ServerError.self) { try await session.install(package, version: offered.version) }
            #expect(session.installsAsked == [package])
            way.answer(log, with: #"{"log": "added 1 package", "code": 0, "version": "\#(offered.version)"}"#)
            await until("hears from npm's log that it finished", within: 20) { session.installsAsked.isEmpty }
        }

        // A reading of the store that is stopped doesn't keep the next look from reading while something is held.
        way.answer(log, with: noLog, status: 404)
        way.answer(ask, with: #"{"queued": ["\#(package)"]}"#)
        try await session.install(package, version: offered.version)
        way.answer(store, with: offline, after: 2)
        let stopped = Task { await session.reloadHousekeeping() }
        try await Task.sleep(for: .milliseconds(300))
        stopped.cancel()
        await stopped.value
        way.answer(store, with: offline)
        let reads = asked("GET \(store)")
        await until("goes on reading the store", within: 30) { asked("GET \(store)") > reads + 1 }
        way.answer(log, with: #"{"log": "added 1 package", "code": 0, "version": "\#(offered.version)"}"#)
        await until("hears from npm's log that it finished", within: 20) { session.installsAsked.isEmpty }

        // Someone signs out while the log from before is read: the install isn't sent after that.
        way.answer(log, with: noLog, status: 404, after: 2)
        posts = asked("POST \(ask)")
        let logsRead = asked("GET \(log)")
        let late = Task { try await session.install(package, version: offered.version) }
        await until("reads the log from before") { asked("GET \(log)") > logsRead }
        session.signOut()
        _ = try? await late.value
        #expect(session.installsAsked.isEmpty && asked("POST \(ask)") == posts)
    }

    /// The server is answered for, so that nothing is removed: the test servers keep what they have.
    @Test func uninstallsChecksForUpdatesAndReadsVersions() async throws {
        let package = "@signalk/set-system-time"
        let (remove, store, refresh) = ("/skServer/appstore/remove/%40signalk/set-system-time", "/skServer/appstore/available/", "/skServer/appstore/refresh")
        let way = try await Way(to: Live.addresses[1])
        way.answer(remove, with: #""No such webapp or plugin available:\#(package)""#, status: 404)
        let session = Session(SavedServer(name: "Boat", arrival: try await reach([way.address])), secrets: Pocket())
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        let keeping = Task { await session.keepHousekeeping() }
        defer {
            keeping.cancel()
            session.stop()
        }
        await until("hears what the store has", within: 60) { !session.plugins.isStorePending }
        let plugin = try #require(session.plugins.all.first { $0.id == package })
        #expect(plugin.installed != nil && plugin.change == nil)
        func asked(_ request: String) -> Int { way.asked.filter { $0 == request }.count }

        // A refusal is the end of it.
        await #expect(throws: ServerError.self) { try await session.uninstall(package, deletingData: false) }
        #expect(session.installsAsked.isEmpty)
        // Without the internet Signal K can't look the package up, and says why in nothing but the words. It has then
        // queued nothing, and its reason is what someone reads.
        way.answer(remove, with: #""getaddrinfo ENOTFOUND registry.npmjs.org""#, status: 500)
        let reason = await #expect(throws: ServerError.self) { try await session.uninstall(package, deletingData: false) }
        #expect(reason?.message == "getaddrinfo ENOTFOUND registry.npmjs.org")
        #expect(session.installsAsked.isEmpty && !session.isInstalling)
        // A page in place of the server's answer is no answer, and the removal can be on its way all the same. What
        // the store lists says nothing of it. npm's log of a removal, which has no version, does.
        let log = "/skServer/appstore/installLog/%40signalk/set-system-time"
        way.answer(remove, with: #""<html>Sign in</html>""#)
        await #expect(throws: ServerError.self) { try await session.uninstall(package, deletingData: false) }
        #expect(session.installsAsked == [package] && asked("POST \(remove)") == 3)
        // The log of an install isn't this removal's.
        way.answer(log, with: #"{"log": "added 1 package", "code": 0, "version": "1.0.0", "isRemove": false}"#)
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        way.answer(log, with: #"{"log": "removed 1 package", "code": 0, "isRemove": true}"#)
        await until("hears from npm's log that it was removed", within: 20) { session.installsAsked.isEmpty }
        way.answer(log, with: #"{"error": "No install log for \#(package)"}"#, status: 404)
        #expect(way.body(of: remove)?.contains(#""deleteData":false"#) == true)

        // A status Signal K doesn't send for a removal is from something in between, and is no refusal.
        way.answer(remove, with: "Too many requests", status: 429)
        await #expect(throws: ServerError.self) { try await session.uninstall(package, deletingData: false) }
        #expect(session.installsAsked == [package])
        way.answer(log, with: #"{"log": "removed 1 package", "code": 0, "isRemove": true}"#)
        await until("hears from npm's log that it was removed", within: 20) { session.installsAsked.isEmpty }
        way.answer(log, with: #"{"error": "No install log for \#(package)"}"#, status: 404)

        // A lost removal is held through a new connection, as a lost install is.
        await #expect(throws: ServerError.self) { try await session.uninstall(package, deletingData: false) }
        let logsRead = asked("GET \(log)")
        way.isOpen = false
        await until("loses the connection", within: 30) { session.state != .open }
        way.isOpen = true
        await until("connects again", within: 30) { session.state == .open }
        Task { await session.keepHousekeeping() }
        await until("reads the log on the new connection", within: 30) { asked("GET \(log)") > logsRead }
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        #expect(session.plugins.all.first { $0.id == package }?.change == Plugin.Change(step: .working, kind: .uninstall))
        // Another start of Signal K has forgotten it.
        await until("hears from Signal K", within: 20) { session.installsHeld[package]?.isStartKnown == true }
        session.installsHeld[package]?.start = "a start before"
        await until("hears that Signal K restarted", within: 20) { session.installsAsked.isEmpty }
        // Signal K looks a package up before it removes it, too, so one that never began is let go after as long.
        await #expect(throws: ServerError.self) { try await session.uninstall(package, deletingData: false) }
        await session.reloadHousekeeping()
        #expect(session.installsAsked == [package])
        // An install of it that the store lists isn't this removal. One that waits its turn without a version can be.
        way.answer(store, with: #"{"available": [], "installed": [{"name": "\#(package)", "version": "1.0.0"}], "updates": [], "installing": [{"name": "\#(package)", "isWaiting": true, "pendingVersion": "2.0.0"}]}"#)
        await session.reloadHousekeeping()
        #expect(session.installsHeld[package]?.wasListed == false)
        way.answer(store, with: #"{"available": [], "installed": [{"name": "\#(package)", "version": "1.0.0"}], "updates": [], "installing": [{"name": "\#(package)", "isWaiting": true}]}"#)
        await session.reloadHousekeeping()
        #expect(session.installsHeld[package]?.wasListed == true)
        session.installsHeld[package]?.wasListed = false
        way.answer(store, with: #"{"available": [], "installed": [{"name": "\#(package)", "version": "1.0.0"}], "updates": [], "installing": []}"#)
        await session.reloadHousekeeping()
        session.installLookupLimit = 0
        await until("lets go of one that never began", within: 20) { session.installsAsked.isEmpty }
        session.installLookupLimit = 3000

        // Accepted, it is read from the store at once, and nothing else is asked for the plugin meanwhile.
        way.answer(remove, with: #""Removing \#(package)...""#, after: 1)
        way.answer("/skServer/restart", with: "{}")
        let asking = Task { try await session.uninstall(package, deletingData: true) }
        await until("asks for it") { session.installsAsked == [package] }
        // Until the server says so itself, the plugin reads as being uninstalled.
        #expect(session.plugins.all.first { $0.id == package }?.change == Plugin.Change(step: .working, kind: .uninstall))
        try await session.install(package, version: "9.9.9")
        await session.restartServer()
        #expect(asked("PUT /skServer/restart") == 0 && asked("POST /skServer/appstore/install-with-deps") == 0)
        way.answer(store, with: #"{"available": [], "installed": [{"name": "\#(package)", "version": "1.0.0"}], "updates": [], "installing": [{"name": "\#(package)", "isRemove": true, "isRemoving": true}]}"#)
        try await asking.value
        #expect(way.body(of: remove)?.contains(#""deleteData":true"#) == true)
        #expect(session.plugins.all.first { $0.id == package }?.change == Plugin.Change(step: .working, kind: .uninstall))
        // One the store lists as being removed stays asked for, and it lets go once the store lists it as over.
        #expect(session.installsAsked == [package] && session.isInstalling)
        way.answer(store, with: #"{"available": [], "installed": [{"name": "\#(package)", "version": "1.0.0"}], "updates": [], "installing": [{"name": "\#(package)", "isRemove": true}]}"#)
        await until("hears that it was removed", within: 20) { session.installsAsked.isEmpty }

        // How much it saved, which the question about its data says.
        way.answer("/skServer/appstore/datasize/%40signalk/set-system-time", with: #"{"totalBytes": 12345, "fileCount": 2, "hasData": true}"#)
        let size = try await session.dataSize(of: package)
        #expect(size.bytes == 12345 && size.hasData)

        // Checking for updates has the server ask npm again, and reads the store after it.
        way.answer(refresh, with: #"{"ok": true}"#)
        let reads = asked("GET \(store)")
        try await session.checkForUpdates()
        #expect(asked("POST \(refresh)") == 1 && asked("GET \(store)") == reads + 1)
        for other in [#""<html>Sign in</html>""#, #"{"ok": false}"#] {
            way.answer(refresh, with: other)
            await #expect(throws: ServerError.self) { try await session.checkForUpdates() }
        }
        // Signal K throws away the copy of the store it saved before it asks npm. A boat without the internet has
        // only that copy, so it isn't asked.
        let offline = asked("POST \(refresh)")
        way.answer(store, with: #"{"available": [], "installed": [], "updates": [], "installing": [], "storeAvailable": false}"#)
        await session.reloadHousekeeping()
        await #expect(throws: ServerError.self) { try await session.checkForUpdates() }
        #expect(asked("POST \(refresh)") == offline)

        // npm itself lists a package's versions. The stand-in answers for it.
        way.answer("/@signalk%2fset-system-time", with: #"{"versions": {"1.0.0": {}, "1.1.0": {}, "2.0.0-beta.1": {}}, "dist-tags": {"latest": "1.1.0", "beta": "2.0.0-beta.1"}}"#)
        let versions = try await PluginVersions.read(of: package, from: way.address)
        #expect(versions.all == ["2.0.0-beta.1", "1.1.0", "1.0.0"] && versions.newest == "1.1.0")
        #expect(way.asked.last == "GET /@signalk%2fset-system-time")
        // One npm doesn't know has none, and anything else is no answer.
        way.answer("/nothing-like-this", with: "{}", status: 404)
        #expect(try await PluginVersions.read(of: "nothing-like-this", from: way.address).all.isEmpty)
        way.answer("/nothing-like-this", with: "{}", status: 503)
        await #expect(throws: (any Error).self) { try await PluginVersions.read(of: "nothing-like-this", from: way.address) }
    }

    /// The plugin comes with Signal K and stays disabled, so what it records changes nothing that runs.
    @Test func readsTheLogAndChangesWhatAPluginRecords() async throws {
        let (plugin, list) = ("set-system-time", "/skServer/plugins")
        let admin = try await admin()
        func saved() async throws -> JSON? { try await admin.json(list).array?.first { $0["id"]?.string == plugin }?["data"] }
        let before = try #require(try await saved())
        #expect(before["enabled"]?.bool != true)
        let session = try await session()
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        let keeping = Task { await session.keepHousekeeping() }
        await until("hears which plugins there are") { !session.plugins.isPending }
        do {
            try await session.record(.debug(true), plugin: plugin)
            #expect(try await saved()?["enableDebug"] == true)
            #expect(session.plugins.installed.compactMap(\.installed?.plugin).first { $0.id == plugin }?.json["data"]?["enableDebug"] == true)
            try await session.record(.dataLog(true), plugin: plugin)
            // The other switch and the rest of what is saved stay.
            #expect(try await saved()?.isSame(as: .object((before.object ?? JSON.Object()).merging(["enableDebug": true, "enableLogging": true]))) == true)
            try await session.record(.debug(false), plugin: plugin)
            #expect(try await saved()?["enableDebug"] == false)
            #expect(try await saved()?["enabled"]?.bool != true)
            // Two changes begun together each send everything saved, so the second waits for the first and keeps its change.
            async let one: Void = session.record(.debug(true), plugin: plugin)
            async let other: Void = session.record(.dataLog(false), plugin: plugin)
            _ = try await (one, other)
            #expect(try await saved()?["enableDebug"] == true)
            #expect(try await saved()?["enableLogging"] == false)
        } catch {
            _ = try? await admin.data("\(list)/\(plugin)/config", method: "POST", body: before)
            throw error
        }
        _ = try await admin.data("\(list)/\(plugin)/config", method: "POST", body: before)
        #expect(try await session.allowsDataLogs())

        // The server sends its recent log to a connection that asks, and the session forgets it when nobody reads.
        #expect(session.log.isEmpty)
        let page = UUID()
        let reading = Task { await session.keepLog(for: page) }
        await until("reads the log") { !session.log.isEmpty }
        #expect(session.log.allSatisfy { !$0.text.contains("\u{1b}") })
        reading.cancel()
        await reading.value
        // What was read stays for a page that is still open, and goes when the page does.
        #expect(!session.log.isEmpty)
        // Another page that leaves later doesn't take it away.
        session.forgetLog(for: UUID())
        #expect(!session.log.isEmpty)
        session.forgetLog(for: page)
        #expect(session.log.isEmpty)
        // Two windows can each have the log open. The one that closes leaves it for the other, which goes on reading.
        let (first, second) = (UUID(), UUID())
        let one = Task { await session.keepLog(for: first) }
        await until("reads the log for the first") { !session.log.isEmpty }
        let other = Task { await session.keepLog(for: second) }
        await until("the second takes over") { session.logReading == session.logReader && session.logPages.count == 2 }
        other.cancel()
        await other.value
        session.forgetLog(for: second)
        #expect(!session.log.isEmpty)
        let taken = session.logReader
        await until("the first reads again") { session.logReading.map { $0 > taken } == true }
        // The server logs every request, so one made now is a line only a reader that still hears can show.
        let mark = "nothing-\(UUID().uuidString)"
        _ = try? await admin.data("/skServer/\(mark)")
        await until("the first hears a new line") { session.log.contains { $0.text.contains(mark) } }
        one.cancel()
        await one.value
        session.forgetLog(for: first)
        #expect(session.log.isEmpty && session.logPages.isEmpty)

        // The store has nothing about a plugin nobody published, whether or not the server can reach it.
        let detail = try? await session.pluginDetail("@signalk/nothing-like-this")
        #expect(detail?.hasChecks != true)
        #expect(detail?.readme == nil)

        // A log that is still read when someone signs out isn't there for the next person.
        let last = UUID()
        let again = Task { await session.keepLog(for: last) }
        await until("the log is read again") { !session.log.isEmpty }
        session.signOut()
        #expect(session.log.isEmpty)
        again.cancel()
        keeping.cancel()
    }

    /// Both come with Signal K, and neither has been set up on the test server.
    /// Something else can answer in the server's place. A save made from that would leave a plugin without its settings.
    @Test func savesNothingForAPluginFromAnAnswerThatIsNotTheList() async throws {
        let (plugin, list) = ("signalk-n2kais-to-nmea0183", "/skServer/plugins")
        let way = try await Way(to: Live.addresses[1])
        way.answer("/nothing", with: "{}")
        let session = Session(SavedServer(name: "Boat", arrival: try await reach([way.address])), secrets: Pocket())
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        defer { session.stop() }
        for answer in [#""<html>Sign in</html>""#, "{}", #"[{"id": "another", "data": {}}]"#] {
            way.answer(list, with: answer)
            await #expect(throws: ServerError.self) { try await session.setEnabled(true, plugin: plugin) }
        }
        #expect(!way.asked.contains { $0.hasPrefix("POST \(list)/") })
        // One listed without a place for what is saved isn't Signal K's list either, and a settings save goes the same way.
        way.answer(list, with: #"[{"id": "\#(plugin)"}]"#)
        await #expect(throws: ServerError.self) { try await session.save(plugin: plugin) { _ in .object(JSON.Object()) } }
        #expect(!way.asked.contains { $0.hasPrefix("POST \(list)/") })
        // A page in place of the server's answer to the save means nothing was saved.
        way.answer(list, with: #"[{"id": "\#(plugin)", "data": {"enabled": false, "configuration": {}}}]"#)
        way.answer("\(list)/\(plugin)/config", with: #""<html>Sign in to \#(list)/\#(plugin)/config</html>""#)
        await #expect(throws: ServerError.self) { try await session.save(plugin: plugin) { $0 ?? .object(JSON.Object()) } }
        await #expect(throws: ServerError.self) { try await session.setEnabled(false, plugin: plugin) }
        #expect(way.asked.filter { $0 == "POST \(list)/\(plugin)/config" }.count == 2)
    }

    @Test func turnsAPluginOnAndOff() async throws {
        let (plugin, package, list) = ("signalk-n2kais-to-nmea0183", "signalk-n2kais-to-nmea0183", "/skServer/plugins")
        let admin = try await admin()
        func saved(_ id: String) async throws -> JSON? { try await admin.json(list).array?.first { $0["id"]?.string == id }?["data"] }
        let before = try #require(try await saved(plugin))
        #expect(before["enabled"]?.bool != true)
        let session = try await session()
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        let keeping = Task { await session.keepHousekeeping() }
        await until("hears which plugins there are") { !session.plugins.isPending }
        func listed() -> Plugin? { session.plugins.installed.first { $0.id == package } }
        #expect(listed()?.installed?.plugin?.isEnabled == false)
        #expect(session.pluginsProblem == nil)

        let sender = "udp-nmea-sender"
        let unset = try #require(try await saved(sender))
        func restore() async { for (id, data) in [(plugin, before), (sender, unset)] { _ = try? await admin.data("\(list)/\(id)/config", method: "POST", body: data) } }
        do {
            // A first start gets the defaults its settings have.
            try await session.setEnabled(true, plugin: plugin)
            #expect(listed()?.installed?.state == .on)
            #expect(try await saved(plugin)?.isSame(as: try JSON.parse(#"{"enabled": true, "configuration": {"events": "nmea0183out", "sendSelf": false}}"#)) == true)
            try await session.setEnabled(false, plugin: plugin)
            #expect(listed()?.mark == "Disabled")
            #expect(try await saved(plugin)?["enabled"] == false)
            #expect(try await saved(plugin)?["configuration"]?["events"] == "nmea0183out", "What was saved for it stays")

            // Saving its settings leaves it as it is, disabled, since it has been set up.
            // It is given what is saved by now, which is what the defaults were.
            var shown: JSON?
            try await session.save(plugin: plugin) { fresh in
                shown = fresh
                return try! JSON.parse(#"{"events": "other", "sendSelf": true}"#)
            }
            #expect(shown?["events"] == "nmea0183out")
            #expect(try await saved(plugin)?.isSame(as: try JSON.parse(#"{"enabled": false, "configuration": {"events": "other", "sendSelf": true}}"#)) == true)
            #expect(listed()?.installed?.plugin?.json["data"]?["configuration"]?["events"] == "other")
            // Saving the settings of one that never was set up enables it.
            _ = try await admin.data("\(list)/\(plugin)/config", method: "POST", body: before)
            try await session.save(plugin: plugin) { fresh in
                shown = fresh
                return try! JSON.parse(#"{"events": "nmea0183out", "sendSelf": false}"#)
            }
            #expect(shown == nil, "Nothing was saved for it")
            #expect(try await saved(plugin)?.isSame(as: try JSON.parse(#"{"enabled": true, "configuration": {"events": "nmea0183out", "sendSelf": false}}"#)) == true)
            await #expect(throws: ServerError.self) { try await session.save(plugin: "nothing-like-this") { _ in .object(JSON.Object()) } }

            // One whose settings are a list starts with an empty one.
            try await session.setEnabled(true, plugin: sender)
            #expect(try await saved(sender)?.isSame(as: try JSON.parse(#"{"enabled": true, "configuration": {"destinations": []}}"#)) == true)

            // Nothing is sent for one the server doesn't list.
            await #expect(throws: ServerError.self) { try await session.setEnabled(true, plugin: "nothing-like-this") }
            await #expect(throws: ServerError.self) { try await session.setEnabled(false, plugin: "nothing-like-this") }
        } catch {
            await restore()
            throw error
        }
        await restore()
        keeping.cancel()
        session.stop()
    }

    /// Signal K has no such plugin, so what was dismissed about it is over, and goes for everyone.
    @Test func dismissesAProblemForEveryoneUntilItIsOver() async throws {
        let session = try await session()
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        await session.keepHousekeeping()
        #expect(session.housekeeping == Housekeeping(), "Only an admin hears of it")
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        let keeping = Task { await session.keepHousekeeping() }
        await until("hears what Signal K needs") { !session.housekeeping.isPending }
        #expect(session.housekeepingError == nil)
        let name = "error test/\(UUID().uuidString.prefix(6))~1"
        let admin = try await admin()
        func kept() async throws -> Bool {
            try await admin.json("/signalk/v1/applicationData/global/signalk-ui-failing-addons/1.0.0")[name] != nil
        }
        try await session.dismiss(Housekeeping.Notice(id: name, kind: .failing, title: "", line: nil, page: ""))
        #expect(session.housekeeping.dismissed?.contains(name) == true)
        #expect(try await kept())
        await until("forgets it") { session.housekeeping.dismissed?.contains(name) == false }
        try await Task.sleep(for: .seconds(1))
        #expect(try await !kept())
        keeping.cancel()
        session.signOut()
        #expect(session.housekeeping == Housekeeping())
        session.stop()
        await session.restartServer()
        #expect(session.serverRestart == .failed("It didn’t answer."))
    }

    /// An admin of the first boat, as it is.
    private func adminSession() async throws -> Session {
        let session = Session(SavedServer(name: "Boat", arrival: try await reach([Live.addresses[0]])), secrets: Pocket())
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        return session
    }

    /// Saving a page nobody changed sends back what the server had, so a second save changes nothing.
    @Test(arguments: ["boat", "timeouts"]) func savesAPageOfSettingsAsItWas(_ name: String) async throws {
        let file = try #require(SettingsFile.all[name])
        let session = try await adminSession()
        defer { session.stop() }
        func saveAsItIs() async throws -> JSON {
            let answer = try await session.load(file)
            let values = SchemaForm(file, for: answer).filled(file.values(from: answer))
            try await session.save(file.body(for: values, from: answer), of: file, restart: file.restart(for: values, from: answer))
            return try await session.load(file)
        }
        // The first save may write down what the server only assumed until then.
        let first = try await saveAsItIs()
        #expect(try await saveAsItIs().text == first.text)
    }

    @Test func savesWhatSomeoneEnteredAndAsksForARestart() async throws {
        let file = try #require(SettingsFile.all["timeouts"])
        let session = try await adminSession()
        defer { session.stop() }
        let before = try await session.load(file)
        let form = SchemaForm(file, for: before)
        let values = form.filled(file.values(from: before)).writing(.number(45), at: ["defaultTimeout"])
        #expect(form.errors(in: values).isEmpty)
        try await session.save(file.body(for: values, from: before), of: file, restart: file.restart(for: values, from: before))
        let after = try await session.load(file)
        #expect(after.read("/staleness/defaultTimeout") == .number(45))
        #expect(session.housekeeping.waitingForRestart == "Data timeouts")
        // Everything the form doesn't show is as it was.
        #expect(after["interfaces"] == before["interfaces"] && after["port"] == before["port"])
    }

    private static let store = "/skServer/appstore/available/"
    private static let dismissals = "/signalk/v1/applicationData/global/signalk-ui-failing-addons/1.0.0"
    private static func installing(_ entries: String) -> String { #"{"available":[],"installed":[],"updates":[],"installing":[\#(entries)]}"# }

    /// An admin of a boat where Wasm can't run and Wind waits for a restart.
    @Test func keepsTheBoatsDashboardsWhenALaterReadFails() async throws {
        let way = try await Way(to: Live.addresses[0])
        let (own, boat) = ("/signalk/v1/applicationData/user/signalk-ui/1.0.0", "/signalk/v1/applicationData/global/signalk-ui/1.0.0")
        way.answer(own, with: "{}")
        way.answer(boat, with: #"{"home":{"pages":[{"items":[]},{"name":"Sailing","items":[]}]}}"#)
        let session = try await busySession(way)
        await until("shows the boat's dashboards") { session.home.value?.dashboards(nil).map(\.name) == ["Home", "Sailing"] }
        way.answer(boat, with: #"{"message":"Busy"}"#, status: 503)
        await session.loadHome()
        #expect(way.asked.count { $0 == "GET \(boat)" } == 2)
        #expect(session.home.value?.dashboards(nil).map(\.name) == ["Home", "Sailing"])
    }

    private func busySession(_ way: Way) async throws -> Session {
        way.answer("/skServer/plugins", with: #"[{"id":"wasm","packageName":"wasm","name":"Wasm","version":"1.0.0","type":"wasm","state":"disabled","data":{}}]"#)
        way.answer("/skServer/webapps", with: "[]")
        way.answer(Self.store, with: Self.installing(#"{"name":"wind","displayName":"Wind"}"#))
        way.answer(Self.dismissals, with: "{}")
        // Never lets the real one restart.
        way.answer("/skServer/restart", with: "{}")
        let session = Session(SavedServer(name: "Boat", arrival: try await reach([way.address])), secrets: Pocket())
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        return session
    }

    /// While nobody looked, someone installed Moon and dismissed its problem.
    @Test func oldAnswersEndNoDismissalAndSendNoRestart() async throws {
        let way = try await Way(to: Live.addresses[0])
        let session = try await busySession(way)
        let first = Task { await session.keepHousekeeping() }
        await until("hears what Signal K needs") { !session.housekeeping.isPending }
        #expect(session.housekeeping.notices.map(\.title) == ["Wasm can’t run"])
        #expect(session.housekeeping.waitingForRestart == "Wind")
        first.cancel()
        await first.value

        // Nothing has told it yet that anything changed.
        way.answer(Self.store, with: Self.installing(#"{"name":"wind"},{"name":"moon","isInstalling":true}"#))
        await session.restartServer()
        #expect(session.serverRestart == nil)
        #expect(!way.asked.contains("PUT /skServer/restart"))
        way.answer(Self.store, with: Self.installing(#"{"name":"wind","displayName":"Wind"}"#))
        let between = Task { await session.keepHousekeeping() }
        await until("has forgotten the install") { session.housekeeping.waitingForRestart == "Wind" }
        between.cancel()
        await between.value

        way.answer(Self.dismissals, with: #"{"cantRun moon":{},"change moon":{}}"#)
        way.answer("/skServer/plugins", with: #"[{"id":"moon","packageName":"moon","name":"Moon","version":"1.0.0","type":"wasm","state":"disabled","data":{}}]"#, after: 40)
        way.answer(Self.store, with: Self.installing(#"{"name":"wind"},{"name":"moon","isInstalling":true}"#), after: 2)
        let again = Task { await session.keepHousekeeping() }
        await until("reads what was dismissed") { session.housekeeping.dismissed == ["cantRun moon", "change moon"] }
        #expect(session.housekeeping.waitingForRestart == "Wind", "It still shows what it knew")
        await session.restartServer()
        #expect(session.serverRestart == nil)
        #expect(!way.asked.contains("PUT /skServer/restart"))
        try await Task.sleep(for: .seconds(6))
        #expect(!way.asked.contains("POST " + Self.dismissals))
        again.cancel()
        session.stop()
    }

    @Test func aRestartIsNotSentWhenTheStoreCannotSayWhatIsUnderWay() async throws {
        let way = try await Way(to: Live.addresses[0])
        let session = try await busySession(way)
        let first = Task { await session.keepHousekeeping() }
        await until("hears what Signal K needs") { !session.housekeeping.isPending }
        first.cancel()
        await first.value

        way.answer(Self.store, with: #"{"message":"Busy"}"#, status: 503)
        let again = Task { await session.keepHousekeeping() }
        await until("asks the store again") { session.housekeepingError == "Busy" }
        #expect(session.housekeeping.waitingForRestart == "Wind")
        await session.restartServer()
        #expect(session.serverRestart == .failed("Busy"))
        #expect(!way.asked.contains("PUT /skServer/restart"))

        way.answer(Self.store, with: Self.installing(#"{"name":"wind","displayName":"Wind"}"#))
        await session.restartServer()
        #expect(way.asked.contains("PUT /skServer/restart"))
        again.cancel()
        session.stop()
    }

    @Test func asksAgainAfterAPageFromSomethingOnTheWay() async throws {
        let way = try await Way(to: Live.addresses[0])
        let session = try await busySession(way)
        way.answer(Self.dismissals, with: #"{"cantRun wasm":{}}"#)
        way.answer("/skServer/plugins", with: "<html>Bad gateway</html>")
        way.answer(Self.store, with: "<html>Bad gateway</html>")
        let keeping = Task { await session.keepHousekeeping() }
        await until("says that it couldn't read them") { session.housekeepingError != nil }
        try await Task.sleep(for: .seconds(6))
        #expect(!way.asked.contains("POST " + Self.dismissals))
        way.answer("/skServer/plugins", with: "[]")
        way.answer(Self.store, with: Self.installing(#"{"name":"wind","displayName":"Wind"}"#))
        await until("reads them", within: 15) { session.housekeepingError == nil && session.housekeeping.waitingForRestart == "Wind" }
        keeping.cancel()
        session.stop()
    }

    @Test func aFailedDismissalSaysWhyUntilItsProblemIsGone() async throws {
        let way = try await Way(to: Live.addresses[0])
        let session = try await busySession(way)
        let keeping = Task { await session.keepHousekeeping() }
        await until("hears what Signal K needs") { !session.housekeeping.isPending }
        let notice = try #require(session.housekeeping.notices.first)
        way.answer(Self.dismissals, with: #"{"message":"Disk full"}"#, status: 500)
        await #expect(throws: ServerError.self) { try await session.dismiss(notice) }
        #expect(session.housekeeping.notices == [notice])
        #expect(session.undismissed == [notice.id: "Disk full"])
        way.answer(Self.dismissals, with: #"{"cantRun wasm":{}}"#)
        try await session.dismiss(notice)
        #expect(session.housekeeping.notices.isEmpty && session.undismissed.isEmpty)
        keeping.cancel()
        session.stop()
    }

    @Test(.timeLimit(.minutes(1))) func hearsTheBoatAnswer() async throws {
        let link = try await admin()
        let socket = try link.stream()
        socket.resume()
        // The answer comes behind whatever the server sent before it.
        let reading = Task { while true { _ = try await socket.next() } }
        defer { reading.cancel() }
        #expect(await socket.answers())
        #expect(await socket.answers())
        socket.cancel()
    }

    /// A connection can stay open long after nothing comes through it.
    @Test func comesBackAfterTheBoatStopsAnswering() async throws {
        let way = try await Way(to: Live.addresses[0])
        let session = Session(SavedServer(name: "Boat", arrival: try await reach([way.address])), secrets: Pocket())
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }
        way.isOpen = false
        await until("notices", within: 20) { session.state == .lost }
        way.isOpen = true
        await until("connects again", within: 20) { session.state == .open }
        session.stop()
    }
}

/// A way to a server. When it closes, its connections stay open and nothing comes through them again. New ones work once it
/// opens.
private final class Way: @unchecked Sendable {
    private let listener: NWListener
    private let server: NWEndpoint
    private let queue = DispatchQueue(label: "way")
    private var lets = true
    private var pages: [String: (body: String, status: Int, delay: Double)] = [:]
    private var heard: [String] = []
    private var sent: [String: String] = [:]
    /// What was asked since something was first answered in the server's place, as "GET /path".
    var asked: [String] { queue.sync { heard } }
    /// What the last request to an address that was answered for sent with it.
    func body(of path: String) -> String? { queue.sync { sent[path] } }
    var address: String { "http://localhost:\(listener.port!.rawValue)" }
    var isOpen: Bool {
        get { queue.sync { lets } }
        set { queue.sync { lets = newValue } }
    }

    init(to server: String) async throws {
        let url = try #require(URL(string: server))
        self.server = .hostPort(host: .init(try #require(url.host())), port: .init(rawValue: UInt16(try #require(url.port)))!)
        let listener = try NWListener(using: .tcp)
        self.listener = listener
        // One can come just after the test has ended.
        listener.newConnectionHandler = { [weak self] near in
            guard let self else { return near.cancel() }
            near.start(queue: queue)
            if pages.isEmpty { return join(near) }
            ask(near, after: Data())
        }
        let states = AsyncStream<NWListener.State> { states in listener.stateUpdateHandler = { states.yield($0) } }
        listener.start(queue: queue)
        for await state in states {
            switch state {
            case .ready: return
            case .failed(let error), .waiting(let error): throw error
            default: continue
            }
        }
    }

    deinit { listener.cancel() }

    /// Changes to the server's packages never go through to it, whatever a test forgot to answer for: they would run
    /// npm on this computer.
    private static let kept = ["/skServer/appstore/install-with-deps", "/skServer/appstore/install/", "/skServer/appstore/remove"]

    private func ask(_ near: NWConnection, after first: Data) {
        near.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] more, _, _, _ in
            guard let self, let more else { return near.cancel() }
            let data = first + more
            // The first line can come in pieces, and half an address is another address.
            guard let end = data.firstIndex(of: 10) else { return data.count < 8192 ? ask(near, after: data) : near.cancel() }
            let head = String(decoding: data, as: UTF8.self)
            let words = String(decoding: data[..<end], as: UTF8.self).split(separator: " ")
            guard words.count > 1 else { return near.cancel() }
            heard.append("\(words[0]) \(words[1])")
            guard let page = pages[String(words[1])] else {
                if Self.kept.contains(where: { words[1].hasPrefix($0) }) { return near.cancel() }
                // With one request on each connection, none gets past.
                return join(near, after: Data(head.replacing("Connection: keep-alive", with: "Connection: close").utf8))
            }
            let answer = "HTTP/1.1 \(page.status) Answer\r\nContent-Type: application/json\r\nContent-Length: \(page.body.utf8.count)\r\nConnection: close\r\n\r\n\(page.body)"
            whole(near, data) { [weak self] body in
                guard let self else { return }
                sent[String(words[1])] = body
                queue.asyncAfter(deadline: .now() + page.delay) {
                    near.send(content: Data(answer.utf8), contentContext: .finalMessage, isComplete: true, completion: .idempotent)
                }
            }
        }
    }

    /// Reads what a request sends with it, which can come after its first piece.
    private func whole(_ near: NWConnection, _ data: Data, then: @escaping (String) -> Void) {
        let text = String(decoding: data, as: UTF8.self)
        let parts = text.components(separatedBy: "\r\n\r\n")
        let body = parts.dropFirst().joined(separator: "\r\n\r\n")
        let length = text.split(separator: "\r\n").first { $0.lowercased().hasPrefix("content-length:") }
            .flatMap { Int($0.dropFirst("content-length:".count).trimmingCharacters(in: .whitespaces)) }
        guard parts.count < 2 || body.utf8.count < length ?? 0 else { return then(body) }
        near.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] more, _, _, _ in
            guard let self, let more else { return then(body) }
            whole(near, data + more, then: then)
        }
    }

    /// Answers in the server's place, for a boat in a state that the test servers aren't in.
    func answer(_ path: String, with body: String, status: Int = 200, after delay: Double = 0) {
        queue.sync { pages[path] = (body, status, delay) }
    }

    private func join(_ near: NWConnection, after first: Data? = nil) {
        let far = NWConnection(to: server, using: .tcp)
        far.start(queue: queue)
        if let first { far.send(content: first, completion: .idempotent) }
        pass(from: near, to: far)
        pass(from: far, to: near)
    }

    private func pass(from: NWConnection, to: NWConnection) {
        from.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isDone, error in
            guard let self, lets else { return }
            if let data { to.send(content: data, completion: .idempotent) }
            if isDone || error != nil { to.cancel() } else { pass(from: from, to: to) }
        }
    }
}
#endif
