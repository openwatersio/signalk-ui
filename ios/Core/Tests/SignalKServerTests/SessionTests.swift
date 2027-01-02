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

    @Test func readsThePastOfAGraph() async throws {
        let way = try await Way(to: Live.addresses[0])
        let question = HistoryQuestion([GraphLine(path: "a")], span: 3600)
        let past = ISO8601DateFormatter().string(from: .now - 1800)
        way.answer(question.path, with: #"{"values": [{"path": "a", "method": "average"}], "data": [["\#(past)", 5]]}"#)
        let session = Session(SavedServer(name: "Boat", arrival: try await reach([way.address])), secrets: Pocket())
        session.start()
        await until("asks for a sign-in") { session.state == .needsSignIn }
        try await session.signIn(name: "admin", password: "admin")
        await until("connects") { session.state == .open }

        func values() -> [Double] { session.past(question, newest: [nil], now: .now).lines[0].average.compactMap(\.self) }
        #expect(values().isEmpty)
        let following = Task { await session.followHistory(question) }
        await until("draws what the server kept") { values() == [5] }
        // It asks again only in a minute, and a graph that is gone asks no more.
        following.cancel()
        await following.value
        session.note(7, of: question.lines[0])
        #expect(values() == [5, 7])
        #expect(way.asked.filter { $0 == "GET \(question.path)" }.count == 1)

        // A server without a History API is left alone after it has said so.
        let other = HistoryQuestion([GraphLine(path: "b")], span: 3600)
        way.answer(other.path, with: #"{"message": "Not found"}"#, status: 404)
        await session.followHistory(other)
        #expect(way.asked.filter { $0 == "GET \(other.path)" }.count == 1)
        // One that says it has no provider isn't asked at all.
        await session.followHistory(HistoryQuestion([GraphLine(path: "c")], span: 3600, provider: ""))
        #expect(!way.asked.contains { $0.contains("paths=c") })

        // Two graphs of the same wait for one answer.
        let same = HistoryQuestion([GraphLine(path: "d")], span: 3600)
        way.answer(same.path, with: #"{"values": [], "data": []}"#, after: 0.3)
        let both = (0..<2).map { _ in Task { await session.followHistory(same) } }
        try await Task.sleep(for: .seconds(0.6))
        for one in both { one.cancel() }
        #expect(way.asked.filter { $0 == "GET \(same.path)" }.count == 1)
        session.signOut()
        #expect(values().isEmpty)
        session.stop()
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

    @Test func savesAConnectionsSettingsAndItsName() async throws {
        let session = try await adminSession()
        defer { session.stop() }
        let admin = try await admin(), path = "/skServer/providers"
        // Nothing sends to it.
        let id = "test-\(UUID().uuidString.prefix(6))", renamed = "\(id)-b"
        let made = try JSON.parse(#"{"id":"\#(id)","type":"NMEA0183","enabled":true,"logging":false,"options":{"type":"udp","port":"41999","talkerGroups":{"gps":["GP"]}}}"#)
        _ = try await admin.json(path, method: "POST", body: made)
        func there(_ id: String) async throws -> BoatConnection? { try await admin.json(path).array?.compactMap(BoatConnection.init).first { $0.id == id } }
        await session.loadConnections()
        let started = try #require(session.connections.list.value?.first { $0.id == id })
        let values = ConnectionForm(started).start

        // Someone else disables it, which the form knows nothing of.
        _ = try await admin.json("\(path)/\(id)", method: "PUT", body: started.enabled(false).saved)
        try await session.save(values.writing(.number(41998), at: ["port"]).writing(.string(renamed), at: ["id"]), in: ConnectionForm(started))
        #expect(session.connections.id(now: id) == renamed && session.connections.id(now: renamed) == renamed)
        #expect(session.connections.list.value?.contains { $0.id == renamed } == true)
        #expect(try await there(id) == nil)
        let after = try #require(try await there(renamed))
        #expect(!after.isEnabled && after.options["port"] == .number(41998))
        #expect(after.options["talkerGroups"] == started.options["talkerGroups"])

        // A name that another one has is refused in the server's words.
        _ = try await admin.json(path, method: "POST", body: made)
        await #expect(throws: ServerError(status: 401, message: "Connection with ID '\(id)' already exists")) {
            try await session.save(ConnectionForm(after).start.writing(.string(id), at: ["id"]), in: ConnectionForm(after))
        }
        #expect(session.connections.id(now: id) == id, "Another one has the name by now")

        // Someone else makes it a serial port without one, while the form still has it as it was.
        var serial = try #require(after.saved.object)
        serial["options"] = .object(["type": "serial"])
        _ = try await admin.json("\(path)/\(renamed)", method: "PUT", body: .object(serial))
        await #expect(throws: ServerError(status: nil, message: "The connection has changed.")) {
            try await session.save(ConnectionForm(after).start.writing(true, at: ["logging"]), in: ConnectionForm(after))
        }
        #expect(try await there(renamed)?.fields["logging"] == false)
        try await session.removeConnection(renamed)
        try await session.removeConnection(id)
        await #expect(throws: ServerError(status: nil, message: "The connection has changed.")) { try await session.save(values, in: ConnectionForm(started)) }
    }

    @Test func sendsAConnectionAsTheWebDoes() async throws {
        let way = try await Way(to: Live.addresses[0]), path = "/skServer/providers"
        way.answer("\(path)/by%20hand", with: "Connection updated")
        way.answer("\(path)/gps", with: "Unable to save to settings file", status: 500)
        way.answer(path, with: #"[{"id":"gps","type":"NMEA0183","options":{"type":"udp"}},{"id":"by hand","editable":false}]"#)
        let session = try await busySession(way)
        defer { session.stop() }
        await session.loadConnections()
        let list = try #require(session.connections.list.value)
        await #expect(throws: ServerError(status: 500, message: "Unable to save to settings file")) {
            try await session.save(ConnectionForm(list[0]).start.writing("gps2", at: ["id"]), in: ConnectionForm(list[0]))
        }
        #expect(session.connections.id(now: "gps") == "gps" && session.connections.list.value?.map(\.id) == ["gps", "by hand"])
        #expect(way.asked.contains("PUT \(path)/gps"))
        await #expect(throws: ServerError(status: nil, message: "The connection has changed.")) { try await session.save(ConnectionForm(list[1]).start, in: ConnectionForm(list[1])) }
        #expect(!way.asked.contains { $0.hasPrefix("PUT") && $0.contains("hand") })
    }

    /// What someone entered for one way of connecting isn't dropped for another that was saved meanwhile.
    @Test func savesNothingForAnotherWayThanTheFormHas() async throws {
        let session = try await adminSession()
        defer { session.stop() }
        let admin = try await admin(), path = "/skServer/providers", id = "test-\(UUID().uuidString.prefix(6))"
        func connection(_ options: String) throws -> JSON {
            try JSON.parse(#"{"id":"\#(id)","originalId":"\#(id)","type":"NMEA0183","enabled":false,"logging":false,"options":\#(options)}"#)
        }
        func options() async throws -> JSON? { try await admin.json(path).array?.first { $0["id"]?.string == id }?["options"] }
        _ = try await admin.json(path, method: "POST", body: try connection(#"{"type":"tcp","host":"127.0.0.1","port":41996}"#))
        await session.loadConnections()
        let form = ConnectionForm(try #require(session.connections.list.value?.first { $0.id == id }))
        let edited = form.start.writing("127.0.0.2", at: ["host"])
        let serial = try connection(#"{"type":"serial","device":"/dev/null","baudrate":4800}"#)
        _ = try await admin.json("\(path)/\(id)", method: "PUT", body: serial)
        await #expect(throws: ServerError(status: nil, message: "The connection has changed.")) { try await session.save(edited, in: form) }
        #expect(try await options() == serial["options"])
        // A way that was chosen in the form is the one that counts, whatever was saved meanwhile.
        try await session.save(form.choose("kind", "udp", in: edited), in: form)
        #expect(try await options()?["type"] == "udp")
        try await session.removeConnection(id)
    }

    /// Signal K keeps a setting that a save leaves out, so a token that was cleared has to be sent as empty.
    @Test func aTokenThatIsClearedIsGone() async throws {
        let session = try await adminSession()
        defer { session.stop() }
        let admin = try await admin(), path = "/skServer/providers", id = "test-\(UUID().uuidString.prefix(6))"
        func connection(_ host: String, _ token: String) throws -> JSON {
            try JSON.parse(#"{"id":"\#(id)","originalId":"\#(id)","type":"SignalK","enabled":false,"logging":false,"options":{"type":"ws","host":"\#(host)","port":41995,"token":"\#(token)"}}"#)
        }
        func options() async throws -> JSON? { try await admin.json(path).array?.first { $0["id"]?.string == id }?["options"] }
        func read() async throws -> ConnectionForm {
            await session.loadConnections()
            return ConnectionForm(try #require(session.connections.list.value?.first { $0.id == id }))
        }
        try await removing(id, as: admin) {
            _ = try await admin.json(path, method: "POST", body: try connection("127.0.0.1", "abc"))
            var form = try await read()
            // As on the web, it stays with another address until someone clears it.
            try await session.save(form.start.writing("127.0.0.2", at: ["host"]), in: form)
            #expect(try await options()?["token"] == "abc")
            form = try await read()
            try await session.save(form.updated(form.start, to: form.start.writing(nil, at: ["token"])), in: form)
            #expect(try await options()?["token"] == "")
            form = try await read()
            #expect(form.start["token"] == nil)

            // One that someone else saved for the old address isn't sent to a new one, nor by saving again.
            var entry = ConnectionEntry()
            @MainActor func latest() throws -> BoatConnection { try #require(session.connections.list.value?.first { $0.id == id }) }
            entry.follow(try latest())
            entry.values = entry.values.writing("127.0.0.3", at: ["host"])
            _ = try await admin.json("\(path)/\(id)", method: "PUT", body: try connection("127.0.0.2", "theirs"))
            await #expect(throws: ServerError.connectionHasChanged) { try await session.save(entry.values, in: entry.form) }
            #expect(try await options()?["host"] == "127.0.0.2")
            entry.move(to: try latest())
            try await session.save(entry.values, in: entry.form)
            let after = try await options()
            #expect(after?["host"] == "127.0.0.3" && after?["token"] == "")

            // Nor one that was typed here for an address that someone else changed.
            entry = ConnectionEntry()
            entry.follow(try latest())
            entry.values = entry.values.writing("mine", at: ["token"])
            _ = try await admin.json("\(path)/\(id)", method: "PUT", body: try connection("127.0.0.4", ""))
            await #expect(throws: ServerError.connectionHasChanged) { try await session.save(entry.values, in: entry.form) }
            entry.move(to: try latest())
            try await session.save(entry.values, in: entry.form)
            let last = try await options()
            #expect(last?["host"] == "127.0.0.4" && last?["token"] == "")
        }
    }

    @Test func addsAConnection() async throws {
        let session = try await adminSession()
        defer { session.stop() }
        let admin = try await admin(), path = "/skServer/providers", id = "test-\(UUID().uuidString.prefix(6))"
        func there() async throws -> [JSON] { (try await admin.json(path).array ?? []).filter { $0["id"]?.string == id } }
        await session.loadConnections()
        let form = ConnectionForm()
        var values = form.choose("type", "NMEA0183", in: form.start)
        values = form.choose("kind", "udp", in: values).writing(.string(id), at: ["id"]).writing(.number(41994), at: ["port"])
        #expect(form.schemaForm(for: values).errors(in: values).isEmpty)
        try await session.addConnection(values, in: form)
        #expect(session.connections.list.value?.filter { $0.id == id }.map(\.type) == ["NMEA0183"])
        let saved = try await there()
        #expect(saved.count == 1 && saved.first?["enabled"] == true)
        let sent = form.body(for: values)["options"]
        #expect(sent?["type"] == "udp" && sent?["port"] == .number(41994) && saved.first?["options"] == sent)

        // Another with the same name is refused in Signal K's own words, which is no reason to sign out.
        await #expect(throws: ServerError(status: 401, message: "Connection with ID '\(id)' already exists")) {
            try await session.addConnection(values.writing(.number(41993), at: ["port"]), in: form)
        }
        #expect(session.state == .open)
        #expect(try await there().first?["options"]?["port"] == .number(41994))
        try await session.removeConnection(id)
        #expect(try await there().isEmpty)
    }

    @Test(arguments: ["<html>Sign in</html>", "OK", "Connection updated"]) func anAddCountsOnlyOnSignalKsOwnAnswer(_ other: String) async throws {
        let way = try await Way(to: Live.addresses[0]), path = "/skServer/providers"
        let session = try await busySession(way)
        defer { session.stop() }
        await session.loadConnections()
        let before = session.connections.list.value?.map(\.id)
        // The list is read at the same address, which then says nothing either, so what shows is what was changed here.
        way.answer(path, with: other)
        let form = ConnectionForm(), values = form.start.writing("bow", at: ["id"])
        await #expect(throws: ServerError(status: nil, message: "The server answered with something else.")) { try await session.addConnection(values, in: form) }
        #expect(way.asked.contains("POST \(path)") && session.connections.list.value?.map(\.id) == before)
        way.answer(path, with: "Connection added")
        try await session.addConnection(values, in: form)
        #expect(session.connections.list.value?.map(\.id) == (before ?? []) + ["bow"])
    }

    /// A device that says what it has on the network, as a chart plotter with GoFree does, is found and heard of.
    @Test func searchesTheNetwork() async throws {
        let way = try await Way(to: Live.addresses[0]), run = "/skServer/runDiscovery", name = "Plotter \(UUID().uuidString.prefix(6))"
        let session = try await busySession(way)
        defer { session.stop() }
        #expect(!session.connections.hearsSearches)
        let hearing = Task { await session.keepHousekeeping() }
        defer { hearing.cancel() }
        await until("hears what Signal K says") { session.connections.hearsSearches }

        let began = Date.now
        try await session.searchForConnections(at: began)
        #expect(way.asked.filter { $0 == "PUT \(run)" }.count == 1)
        let plotter = NWConnection(host: "127.0.0.1", port: 2052, using: .udp)
        plotter.start(queue: .global())
        defer { plotter.cancel() }
        let says = Data(#"{"Name":"\#(name)","SerialNumber":"7","IP":"10.9.8.7","Services":[{"Service":"nmea-0183","Port":10110}]}"#.utf8)
        func found() -> BoatConnection? { session.connections.found.first { $0.id == "\(name) (7)" } }
        for _ in 0..<80 where found() == nil {
            plotter.send(content: says, completion: .idempotent)
            try await Task.sleep(for: .milliseconds(100))
        }
        #expect(found()?.type == "NMEA0183" && found()?.options["host"] == "10.9.8.7")

        // The first goes on hearing, so another soon after doesn't start, and later one starts with nothing.
        try await session.searchForConnections(at: began + 9)
        #expect(way.asked.filter { $0 == "PUT \(run)" }.count == 1 && found() != nil)
        way.answer(run, with: "No", status: 500)
        await #expect(throws: ServerError(status: 500, message: "No")) { try await session.searchForConnections(at: began + 10) }
        #expect(session.connections.found.isEmpty)
        for (place, other) in ["<html>Sign in</html>", #"{"state":"COMPLETED"}"#].enumerated() {
            way.answer(run, with: other)
            await #expect(throws: ServerError(status: nil, message: "The server answered with something else.")) {
                try await session.searchForConnections(at: began + 20 + Double(place) * 10)
            }
        }
        hearing.cancel()
        await until("hears nothing more") { !session.connections.hearsSearches }
    }

    /// A page from something in between says nothing about the connection, so nothing changes here either.
    @Test func aSaveCountsOnlyOnSignalKsOwnAnswer() async throws {
        let way = try await Way(to: Live.addresses[0]), path = "/skServer/providers"
        way.answer(path, with: #"[{"id":"gps","type":"NMEA0183","enabled":true,"options":{"type":"udp","port":41995}}]"#)
        way.answer("\(path)/gps", with: "<html>Sign in</html>")
        let session = try await busySession(way)
        defer { session.stop() }
        await session.loadConnections()
        let form = ConnectionForm(try #require(session.connections.list.value?.first))
        let renamed = form.start.writing("bow", at: ["id"])
        await #expect(throws: ServerError(status: nil, message: "The server answered with something else.")) { try await session.save(renamed, in: form) }
        #expect(way.asked.contains("PUT \(path)/gps"))
        #expect(session.connections.list.value?.map(\.id) == ["gps"] && session.connections.id(now: "gps") == "gps" && session.connections.renames.isEmpty)
        way.answer("\(path)/gps", with: "Connection updated")
        try await session.save(renamed, in: form)
        #expect(session.connections.renames == ["gps": "bow"])
    }

    /// The other tests of connections have the answers of Signal K itself.
    @Test(arguments: ["<html>Sign in</html>", "OK", #"{"state":"COMPLETED"}"#]) func aSwitchOrARemovalCountsOnlyOnSignalKsOwnAnswer(_ other: String) async throws {
        let way = try await Way(to: Live.addresses[0]), path = "/skServer/providers"
        way.answer(path, with: #"[{"id":"gps","type":"NMEA0183","enabled":true,"options":{"type":"udp","port":41995}}]"#)
        let session = try await busySession(way)
        defer { session.stop() }
        await session.loadConnections()
        let somethingElse = ServerError(status: nil, message: "The server answered with something else.")
        // Each counts on its own answer, and not on the other's.
        for answer in [other, "Connection deleted"] {
            way.answer("\(path)/gps", with: answer)
            await #expect(throws: somethingElse) { try await session.setEnabled(false, connection: "gps") }
            #expect(session.connections.list.value?.map(\.isEnabled) == [true])
        }
        for answer in [other, "Connection updated"] {
            way.answer("\(path)/gps", with: answer)
            await #expect(throws: somethingElse) { try await session.removeConnection("gps") }
            #expect(session.connections.list.value?.map(\.id) == ["gps"])
        }
        #expect(way.asked.contains("PUT \(path)/gps") && way.asked.contains("DELETE \(path)/gps"))
        way.answer("\(path)/gps", with: "Connection updated")
        try await session.setEnabled(false, connection: "gps")
        way.answer("\(path)/gps", with: "Connection deleted")
        try await session.removeConnection("gps")
    }

    @Test func readsThePortsAndWhetherCanboatIsThere() async throws {
        let way = try await Way(to: Live.addresses[0])
        way.answer("/skServer/serialports", with: #"{"byId":["/dev/serial/by-id/gps"],"byPath":["/dev/serial/by-path/1"],"byOpenPlotter":["/dev/ttyOP_gps"],"serialports":[{"path":"/dev/ttyUSB0"},{"path":"/dev/serial/by-id/gps"}]}"#)
        way.answer("/skServer/hasAnalyzer", with: "true")
        let session = try await busySession(way)
        defer { session.stop() }
        #expect(try await session.serialPorts() == ["/dev/ttyOP_gps", "/dev/serial/by-id/gps", "/dev/serial/by-path/1", "/dev/ttyUSB0"])
        #expect(try await session.hasCanboat())
        way.answer("/skServer/serialports", with: "{}")
        way.answer("/skServer/hasAnalyzer", with: "false")
        #expect(try await session.serialPorts().isEmpty)
        #expect(try await !session.hasCanboat())
        way.answer("/skServer/serialports", with: "<html>", status: 500)
        await #expect(throws: ServerError.self) { try await session.serialPorts() }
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

    /// Removes the connection even when the test ends early, so that the server is left as it was.
    private func removing(_ id: String, as admin: Connection, _ test: @MainActor () async throws -> Void) async throws {
        let result: Result<Void, any Error>
        do { result = .success(try await test()) } catch { result = .failure(error) }
        _ = try? await admin.json("/skServer/providers/\(id.asPathPart)", method: "DELETE")
        try result.get()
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
    @Test(arguments: ["antennas", "boat", "timeouts"]) func savesAPageOfSettingsAsItWas(_ name: String) async throws {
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

    /// An empty form of the antennas would save as none.
    @Test func refusesAnAnswerThatIsNotTheAntennas() async throws {
        let way = try await Way(to: Live.addresses[0])
        let file = try #require(SettingsFile.all["antennas"])
        way.answer(file.load, with: #"{"error":"upstream unavailable"}"#)
        let session = try await busySession(way)
        defer { session.stop() }
        await #expect(throws: ServerError.self) { try await session.load(file) }
        way.answer(file.load, with: #"{"correction":"off","sensors":[]}"#)
        #expect(try await session.load(file)["sensors"] == .array([]))
    }

    /// A menu without some of the receivers would look as if the boat had no others.
    @Test func offersTheReceiversThatTheServerHears() async throws {
        let way = try await Way(to: Live.addresses[0])
        let file = try #require(SettingsFile.all["antennas"])
        let sources = "/skServer/positionSources"
        let session = try await busySession(way)
        defer { session.stop() }
        let loaded = try JSON.parse(#"{"correction":"off","sensors":[{"sensorId":"gnss1","$source":"serial.GP","fromBow":2,"fromCenter":null}]}"#)
        // Nothing reports a position, and the antenna that is set up is quiet.
        way.answer(sources, with: "[]")
        #expect(try await session.choices(for: file, in: loaded) == ["positionSources": ["serial.GP"]])
        way.answer(sources, with: #"["n2k.2","gnss1.ccrp","n2k.1"]"#)
        #expect(try await session.choices(for: file, in: loaded) == ["positionSources": ["n2k.1", "n2k.2", "serial.GP"]])
        #expect(try await session.choices(for: try #require(SettingsFile.all["boat"]), in: loaded).isEmpty)

        way.answer(sources, with: #"{"error":"Broken"}"#, status: 500)
        await #expect(throws: ServerError.self) { try await session.choices(for: file, in: loaded) }
        for other in [#"{"error":"upstream unavailable"}"#, "<!doctype html><title>Marina</title>", "[1]"] {
            way.answer(sources, with: other)
            await #expect(throws: ServerError.self, "\(other)") { try await session.choices(for: file, in: loaded) }
        }
    }

    /// Whether a save of the antennas waits for a restart is in the server's answer.
    @Test func asksForTheRestartThatTheAnswerNames() async throws {
        let way = try await Way(to: Live.addresses[0])
        let file = try #require(SettingsFile.all["antennas"])
        way.answer(file.load, with: #"{"correction":"off","sensors":[{"sensorId":"gnss1","$source":"quiet.1","fromBow":null,"fromCenter":null}]}"#)
        let session = try await busySession(way)
        defer { session.stop() }
        let loaded = try await session.load(file)
        let body = file.body(for: file.values(from: loaded), from: loaded)
        let before = session.housekeeping.waitingForRestart
        way.answer(file.saveTo, with: #"{"result":"ok","restartRequired":false}"#)
        try await session.save(body, of: file, restart: nil)
        #expect(session.housekeeping.waitingForRestart == before)
        way.answer(file.saveTo, with: #"{"result":"ok","restartRequired":true}"#)
        try await session.save(body, of: file, restart: nil)
        #expect(session.housekeeping.waitingForRestart?.contains("GPS antennas") == true)
        #expect(way.asked.count { $0 == "PUT \(file.saveTo)" } == 2)
    }

    /// Something in between, such as a marina's sign-in, can answer for the server with a 200.
    @Test(arguments: ["<!doctype html><title>Marina</title>", #"{"error":"upstream unavailable"}"#, #"{"restartRequired":true}"#])
    func refusesASaveThatTheServerDidNotAnswer(_ other: String) async throws {
        let way = try await Way(to: Live.addresses[0])
        let file = try #require(SettingsFile.all["antennas"])
        way.answer(file.saveTo, with: other)
        let session = try await busySession(way)
        defer { session.stop() }
        let before = session.housekeeping.waitingForRestart
        await #expect(throws: ServerError.self) { try await session.save(.object(["correction": "off", "sensors": .array([])]), of: file, restart: nil) }
        #expect(session.housekeeping.waitingForRestart == before)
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

    /// Something between can hang up on the web UI's address and let the rest through.
    @Test func saysWhenTheWebUIGivesNoAnswer() async throws {
        let way = try await Way(to: Live.addresses[0])
        way.hangUp(on: WebApp.webUI)
        let session = try await busySession(way)
        defer { session.stop() }
        await until("gives up on the web UI") { session.webUI == .unanswered }
        #expect(session.hasWebUI == nil)
        way.answer(WebApp.webUI, with: "", status: 404)
        await session.loadHome()
        #expect(session.webUI == .missing)
        way.answer(WebApp.webUI, with: "<p>Settings</p>", after: 0.5)
        let asking = Task { await session.loadHome() }
        try await Task.sleep(for: .milliseconds(200))
        #expect(session.webUI == .missing, "Asking again takes the list away")
        await asking.value
        #expect(session.webUI == .there)
        way.hangUp(on: WebApp.webUI)
        await session.loadHome()
        #expect(session.webUI == .there, "It was there before")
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
    /// What was asked since something was first answered in the server's place, as "GET /path".
    var asked: [String] { queue.sync { heard } }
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
            near.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, _, _ in
                guard let self, let data else { return near.cancel() }
                let head = String(decoding: data, as: UTF8.self)
                let words = head.split(separator: " ", maxSplits: 2)
                guard words.count > 1 else { return near.cancel() }
                heard.append("\(words[0]) \(words[1])")
                guard let page = pages[String(words[1])] else {
                    // With one request on each connection, none gets past.
                    return join(near, after: Data(head.replacing("Connection: keep-alive", with: "Connection: close").utf8))
                }
                if page.status == 0 { return near.cancel() }
                let answer = "HTTP/1.1 \(page.status) Answer\r\nContent-Type: application/json\r\nContent-Length: \(page.body.utf8.count)\r\nConnection: close\r\n\r\n\(page.body)"
                queue.asyncAfter(deadline: .now() + page.delay) {
                    near.send(content: Data(answer.utf8), contentContext: .finalMessage, isComplete: true, completion: .idempotent)
                }
            }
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

    /// Answers in the server's place, for a boat in a state that the test servers aren't in.
    func answer(_ path: String, with body: String, status: Int = 200, after delay: Double = 0) {
        queue.sync { pages[path] = (body, status, delay) }
    }

    /// Ends the connection in place of an answer.
    func hangUp(on path: String) { answer(path, with: "", status: 0) }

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
