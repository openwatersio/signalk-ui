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
        #expect(session.units?.own == nil && session.units?.canShareOwn == false)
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
        #expect(session.units?.boat == "metric" && session.units?.canShareOwn == false)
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
        listener.newConnectionHandler = { [unowned self] near in
            let far = NWConnection(to: self.server, using: .tcp)
            for connection in [near, far] { connection.start(queue: queue) }
            pass(from: near, to: far)
            pass(from: far, to: near)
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

    private func pass(from: NWConnection, to: NWConnection) {
        from.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isDone, error in
            guard let self, lets else { return }
            if let data { to.send(content: data, completion: .idempotent) }
            if isDone || error != nil { to.cancel() } else { pass(from: from, to: to) }
        }
    }
}
#endif
