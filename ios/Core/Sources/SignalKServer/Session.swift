#if canImport(Darwin)
import Foundation
import Observation
import SignalKCore

/// Something read from the server.
public enum Loading<Value: Sendable>: Sendable {
    case waiting
    case loaded(Value)
    case failed(String)

    public var value: Value? { if case .loaded(let value) = self { value } else { nil } }
}

/// What someone can say to a notification, for everyone on the boat.
public enum Answer: String, Sendable, CaseIterable {
    /// Someone has seen it.
    case acknowledge
    /// Its sound stops on every device, and it goes on asking for someone.
    case silence
    /// It ends for every device. Only for one that was acknowledged, where Signal K allows it.
    case clear
}

/// How a restart that someone asked for is going.
public enum Restart: Sendable, Equatable {
    case asking
    case waiting
    /// It isn't back, long after it should be.
    case slow
    /// Signal K only restarts itself with security on.
    case refused
    case failed(String)

    /// Whether it may still come back by itself.
    public var isUnderWay: Bool { [.asking, .waiting, .slow].contains(self) }
}

/// Everything about one server: the connection, who is signed in, and what the boat says. Screens read it and never
/// handle a message.
@MainActor @Observable
public final class Session: Identifiable {
    public enum State: Sendable, Equatable {
        case connecting
        case open
        case lost
        /// The server shows nothing to someone it doesn't know.
        case needsSignIn
        case otherBoat
        case certificate(Certificate, address: String, isChanged: Bool)
    }

    public nonisolated let id: UUID
    public private(set) var state = State.connecting
    /// When the connection was lost, or first tried, so a short gap can pass without a word.
    public private(set) var lostAt: Date?
    public private(set) var server: SavedServer { didSet { if server != oldValue { onChange(server) } } }
    /// What the server said this device may do, or nothing before it has.
    public private(set) var access: Access?
    /// The server no longer takes the sign-in this device had.
    public private(set) var isSignedOut = false
    /// Someone who isn't signed in where they could be, so they have nothing to answer. Whoever lost a sign-in without signing
    /// out still counts on this device, and hears alarms as before.
    public var isVisitor: Bool { access?.canSignIn == true && !server.hasSignedIn }
    /// How the last request for access ended, when it didn't end well.
    public private(set) var refusal: Refusal?
    /// What decides the colors when the boat chooses them. Missing until the boat has been asked.
    public private(set) var conditions: Conditions?
    public private(set) var notifications: [BoatNotification] = []
    /// The notifications someone closed on this device.
    public private(set) var closedIDs: Set<String> = []
    /// Whether the boat has said everything it raises since it was last connected. Until then, having none says nothing.
    public private(set) var hasSaidNotifications = false
    /// What it raises may be from before this device last heard from it: the boat is about to say it all again.
    public private(set) var isCatchingUp = false
    /// How long each notification has gone unanswered, which says how hard to try.
    public private(set) var climbs = Climbs()
    /// What is known about each value that a notification is about.
    public private(set) var about: [String: Meta] = [:]
    /// The values just asked about, so an alert can wait a moment for its words.
    public private(set) var learning: Set<String> = []
    /// The boat's data. Kept current while something reads it.
    public private(set) var data: Loading<BoatData> = .waiting
    /// Nothing has followed the data since it was read, so what it says can be from long ago.
    public private(set) var isDataOld = false
    /// The server's units, with a formula for each. Read along with the data.
    public private(set) var unitDefinitions: JSON?
    /// The units someone sees and what they may choose, once the server has said.
    public private(set) var units: UnitChoice?
    /// What each preset's units look like, by its ID. Read once something shows them.
    public private(set) var unitSamples: [String: String] = [:]
    /// The apps on the server, and how someone arranged them on Home.
    public private(set) var home: Loading<Home> = .waiting
    /// Whether the web UI is on, once an admin's device has asked.
    public private(set) var hasWebUI: Bool?
    /// Which Signal K the boat runs, once an admin's device has asked.
    public private(set) var serverVersion: String?
    /// What Signal K itself needs an admin for. Kept current while someone can see it, and what it last said stays after that.
    public private(set) var housekeeping = Housekeeping()
    /// Why the server couldn't say what is installed.
    public private(set) var housekeepingError: String?
    /// Why each notice that someone dismissed is still there, by its ID.
    public private(set) var undismissed: [String: String] = [:]
    /// How instruments reach Signal K, for an admin. Read once something shows it.
    public internal(set) var connections = Connections()
    /// The packages on the boat and in its store, while what Signal K needs is kept current.
    public internal(set) var plugins = Plugins()
    /// The server's recent log, newest last, while something keeps it with ``keepLog(for:)``.
    public internal(set) var log: [LogLine] = []
    /// Why the server won't send its log, in its own words.
    public internal(set) var logRefusal: String?
    /// Counts the readers of the log, so one that ends late doesn't empty what a newer one reads.
    @ObservationIgnored var logReader = 0
    /// The reader that reads the log for every page, when one does.
    @ObservationIgnored var logReading: Int?
    /// The connection that reader hears the log on, which ends when another takes over.
    @ObservationIgnored var logSocket: URLSessionWebSocketTask?
    /// The pages the log is read for. Each window can have one.
    @ObservationIgnored var logPages: Set<UUID> = []
    /// Ends when the change to a plugin that is under way is over. Each change sends everything saved for its plugin.
    @ObservationIgnored var pluginChange: AsyncStream<Void>?
    /// Why the list of plugins couldn't be read, when it couldn't.
    public private(set) var pluginsProblem: String?
    /// Counts the times each was asked for, since only the last answer is current.
    @ObservationIgnored var connectionReads = 0
    @ObservationIgnored var sourceNameReads = 0
    /// How the restart someone asked for is going, until Signal K is back.
    public private(set) var serverRestart: Restart?
    /// Everyone and everything asking for access. Only an admin of a boat with security on hears of any.
    public private(set) var requests: Loading<[AccessRequest]> = .waiting
    /// Where the boat is now, for what else has to reach it, such as a web app.
    public private(set) var link: Connection?
    /// Whether the boat has been checked since the device last could have changed networks.
    public private(set) var isConfirmed = false

    public enum Refusal: Sendable { case denied, lost }

    @ObservationIgnored private let secrets: any Secrets
    @ObservationIgnored private let onChange: (SavedServer) -> Void
    @ObservationIgnored private let onSignOut: (_ forgetsAll: Bool) -> Void
    @ObservationIgnored private var running: Task<Void, Never>?
    @ObservationIgnored private var asking: Task<Void, Never>?
    @ObservationIgnored private var socket: URLSessionWebSocketTask?
    @ObservationIgnored private var feed = Feed()
    @ObservationIgnored private var raised = BoatNotifications()
    /// How far the boat's clock is ahead of this device's, in seconds.
    @ObservationIgnored private var boatAhead = 0.0
    /// What has been asked about on this connection, with the time each limit was passed.
    @ObservationIgnored private var asked: [String: String] = [:]
    /// What the boat arranged for everyone when it was last read.
    @ObservationIgnored private var boatHome: JSON?
    @ObservationIgnored private var readers = 0
    @ObservationIgnored private var isFollowing = false
    @ObservationIgnored private var redraw: Task<Void, Never>?
    @ObservationIgnored private var loading: Task<Void, Never>?
    @ObservationIgnored private var readingPartUnits: Task<Void, Never>?
    @ObservationIgnored private var readingRequests: Task<Void, Never>?
    /// Counts the times the requests were asked for, since only the last answer is current.
    @ObservationIgnored private var requestReads = 0
    /// The same for the choice of units, which saving one changes too.
    @ObservationIgnored private var unitReads = 0
    @ObservationIgnored private var sampleReads = 0
    /// Whether a page has shown them, so they are read again each time the boat is back.
    @ObservationIgnored private var wantsUnitSamples = false
    @ObservationIgnored private var readingUnits: Task<Void, Never>?
    /// The same for what was dismissed, which dismissing changes too.
    @ObservationIgnored private var dismissalReads = 0
    /// Counts the times each list was asked for, since only the last answer is current.
    @ObservationIgnored private var listReads = 0
    @ObservationIgnored var storeReads = 0
    /// What the server said about its store on its own, which can overtake an answer.
    @ObservationIgnored private var storeEvents = 0
    /// Whether what is installed has been read since the connection opened, and since the server last said it changed.
    @ObservationIgnored private var areListsCurrent = false
    /// Whether the store has been read since the connection opened, with nothing newer said meanwhile.
    @ObservationIgnored private var isStoreCurrent = false
    @ObservationIgnored private var isReadingStore = false
    @ObservationIgnored private var listsProblem: ServerError?
    var storeProblem: ServerError?
    /// The packages this app asked the server to install and hasn't heard the end of: the request is on its way, the
    /// store lists it as waiting or under way, or nothing says yet what came of it. ``plugins`` says of each that it
    /// is being installed.
    public internal(set) var installsAsked: Set<String> = [] {
        didSet {
            guard installsAsked != oldValue else { return }
            housekeeping.isHolding = !installsAsked.isEmpty
            var next = plugins
            next.hear(held: installsAsked, removing: removalsAsked)
            plugins = next
        }
    }
    /// Which of them are uninstalls.
    @ObservationIgnored var removalsAsked: Set<String> = []
    /// What is known of each of them from when its request is sent. Once the server has answered, or its answer was
    /// lost, a reading of the store settles the ones it lists as over, and npm's log the others.
    @ObservationIgnored var installsHeld: [String: Install] = [:]

    /// One request to install a version of a package, or to remove one, from when it is sent until Signal K has said what
    /// came of it.
    struct Install: Equatable {
        /// The version asked for. Nothing for a removal.
        let version: String?
        /// The connection it was asked on.
        let link: Connection
        /// Which start of Signal K it was asked of, by the id it sends when a connection opens. It forgets its queue
        /// and its logs when it restarts.
        var start: String
        /// Signal K has said something since it answered, so ``start`` is the one that took the request. After a
        /// power cut the old connection looks alive for a while, and its id is the start before.
        var isStartKnown = false
        /// How many times the store had been read when the request was sent. A reading from before says nothing of it.
        let heldAfter: Int
        /// When it was asked, by a clock that nobody sets and that goes on while the device sleeps.
        let askedAt: ContinuousClock.Instant
        /// The server has answered, or its answer was lost. Until then nothing settles it.
        var isAnswered = false
        /// Its answer was lost. Signal K looks the package up before it queues it, so it can still be about to, and what
        /// the store lists can be the end of an earlier try.
        var isLost = false
        /// The store has listed it as waiting or under way since the request was sent, so it reached Signal K, which
        /// can have it wait its turn longer than any lookup takes.
        var wasListed = false
        /// How many times the store had been read when the answer came. A reading from before can be from before
        /// Signal K queued it, and list the end of an earlier try.
        var answeredAfter = 0
        /// The finished log Signal K had for the package before this was asked. It keeps that one until npm begins
        /// again, so it says nothing of this try. Once npm is seen at work on this one, what it ends with is its own.
        var earlier: JSON?
        /// Something other than Signal K said there was no such log, so whether it had one isn't known. Until npm is
        /// seen at work, a finished log can be the earlier try's.
        var isEarlierUnknown = false

        static func == (one: Install, other: Install) -> Bool {
            one.version == other.version && one.link === other.link && one.isLost == other.isLost && one.earlier == other.earlier
                && one.isEarlierUnknown == other.isEarlierUnknown && one.askedAt == other.askedAt && one.start == other.start
                && one.isAnswered == other.isAnswered && one.wasListed == other.wasListed && one.isStartKnown == other.isStartKnown
        }

        /// npm has begun on this one, so what its log ends with is its own.
        /// Whether an entry of the store's list of changes can be this request.
        ///
        /// Signal K gives the version of an install, and marks a removal once it is its turn. One that waits its turn
        /// without a version is a removal.
        func isListed(by entry: JSON) -> Bool {
            let isRemoval = entry["isRemove"]?.bool == true || entry["isRemoving"]?.bool == true
            if let version = entry["pendingVersion"]?.string { return version == self.version }
            if version == nil { return isRemoval || entry["isWaiting"]?.bool == true }
            return !isRemoval && entry["isWaiting"]?.bool != true
        }

        mutating func begin() { (earlier, isEarlierUnknown) = (nil, false) }
    }

    /// What Signal K has of what npm said about a package: nothing when it has none.
    ///
    /// - Parameter inItsWords: whether only Signal K's own word that it has none counts. Anything else that wasn't
    ///   found, as from something in between, then says nothing about the install.
    /// - Throws: when the answer isn't a log, such as a page from something in between.
    static func installLog(_ package: String, from link: Connection, inItsWords: Bool) async throws -> JSON? {
        do {
            let answer = try await link.json(installLogPath(package))
            // A removal's log has no version. It leaves the code out while npm runs, and one that a signal ended has
            // a code of nothing.
            guard answer["log"]?.string != nil else { throw noAnswer }
            if let code = answer["code"], code != .null, code.number == nil { throw noAnswer }
            return answer
        } catch let error as ServerError where error.status == 404 && (!inItsWords || error.message.hasPrefix("No install log")) {
            return nil
        }
    }
    /// The id Signal K gave its current start when this connection opened. Every Signal K that takes an install
    /// with what it requires, from 2.28.0, sends one.
    @ObservationIgnored var serverStart: String?
    /// The id of the start of Signal K that last sent news of itself. Unlike ``serverStart``, it is never that of a
    /// connection that has gone quiet.
    @ObservationIgnored var speakingStart: String?
    /// How long Signal K can take to look a package up before it queues it: it can wait on the network for up to
    /// 2,557 seconds. An install whose answer was lost, and that npm never began on, is held that long.
    @ObservationIgnored var installLookupLimit: TimeInterval = 50 * 60

    /// Counts the times both were forgotten, as at a sign-out, so that an answer from before changes nothing after.
    @ObservationIgnored var installsForgotten = 0
    @ObservationIgnored private var waitingForReturn: Task<Void, Never>?

    private static let allNotified = "all-notified"
    /// How long an alert waits to learn how to say what it is about.
    private static let wordsLimit: TimeInterval = 1
    static let retry = Duration.seconds(2)
    /// How often to look again at a boat that shows nothing: an admin can open it to everyone at any time.
    private static let retryLocked = Duration.seconds(30)
    /// Live data redraws at most this often, however fast it arrives.
    private static let redrawEvery = Duration.milliseconds(500)
    private static let selfContext = "vessels.self"
    private static let requestsPath = "/skServer/security/access/requests"
    private static let unitsPath = "/signalk/v1/unitpreferences"
    private static let ownUnitsPath = "/signalk/v1/applicationData/user/unitpreferences/1.0.0"
    /// The server drops a request after an hour, and doesn't say so.
    private static let rereadRequests = Duration.seconds(5 * 60)
    /// The name is from 0.1.0 of the web UI, so it stays.
    private static let dismissedPath = "/signalk/v1/applicationData/global/signalk-ui-failing-addons/1.0.0"
    /// How often to look at the clock while plugins say the same thing.
    private static let lookEvery = Duration.seconds(5)
    private static let looksPerReread = 12
    private static let slowAfter = Duration.seconds(90)

    /// - Parameter onSignOut: What else has to forget the sign-in. Whether it forgets all that was kept too: when someone
    ///   chose to, or when another server may be there now, but not when the server only refused it.
    public init(
        _ server: SavedServer, secrets: any Secrets, onChange: @escaping (SavedServer) -> Void = { _ in },
        onSignOut: @escaping (_ forgetsAll: Bool) -> Void = { _ in }
    ) {
        id = server.id
        self.server = server
        self.secrets = secrets
        self.onChange = onChange
        self.onSignOut = onSignOut
    }

    /// The token for where the boat is now, if someone has signed in there. Web apps sign in the same way.
    public var token: String? { link.flatMap { token(at: $0.address) } }

    private func token(at address: String) -> String? { secrets.token(for: id, at: address) }

    /// Where the boat answered last, which is where someone signs in.
    public var address: String { server.addresses.first ?? "" }

    /// Whether the boat has been out of reach long enough to say so.
    public func isLost(at now: Date) -> Bool {
        (state == .lost || state == .connecting) && lostAt.map { now.timeIntervalSince($0) > 3 } ?? false
    }

    // MARK: - Connecting

    /// Connects, and keeps connecting until stopped.
    public func start() {
        guard running == nil else { return }
        if !server.hasSignedIn, server.addresses.contains(where: { token(at: $0) != nil }) { server.hasSignedIn = true }
        if state != .open { state = .connecting }
        lostAt = lostAt ?? .now
        running = Task { [weak self] in
            while !Task.isCancelled {
                guard let pause = await self?.connect() else { break }
                try? await Task.sleep(for: pause)
            }
            if !Task.isCancelled { self?.running = nil }
        }
        followRequest()
    }

    public func stop() {
        running?.cancel()
        running = nil
        asking?.cancel()
        asking = nil
        close()
        isConfirmed = false
        isCatchingUp = true
        if state == .open {
            state = .connecting
            lostAt = nil
        }
    }

    /// Starts again from finding the boat, such as when the device has changed networks.
    public func restart() {
        let wasCatchingUp = isCatchingUp
        stop()
        // The app was here all along, so what nobody answered goes on getting louder while it looks for the boat.
        isCatchingUp = wasCatchingUp
        state = .connecting
        lostAt = .now
        start()
    }

    /// Connects once and stays until the connection ends. Says how long to wait before trying again, or nothing when that
    /// can't help without someone's say.
    private func connect() async -> Duration? {
        let found: Arrival
        do {
            found = try await reach(server.addresses, vessel: server.vessel, certificates: server.certificates)
        } catch {
            if Task.isCancelled { return nil }
            return fail(error) ? Self.retry : nil
        }
        if Task.isCancelled { return nil }
        isConfirmed = true
        if server.addresses.first != found.address { server.add(found.address) }
        let token = token(at: found.address)
        let link = Connection(address: found.address, token: token, certificate: server.certificates[found.address])
        self.link = link
        do {
            let answer = try await link.json("/skServer/loginStatus", within: Connection.patience)
            if Task.isCancelled { return nil }
            guard Access.isAnswer(answer) else { throw ServerError(status: nil, message: "Can’t reach the server.") }
            let access = Access(answer)
            self.access = access
            // The server answers as if to a stranger when it doesn't know the token.
            if token != nil, !access.isOpen, !access.isSignedIn {
                secrets.setToken(nil, for: id, at: found.address)
                forgetBoat()
                onSignOut(false)
                isSignedOut = true
                // A boat anyone may look at still shows that much, without the token.
                if access.canRead { return Self.retry }
            }
            guard access.canRead else {
                forgetBoat()
                state = .needsSignIn
                return Self.retryLocked
            }
            try await listen(link)
        } catch {
            if Task.isCancelled { return nil }
        }
        close()
        lose()
        return Self.retry
    }

    private func fail(_ error: ReachError) -> Bool {
        switch error {
        case .unreachable, .notAllowed: lose()
        case .otherBoat:
            state = .otherBoat
        case .unknownCertificate(let certificate, let address):
            state = .certificate(certificate, address: address, isChanged: false)
            return false
        case .changedCertificate(let certificate, let address):
            state = .certificate(certificate, address: address, isChanged: true)
            return false
        }
        return true
    }

    private func lose() {
        if state == .open { lostAt = .now }
        state = .lost
    }

    private func close() {
        socket?.cancel(with: .goingAway, reason: nil)
        socket = nil
        // Another boat may be at the address by the time it is used again.
        link = nil
        (serverStart, speakingStart) = (nil, nil)
        isFollowing = false
        isDataOld = true
        loading?.cancel()
        loading = nil
        readingRequests?.cancel()
        readingUnits?.cancel()
        readingUnits = nil
        feed.stopLoading()
    }

    /// What the last person could see isn't for the next one.
    private func forgetBoat() {
        feed = Feed()
        data = .waiting
        unitDefinitions = nil
        unitReads += 1
        sampleReads += 1
        units = nil
        unitSamples = [:]
        home = .waiting
        boatHome = nil
        hasWebUI = nil
        serverVersion = nil
        forgetHousekeeping()
        // A lost connection keeps the log. Another boat or person doesn't get to read it.
        logSocket?.cancel(with: .goingAway, reason: nil)
        logReader += 1
        (log, logRefusal, logReading, logSocket) = ([], nil, nil, nil)
        requests = .waiting
        conditions = nil
        raised = BoatNotifications()
        climbs = Climbs()
        about = [:]
        notifications = []
        closedIDs = []
        // What this device announced for the last person goes too, where a boat that is only away keeps it.
        hasSaidNotifications = true
    }

    private func listen(_ link: Connection) async throws {
        let socket = try link.stream()
        self.socket = socket
        socket.resume()
        feed.forgetMeta()
        let timer = Task {
            try await Task.sleep(for: .seconds(Connection.patience))
            socket.cancel()
        }
        let hello = try await socket.next()
        timer.cancel()
        guard self.socket === socket, !Task.isCancelled else { return }
        // The server sends every one it has when asked, so any it dropped while away go too. The ones on screen stay
        // until those have come, or an alarm that never ended would seem to end and start again.
        boatAhead = hello?["timestamp"]?.string.flatMap(date)?.timeIntervalSinceNow ?? 0
        serverStart = hello?["serverStartId"]?.string
        raised.startOver()
        asked = [:]
        climb(cameBack: true)
        isCatchingUp = true
        hasSaidNotifications = false
        // For a server that never says they have all come.
        let catchingUp = Task {
            try await Task.sleep(for: .seconds(1))
            isCatchingUp = false
            showNotifications()
            try await Task.sleep(for: .seconds(Connection.patience))
            hearAll()
        }
        hasRestarted()
        if access?.isAdmin != true { forgetHousekeeping() }
        state = .open
        lostAt = nil
        send(subscribing: ["notifications.*"])
        // The answer to this comes after the last one it had, unless there are very many. It changes nothing there.
        send(.object(["requestId": .string(Self.allNotified), "query": .bool(true)]))
        follow()
        let asking = Task {
            await askForConditions(link)
            await readName(link)
        }
        let checking = Task { try await keepAlive(socket) }
        let requesting = Task {
            while !Task.isCancelled {
                await loadRequests()
                try await Task.sleep(for: Self.rereadRequests)
            }
        }
        defer {
            asking.cancel()
            requesting.cancel()
            checking.cancel()
            catchingUp.cancel()
            // Nothing more is coming that an alert should wait for.
            if !Task.isCancelled, self.socket === socket { isCatchingUp = false }
        }
        Task { await loadHome() }
        Task {
            await loadUnits()
            // A page that asked while the boat was away, or as it went, got nothing.
            if wantsUnitSamples { await loadUnitSamples() }
        }
        while self.socket === socket, !Task.isCancelled {
            guard let message = try await socket.next() else { continue }
            if message["updates"] != nil { receive(Delta(message)) }
            if message["requestId"]?.string == Self.allNotified { hearAll() }
        }
    }

    /// A phone that changes networks can keep a dead connection open for minutes. An unanswered ping ends it.
    func keepAlive(_ socket: URLSessionWebSocketTask) async throws {
        while true {
            try await Task.sleep(for: .seconds(10))
            let limit = Task {
                try await Task.sleep(for: .seconds(Connection.patience))
                socket.cancel()
            }
            let isAlive = await socket.answers()
            limit.cancel()
            if !isAlive { socket.cancel() }
        }
    }

    private func send(subscribing paths: [String]) {
        let list = paths.map { JSON.object(["path": .string($0), "policy": "instant"]) }
        send(.object(["context": .string(Self.selfContext), "subscribe": .array(list)]))
    }

    private func send(_ message: JSON) {
        socket?.send(.string(message.text)) { _ in }
    }

    private func receive(_ delta: Delta) {
        // Only your own boat is subscribed to, by whichever of its names the server uses.
        guard delta.context == nil || delta.context == Self.selfContext || delta.context == server.vessel else { return }
        if var conditions {
            conditions.apply(delta)
            if conditions != self.conditions { self.conditions = conditions }
        }
        if raised.apply(delta) {
            climb()
            learn()
            if !isCatchingUp { showNotifications() }
        }
        if delta.updates.contains(where: { $0.values.contains { AccessRequest.isAbout($0.path) } }) { loadRequestsSoon() }
        feed.keepMeta(delta)
        for update in delta.updates {
            for (path, fields) in update.meta { if let known = about[path] { about[path] = Meta(fields, from: update.source, after: known) } }
        }
        // Changing the unit preferences sends every value's units at once.
        if delta.updates.contains(where: { $0.meta.count > 1 }) {
            readPartUnits()
            loadUnitsSoon()
        }
        if isFollowing, feed.apply(delta, now: Date.now.timeIntervalSince1970 * 1000) { redrawSoon() }
    }

    private func climb(cameBack: Bool = false) {
        var next = climbs
        next.follow(raised.ordered, now: .now, boatAhead: boatAhead, cameBack: cameBack)
        if next != climbs { climbs = next }
    }

    /// Asks what is known about each value that something was raised about. The limit it passed can be new since the last time.
    private func learn() {
        for one in raised.ordered where !one.isKnown {
            let passedAt = one.isFromLimit ? one.timestamp ?? "" : ""
            if asked[one.id] == passedAt { continue }
            asked[one.id] = passedAt
            if about[one.subject] == nil { learning.insert(one.subject) }
            Task {
                await readMeta(one.subject)
                learning.remove(one.subject)
            }
            Task {
                try await Task.sleep(for: .seconds(Self.wordsLimit))
                learning.remove(one.subject)
            }
        }
    }

    private func readMeta(_ path: String) async {
        guard let link else { return }
        let address = path.split(separator: ".").map { String($0).asPathPart }.joined(separator: "/")
        var fields: JSON.Object
        var changes: Int
        repeat {
            changes = feed.metaChanges(at: path)
            let answer = try? await link.json("/signalk/v1/api/vessels/self/\(address)/meta?displayUnitsOverride=true")
            guard let all = answer?.object, self.link === link else { return }
            fields = all
            // Something newer may have come while it was on its way.
        } while feed.metaChanges(at: path) != changes
        about[path] = Meta(fields)
        feed.setMeta(Meta(fields), at: path)
        redrawSoon()
    }

    /// Your own unit preferences, or the boat's when you have none.
    private func readPartUnits() {
        guard let link else { return }
        readingPartUnits?.cancel()
        readingPartUnits = Task {
            let base = Self.unitsPath
            // A widget can have a unit of its own, whatever anyone prefers.
            let definitions = try? await link.json("\(base)/definitions")
            guard self.link === link, !Task.isCancelled else { return }
            if definitions != nil, definitions != unitDefinitions { unitDefinitions = definitions }
            var preset: JSON?
            if let name = try? await link.json(Self.ownUnitsPath)["activePreset"]?.string {
                preset = try? await link.json("\(base)/presets/\(name.asPathPart)")
            }
            if preset == nil { preset = try? await link.json("\(base)/active") }
            guard let preset else { return }
            let units = BoatData.partUnits(
                preset: preset, categories: try? await link.json("\(base)/categories"), definitions: definitions,
                primary: try? await link.json("\(base)/primary-categories"))
            guard self.link === link, !Task.isCancelled else { return }
            feed.prefer(units)
            redrawSoon()
        }
    }

    // MARK: - Choosing units

    /// Asks which units someone sees and may choose. Without every answer the last one stays, since a guess could name the wrong units.
    public func loadUnits() async {
        guard let link, let access else { return }
        unitReads += 1
        let read = unitReads
        async let presets = link.json("\(Self.unitsPath)/presets")
        async let active = link.json("\(Self.unitsPath)/active")
        async let config = access.isAdmin ? link.json("\(Self.unitsPath)/config") : nil
        async let own = access.isSignedIn ? link.json(Self.ownUnitsPath) : nil
        guard let choice = try? await UnitChoice(presets: presets, active: active, config: config, own: own, access: access),
            self.link === link, read == unitReads, choice != units
        else { return }
        units = choice
    }

    /// The server can tell of many values in a row, such as after connecting.
    private func loadUnitsSoon() {
        guard readingUnits == nil else { return }
        readingUnits = Task {
            do { try await Task.sleep(for: .seconds(1)) } catch { return }
            // From here on, more to hear about may have come after what this reads.
            readingUnits = nil
            await loadUnits()
        }
    }

    /// Reads what each preset's units look like.
    public func loadUnitSamples() async {
        wantsUnitSamples = true
        guard let link, let presets = units?.presets else { return }
        sampleReads += 1
        let read = sampleReads
        guard let definitions = try? await link.json("\(Self.unitsPath)/definitions"), definitions.object != nil else { return }
        let samples = await withTaskGroup { group in
            for preset in presets {
                group.addTask { (preset.id, try? await link.json("\(Self.unitsPath)/presets/\(preset.id.asPathPart)")) }
            }
            var samples: [String: String] = [:]
            for await case (let id, let preset?) in group { samples[id] = UnitPreset.sample(of: preset, definitions: definitions) }
            return samples
        }
        // One that couldn't be read keeps what it had.
        let kept = unitSamples.filter { sample in presets.contains { $0.id == sample.key } }
        if self.link === link, read == sampleReads { unitSamples = kept.merging(samples) { $1 } }
    }

    /// Chooses the units someone sees, or with none, goes back to the boat's.
    public func chooseUnits(_ preset: String?) async throws {
        let link = try reachable()
        func isChosen() async throws -> Bool { try await link.json(Self.ownUnitsPath)["activePreset"]?.string != nil }
        func save(_ change: JSON.Object) async throws {
            // A patch leaves whatever else is kept there as it is.
            _ = try await link.json(Self.ownUnitsPath, method: "POST", body: .array([.object(change)]))
        }
        if let preset {
            try await save(["op": "add", "path": "/activePreset", "value": .string(preset)])
        } else if try await isChosen() {
            do { try await save(["op": "remove", "path": "/activePreset"]) } catch {
                // Another device may have just removed it, which the server refuses to do twice.
                if try await isChosen() { throw error }
            }
        }
        await unitsChanged(on: link) { $0.choosing(own: preset) }
    }

    /// Sets the units of everyone who hasn't chosen their own.
    public func setBoatUnits(_ preset: String) async throws {
        let link = try reachable()
        // Saving replaces the whole file, which can hold more than the preset.
        guard var config = try await link.json("\(Self.unitsPath)/config").object else {
            throw ServerError(status: nil, message: "The server answered with something else.")
        }
        guard self.link === link else { throw CancellationError() }
        config["activePreset"] = .string(preset)
        _ = try await link.json("\(Self.unitsPath)/config", method: "PUT", body: .object(config))
        await unitsChanged(on: link) { $0.choosing(boat: preset) }
    }

    /// The values' own units come over the connection. The choice shows at once, even if reading it again fails.
    private func unitsChanged(on link: Connection, _ change: (UnitChoice) -> UnitChoice) async {
        guard self.link === link else { return }
        // What is still being read can be from before the change.
        unitReads += 1
        units = units.map(change)
        await loadUnits()
    }

    public func title(of notification: BoatNotification) -> String { notification.title(about: about[notification.subject]) }
    public func subjectName(of notification: BoatNotification) -> String { notification.subjectName(about: about[notification.subject]) }

    private func hearAll() {
        guard !hasSaidNotifications else { return }
        isCatchingUp = false
        showNotifications()
        hasSaidNotifications = true
    }

    private func showNotifications() {
        if notifications != raised.ordered { notifications = raised.ordered }
        if closedIDs != raised.closedIDs { closedIDs = raised.closedIDs }
    }

    /// Takes one out of sight on this device. Nothing changes on the boat.
    public func close(_ notification: BoatNotification) {
        raised.close(notification)
        if raised.closedIDs.contains(notification.id) { closedIDs.insert(notification.id) }
    }

    // MARK: - Answering

    /// What someone here can say to it. The server refuses an answer from anyone who may only look.
    public func answers(to notification: BoatNotification) -> [Answer] {
        guard access?.canWrite == true, notification.serverID != nil else { return [] }
        return [notification.canAcknowledge ? .acknowledge : nil, notification.canSilence ? .silence : nil, notification.canClear ? .clear : nil]
            .compactMap(\.self)
    }

    /// Answers it for everyone. The change comes back from the boat, as it does to every other device.
    public func answer(_ notification: BoatNotification, with answer: Answer) async throws {
        guard let id = notification.serverID else { return }
        let path = "/signalk/v2/api/notifications/\(id.asPathPart)"
        let boat = try await reachable()
        guard answer == .clear else { return _ = try await boat.data("\(path)/\(answer.rawValue)", method: "POST") }
        // The server clears one at any level, whether or not it was acknowledged. This device may have missed that it got
        // worse, and that someone acknowledged that too, which has a time of its own.
        let now: JSON
        do {
            now = try await boat.json(path)
        } catch let error as ServerError where error.status == 404 {
            return
        }
        // It has ended, which is what was asked for.
        if now["value"]?["state"]?.string == "normal" { return }
        // While the boat is away, what was heard last says nothing of now. It is kept for the screen.
        guard link === boat, state == .open else { throw ServerError(status: nil, message: "Can’t reach the server.") }
        let status = now["value"]?["status"]
        // The boat can have said otherwise while that answer was on its way, and Signal K keeps the time of the last
        // acknowledgement on one that got worse. What was heard counts, since what is shown waits while it catches up.
        let heard = raised.ordered.first { $0.serverID == id }
        guard status?["acknowledged"]?.bool == true, status?["acknowledgedAt"]?.string == notification.acknowledgedAt,
            heard?.canClear == true, heard?.acknowledgedAt == notification.acknowledgedAt
        else { throw ServerError(status: 400, message: "It has changed since it was acknowledged") }
        _ = try await boat.data(path, method: "DELETE")
    }

    /// Those someone here can clear: acknowledged, and Signal K allows it.
    public var clearable: [BoatNotification] { notifications.filter { answers(to: $0).contains(.clear) } }

    /// Clears each of them, and tells why for each it couldn't. The server has no way to ask for all at once.
    public func clear(_ all: [BoatNotification]) async -> [any Error] {
        let tasks = all.map { notification in
            Task { () -> (any Error)? in
                do { try await answer(notification, with: .clear) } catch { return error }
                return nil
            }
        }
        var errors: [any Error] = []
        for task in tasks { if let error = await task.value { errors.append(error) } }
        return errors
    }

    // MARK: - Changing the boat

    /// Writes one of the boat's own values, and comes back when whatever takes the write says it is done. Signal K answers at once
    /// where it can, and otherwise with an address to ask, less and less often. No source is named: Signal K knows whatever takes
    /// a write by a name of its own, which the source of a reading doesn't give.
    public func put(_ value: JSON, at path: String) async throws {
        // The server takes the address as it is written, so nothing is escaped that can do without.
        let address = path.replacing(".", with: "/").addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) ?? path
        var reply = try await reachable().json("/signalk/v1/api/vessels/self/\(address)", method: "PUT", body: .object(["value": value]))
        var wait = 1
        while reply["state"]?.string == "PENDING", let href = reply["href"]?.string, href.hasPrefix("/") {
            try await Task.sleep(for: .seconds(wait))
            wait = min(2 * wait, 15)
            // Another boat can have the address by now, and is found out before anything is asked of it.
            reply = try await reachable().json(href)
        }
        // Anything else came from something in between, and says nothing of the write.
        guard reply["state"]?.string == "COMPLETED", let status = reply["statusCode"]?.number.flatMap({ Int(exactly: $0) }) else {
            throw ServerError(status: nil, message: "The server answered with something else.")
        }
        // Whatever took the write doesn't always say why it failed.
        if status >= 400 { throw ServerError(status: status, message: reply["message"]?.string ?? "") }
    }

    /// Whether this device hears of requests for access at all.
    public var answersRequests: Bool { access.map { $0.isAdmin && !$0.isOpen } ?? false }

    public func loadRequests() async {
        guard let link, answersRequests else { return requests = .waiting }
        requestReads += 1
        let read = requestReads
        let answer: Loading<[AccessRequest]>
        do {
            guard let all = AccessRequest.all(try await link.json(Self.requestsPath)) else {
                throw ServerError(status: nil, message: "The server answered with something else.")
            }
            answer = .loaded(all)
        } catch {
            // Those already here can still be answered.
            guard !(error is CancellationError), requests.value == nil else { return }
            answer = .failed((error as? ServerError)?.message ?? "Can’t reach the server.")
        }
        if self.link === link, read == requestReads { requests = answer }
    }

    /// The server announces an answer a moment before it takes the request off its list.
    private func loadRequestsSoon() {
        readingRequests?.cancel()
        readingRequests = Task {
            do { try await Task.sleep(for: .seconds(1)) } catch { return }
            await loadRequests()
        }
    }

    public func answer(_ request: AccessRequest, approves: Bool, permission: Permission, expiration: Expiration) async throws {
        let link = try reachable()
        // How many wait under its name. Without the server's list, those last heard of.
        var named = requests.value?.count { $0.identifier == request.identifier } ?? 1
        if approves {
            // The server gives the answer to the first with the name, which can be a stranger's, so a yes goes by its newest list.
            requestReads += 1
            let read = requestReads
            let list = try await link.json(Self.requestsPath)
            guard let all = AccessRequest.all(list) else {
                throw ServerError(status: nil, message: "The server answered with something else.")
            }
            // Someone who signed out in the meantime gives no answer.
            guard self.link === link else { throw CancellationError() }
            if read == requestReads { requests = .loaded(all) }
            named = AccessRequest.count(named: request.identifier, in: list)
            if named > 1 { throw ServerError(status: nil, message: "Another request uses the same name. Deny both, and they can ask again.") }
            guard all.contains(where: { $0.id == request.id }) else { throw Self.hasEnded }
        } else if let list = try? await link.json(Self.requestsPath), list.array != nil {
            named = AccessRequest.count(named: request.identifier, in: list)
            if named == 0 {
                if self.link === link { await loadRequests() }
                throw Self.hasEnded
            }
        }
        guard self.link === link else { throw CancellationError() }
        let body = JSON.object(["permissions": .string(permission.rawValue), "expiration": .string(expiration.rawValue)])
        let path = "\(Self.requestsPath)/\(request.identifier.asPathPart)/\(approves ? "approved" : "denied")"
        _ = try await link.json(path, method: "PUT", body: body)
        // A no goes to the first with the name too. All of them are denied, or the one meant could be the one left.
        // This can go once Signal K takes the request's own ID.
        var denied = approves ? 0 : 1
        if !approves {
            do {
                for _ in 1..<max(named, 1) {
                    guard self.link === link else { return }
                    _ = try await link.json(path, method: "PUT", body: body)
                    denied += 1
                }
                denied = .max
            } catch let error as ServerError where error.status == 500 {
                // The server says this when none is left, and also when it couldn't save. Its list says which.
            }
        }
        guard self.link === link else { return }
        // Reading the list can fail, and one that is answered can't be answered again.
        if let left = requests.value?.filter({
            if approves { return $0.id != request.id }
            guard $0.identifier == request.identifier, denied > 0 else { return true }
            denied -= 1
            return false
        }) {
            requests = .loaded(left)
        }
        await loadRequests()
    }

    // MARK: - Pages of settings

    /// What the server has for a page of settings.
    public func load(_ file: SettingsFile) async throws -> JSON {
        let answer = try await reachable().json(file.load)
        // A page from something in between, such as a marina's sign-in, would draw as an empty form and save as one.
        guard answer.object != nil else { throw ServerError(status: nil, message: "The server answered with something else.") }
        return answer
    }

    /// Sends a page of settings, and remembers the restart that it waits for.
    public func save(_ body: JSON, of file: SettingsFile, restart: String?) async throws {
        let link = try reachable()
        _ = try await link.json(file.saveTo, method: file.saveMethod, body: body)
        if let restart { keepHouse(link) { $0.needsRestart(for: restart) } }
    }

    private static let hasEnded = ServerError(status: nil, message: "It has ended, or was answered somewhere else.")

    func reachable() throws -> Connection {
        guard let link else { throw ServerError(status: nil, message: "Can’t reach the server.") }
        return link
    }

    // MARK: - What the boat says

    /// Reads each one, then asks for changes. The server sends nothing for a value it doesn't have, so only reading them
    /// tells a boat that doesn't say from one that hasn't answered yet.
    private func askForConditions(_ link: Connection) async {
        while !Task.isCancelled {
            var found = conditions ?? Conditions()
            var isComplete = true
            for path in Conditions.paths {
                do {
                    found.set(path, try await link.json("/signalk/v1/api/vessels/self/\(path.replacing(".", with: "/"))/value"))
                } catch let error as ServerError where [401, 403, 404].contains(error.status) {
                    // The boat doesn't say. What it said before the server went away is kept, because a server that has
                    // just started answers the same way until it hears the value again.
                } catch { isComplete = false }
            }
            if Task.isCancelled { return }
            if isComplete {
                conditions = found
                send(subscribing: Conditions.paths)
                return
            }
            try? await Task.sleep(for: Self.retry)
        }
    }

    private func readName(_ link: Connection) async {
        guard !server.isRenamed, let name = try? await link.json("/signalk/v1/api/vessels/self/name").string, !name.isEmpty
        else { return }
        server.name = name
    }

    /// The apps, and how this person or the boat arranged them.
    public func loadHome() async {
        guard let link, let access, access.canRead else { return }
        // It needs none of what Home does, and may be how someone fixes that.
        async let hasSettings: Void = findSettings(link, access)
        await arrangeHome(link, access)
        await hasSettings
    }

    /// The server lists the web UI even while it is off, so only its own address can tell.
    private func findSettings(_ link: Connection, _ access: Access) async {
        guard access.isAdmin else { return }
        // The settings are listed without it too.
        let version = (try? await link.json("/signalk"))?["server"]?["version"]?.string
        let hasWebUI: Bool
        do {
            _ = try await link.data(WebApp.webUI)
            hasWebUI = true
        } catch let error as ServerError where error.status != nil {
            hasWebUI = false
        } catch { return }
        if !Task.isCancelled, self.link === link { (self.serverVersion, self.hasWebUI) = (version, hasWebUI) }
    }

    private func arrangeHome(_ link: Connection, _ access: Access) async {
        do {
            async let webapps = link.json("/skServer/webapps")
            // The server keeps an arrangement only with security on, and one for each person who may change things.
            async let own = access.isSignedIn && access.canWrite ? link.json(Self.saved("user")) : .null
            async let boat = access.isOpen ? .null : link.json(Self.saved("global"))
            // Without the boat's, the last one read keeps showing, and before any there is still every app to open.
            let read = try? await boat
            let found = Home(installed: WebApp.all(try await webapps), own: try await own["home"], boat: read.map { $0["home"] } ?? boatHome)
            // Someone may have signed out meanwhile, and what the last person could see isn't for the next one.
            if Task.isCancelled || self.link !== link { return }
            if let read { boatHome = read["home"] }
            home = .loaded(found)
        } catch is CancellationError {
        } catch {
            // What is there still opens, and says more than an error would.
            if self.link === link, home.value == nil { home = .failed((error as? ServerError)?.message ?? "Can’t reach the server.") }
        }
    }

    private static func saved(_ whose: String) -> String { "/signalk/v1/applicationData/\(whose)/signalk-ui/1.0.0" }

    /// Keeps the boat's data current until the task is cancelled.
    public func readData() async {
        readers += 1
        follow()
        // A place in the menu that has gone out of sight, or a page being replaced by the next one.
        while !Task.isCancelled { try? await Task.sleep(for: .seconds(3600)) }
        Task {
            try? await Task.sleep(for: .seconds(2))
            readers -= 1
            if readers == 0 { unfollow() }
        }
    }

    private func follow() {
        guard readers > 0, !isFollowing, state == .open, link != nil else { return }
        isFollowing = true
        send(subscribing: ["*"])
        reloadData()
    }

    public func reloadData() {
        guard let link, isFollowing else { return }
        loading?.cancel()
        feed.startLoading()
        readPartUnits()
        loading = Task {
            do {
                let tree = try await link.json("/signalk/v1/api/vessels/self?displayUnitsOverride=true")
                if Task.isCancelled { return }
                feed.load(tree: tree)
                data = .loaded(feed.data)
                isDataOld = false
            } catch is CancellationError {
            } catch {
                feed.stopLoading()
                if data.value == nil { data = .failed((error as? ServerError)?.message ?? "Can’t reach the server.") }
            }
        }
    }

    private func unfollow() {
        guard isFollowing else { return }
        isFollowing = false
        isDataOld = true
        loading?.cancel()
        // The only unsubscribe the server accepts for data ends every subscription, so the rest start again.
        send(.object(["context": "*", "unsubscribe": .array([.object(["path": "*"])])]))
        send(subscribing: ["notifications.*"] + Conditions.paths)
    }

    private func redrawSoon() {
        guard redraw == nil else { return }
        redraw = Task {
            try? await Task.sleep(for: Self.redrawEvery)
            redraw = nil
            // Before the tree has come there is only part of the boat to show.
            if data.value != nil { data = .loaded(feed.data) }
        }
    }

    // MARK: - What Signal K itself needs

    /// Keeps what an admin has to deal with current until the task is cancelled, or the connection ends.
    ///
    /// Plugins say how they are only on a stream of its own kind, which also has the server's statistics several times a minute.
    /// So it is open only while someone can see what it says, and never wakes a device that waits for alarms.
    public func keepHousekeeping() async {
        guard let link, access?.isAdmin == true else { return }
        while !Task.isCancelled, self.link === link {
            // The boat's own connection says whether Signal K is there.
            try? await hearHousekeeping(link)
            try? await Task.sleep(for: Self.retry)
        }
    }

    private func hearHousekeeping(_ link: Connection) async throws {
        let socket = try link.stream("sendCachedValues=false&serverevents=all")
        socket.resume()
        // Much can have been installed since it was last read.
        (areListsCurrent, isStoreCurrent, isReadingStore) = (false, false, false)
        (listsProblem, storeProblem) = (nil, nil)
        keepHouse(link) { $0.resume(at: Self.now) }
        let reading = Task { await readHousekeeping(link) }
        let recalling = Task { await readDismissed(link) }
        let checking = Task { try await keepAlive(socket) }
        let looking = Task { try await look(link) }
        defer {
            for task in [reading, recalling] { task.cancel() }
            for task in [checking, looking] { task.cancel() }
            socket.cancel(with: .goingAway, reason: nil)
            // Nobody says how many there are now.
            connections.rates = [:]
        }
        try await withTaskCancellationHandler {
            // The start of Signal K this connection is to, which it says first.
            var start: String?
            while self.link === link, !Task.isCancelled {
                guard let message = try await socket.next() else { continue }
                if message["type"] == nil, let id = message["serverStartId"]?.string { start = id } else if let start { hear(from: start) }
                if message["type"]?.string == "PLUGINS_CHANGED" {
                    Task { await readLists(link) }
                } else if message["type"]?.string == "SERVERSTATISTICS" {
                    if self.link === link { connections.hear(statistics: message["data"]) }
                } else {
                    if message["type"]?.string == "APP_STORE_CHANGED" {
                        storeEvents += 1
                        if self.link === link { note(listed: message["data"]?["installing"]?.array ?? [], read: nil) }
                    }
                    keepHouse(link) { $0.hear(event: message) }
                    var next = plugins
                    if self.link === link, next.hear(event: message) { plugins = next }
                }
            }
        } onCancel: { socket.cancel(with: .goingAway, reason: nil) }
    }

    private func look(_ link: Connection) async throws {
        var looks = 0
        while true {
            try await Task.sleep(for: Self.lookEvery)
            looks += 1
            keepHouse(link) { _ in }
            let ids = Set(housekeeping.notices.map(\.id))
            // The next time it happens, nobody has tried to dismiss it yet.
            if undismissed.keys.contains(where: { !ids.contains($0) }) { undismissed = undismissed.filter { ids.contains($0.key) } }
            if listsProblem != nil { await readLists(link) }
            // An event that was missed would leave a change on its way forever.
            if isInstalling || !isStoreCurrent, !isReadingStore { await readStore(link) }
            // The server doesn't tell anyone that another admin dismissed one.
            if looks.isMultiple(of: Self.looksPerReread), housekeeping.hasFailures { await readDismissed(link) }
            // A plugin missing from an old list, or from one that couldn't be read, hasn't been uninstalled.
            let over = areListsCurrent && isStoreCurrent && housekeepingError == nil ? housekeeping.over(at: Self.now) : []
            // So that a problem that comes back is news again. Nobody asked for this, and it is tried again at the next look.
            if !over.isEmpty { try? await saveDismissed(over, false, on: link) }
        }
    }

    /// In seconds. It only goes forward, whatever someone does to the device's clock.
    private static var now: Double { Double(DispatchTime.now().uptimeNanoseconds) / 1e9 }

    /// Every change is also a look at which plugins fail.
    private func keepHouse(_ link: Connection, _ change: (inout Housekeeping) -> Void) {
        guard self.link === link else { return }
        var next = housekeeping
        change(&next)
        next.look(at: Self.now)
        if next != housekeeping { housekeeping = next }
    }

    private func forgetHousekeeping() {
        dismissalReads += 1
        waitingForReturn?.cancel()
        housekeeping = Housekeeping()
        plugins = Plugins()
        pluginsProblem = nil
        (listReads, storeReads) = (listReads + 1, storeReads + 1)
        (areListsCurrent, isStoreCurrent, listsProblem, storeProblem) = (false, false, nil, nil)
        (installsAsked, installsHeld, installsForgotten) = ([], [:], installsForgotten + 1)
        housekeepingError = nil
        undismissed = [:]
        serverRestart = nil
        (connectionReads, sourceNameReads) = (connectionReads + 1, sourceNameReads + 1)
        connections = Connections()
    }

    /// Asks again what is installed, such as after it couldn't be read.
    public func reloadHousekeeping() async { if let link { await readHousekeeping(link) } }

    private func readHousekeeping(_ link: Connection) async {
        async let lists: Void = readLists(link)
        async let store: Void = readStore(link)
        _ = await (lists, store)
    }

    /// Reads which plugins and web apps are installed.
    func readLists(_ link: Connection) async {
        listReads += 1
        let read = listReads
        areListsCurrent = false
        var problem: ServerError?
        do {
            async let plugins = list("/skServer/plugins", link)
            async let webapps = list("/skServer/webapps", link)
            let answers = try await (plugins, webapps)
            guard read == listReads, self.link === link else { return }
            keepHouse(link) {
                $0.hear(plugins: answers.0)
                $0.hear(webapps: answers.1)
            }
            var next = self.plugins
            next.hear(plugins: answers.0, webapps: answers.1)
            self.plugins = next
            areListsCurrent = true
        } catch { problem = error as? ServerError ?? Self.noAnswer }
        guard read == listReads, self.link === link, !Task.isCancelled else { return }
        listsProblem = problem
        pluginsProblem = problem?.message
        housekeepingError = (listsProblem ?? storeProblem)?.message
    }

    /// Something else can answer in the server's place, such as a proxy with a page about an error.
    private func list(_ path: String, _ link: Connection) async throws -> JSON {
        let answer = try await link.json(path)
        guard answer.array != nil else { throw Self.noAnswer }
        return answer
    }

    static let noAnswer = ServerError(status: nil, message: "It didn’t answer.")

    /// Reads the store again after asking it for a change, which it says nothing about by itself when the event is missed.
    func reloadStore(_ link: Connection) async {
        // An answer can come after the connection it was asked on is gone, and must not stop the next one's reading.
        // The connection there is now reads it at its next look instead.
        isStoreCurrent = false
        guard self.link === link else { return }
        await readStore(link)
    }

    /// Remembers which held installs Signal K lists as waiting or under way, and says which packages it lists so.
    ///
    /// - Parameter read: which reading of the store the list is from. Nothing for news Signal K sent by itself.
    @discardableResult private func note(listed changing: [JSON], read: Int?) -> Set<String> {
        var atWork: Set<String> = []
        for entry in changing {
            guard let package = entry["name"]?.string else { continue }
            let isWaiting = entry["isWaiting"]?.bool == true
            guard isWaiting || entry["isInstalling"]?.bool == true || entry["isRemoving"]?.bool == true else { continue }
            atWork.insert(package)
            guard var held = installsHeld[package] else { continue }
            // A reading begun before the request is of something else.
            if let read, read <= held.heldAfter { continue }
            guard held.isListed(by: entry) else { continue }
            held.wasListed = true
            // One that waits its turn still has the earlier log. npm begins a new one.
            if !isWaiting { held.begin() }
            installsHeld[package] = held
        }
        return atWork
    }

    /// Signal K sent news of itself, so the start it named when the connection opened is the one that is there.
    private func hear(from start: String) {
        speakingStart = start
        for (package, held) in installsHeld where held.isAnswered && !held.isStartKnown {
            var held = held
            (held.start, held.isStartKnown) = (start, true)
            installsHeld[package] = held
        }
    }

    private func readStore(_ link: Connection) async {
        storeReads += 1
        let (read, heard) = (storeReads, storeEvents)
        isReadingStore = true
        var (store, problem): (JSON?, ServerError?)
        do {
            let answer = try await link.json("/skServer/appstore/available/")
            guard answer["installing"]?.array != nil else { throw Self.noAnswer }
            store = answer
        } catch { problem = error as? ServerError ?? Self.noAnswer }
        // One that was stopped leaves the next look free to read.
        if read == storeReads { isReadingStore = false }
        // What it lists as waiting or under way is worth remembering even when a later reading has begun, which can
        // leave the package out. The copy a server without the internet keeps is from before the install.
        if let store, store["fromCache"]?.bool != true, self.link === link { note(listed: store["installing"]?.array ?? [], read: read) }
        guard read == storeReads, self.link === link, !Task.isCancelled else { return }
        // An answer that an event overtook can be older than the event, so it is asked for again at the next look.
        isStoreCurrent = problem == nil && heard == storeEvents
        // The copy of the store that a server without the internet keeps is from before the install, and says nothing of it.
        let isSavedCopy = store?["fromCache"]?.bool == true
        let changing = isSavedCopy ? [] : store?["installing"]?.array ?? []
        let atWork = note(listed: changing, read: read)
        if isStoreCurrent {
            // One the store lists as over lets go: it then says how it ended. One it still works on stays held, since
            // a later answer can leave it out. Neither counts for one whose answer was lost, unless the store has
            // listed it since, nor does a reading from before the answer.
            let over = Set(changing.compactMap { $0["name"]?.string }).subtracting(atWork)
            for (package, asked) in installsHeld where over.contains(package) {
                guard asked.isAnswered, !asked.isLost || asked.wasListed, read > asked.answeredAfter else { continue }
                // How another change to the package ended, such as a removal from another device, isn't this one's end.
                guard changing.contains(where: { $0["name"]?.string == package && asked.isListed(by: $0) }) else { continue }
                installsAsked.remove(package)
                installsHeld[package] = nil
            }
        }
        // A store that isn't there hasn't left the package out: it says nothing of it.
        let isStoreOff = problem?.status == 404
        if isStoreOff {
            // One with its store turned off has nothing to say, and what it said before no longer counts.
            (isStoreCurrent, problem) = (true, nil)
            store = .object(["installing": .array([]), "storeAvailable": .bool(false)])
        }
        if isStoreCurrent || problem != nil { keepHouse(link) { $0.hear(store: store) } }
        if isStoreCurrent, let store {
            var next = plugins
            next.hear(store: store)
            plugins = next
        }
        storeProblem = problem
        housekeepingError = (listsProblem ?? storeProblem)?.message
        guard isStoreCurrent else { return }
        // For one the store doesn't list as under way, npm's own log says when it has finished with the version that
        // was asked for. Signal K has no log for one until npm begins, and keeps the log of an earlier try, so one
        // without a log, with a log for another version, or with the log it had before this was asked can be waiting
        // its turn. That holds until Signal K has restarted, which forgets its queue. It gives each start an id, and a
        // new connection alone doesn't show a restart: the app connects again on every change of network.
        //
        // One whose answer was lost may never have reached Signal K, or Signal K can still be looking the package up,
        // and a new connection says neither. It is let go once Signal K has had longer than a lookup can take, npm
        // hasn't begun on the package since, and the store, which isn't its saved copy, doesn't list it as waiting
        // or under way.
        let forgotten = installsForgotten
        for (package, asked) in installsHeld where asked.isAnswered && !atWork.contains(package) {
            // Only a start that has sent news of itself is known to be there, and only once this hold's own is known.
            let restarted = asked.isStartKnown && speakingStart.map { $0 != asked.start } == true
            // Anything but a log, or Signal K's word that it has none, says nothing about the install. One that
            // restarted has forgotten it whatever the log says.
            let said: JSON?
            do { said = try await Self.installLog(package, from: link, inItsWords: true) } catch {
                guard self.link === link, forgotten == installsForgotten else { return }
                if restarted, installsHeld[package].map({ $0 == asked }) == true {
                    installsAsked.remove(package)
                    installsHeld[package] = nil
                }
                continue
            }
            guard self.link === link, forgotten == installsForgotten else { return }
            let log = said.flatMap { said in
                // A removal's log has no version.
                let isSame = said["version"]?.string == asked.version && (said["isRemove"]?.bool == true) == (asked.version == nil)
                return isSame && said != asked.earlier ? said.object : nil
            }
            let isOver = log?.keys.contains("code") == true && !asked.isEarlierUnknown
            let isAtWork = log?.keys.contains("code") == false
            guard installsHeld[package].map({ $0 == asked }) == true else { continue }
            if isAtWork { installsHeld[package]?.begin() }
            // Without a log, or with only the one from before, npm has not begun on the package since it was asked.
            let isNeverBegun = said == nil || (said == asked.earlier && !asked.isEarlierUnknown)
            let isGivenUp = asked.isLost && installsHeld[package]?.wasListed == false && isNeverBegun && !isSavedCopy && !isStoreOff && asked.askedAt.duration(to: .now) > .seconds(installLookupLimit)
            if isOver || isGivenUp || (restarted && !isAtWork) {
                installsAsked.remove(package)
                installsHeld[package] = nil
            }
        }
    }

    /// On the server they count for every admin on every device. With security off it keeps nothing for apps, so this device does.
    private func readDismissed(_ link: Connection) async {
        if access?.isOpen == true { return keepHouse(link) { $0.hear(dismissed: server.dismissed) } }
        dismissalReads += 1
        let read = dismissalReads
        let answer = try? await link.json(Self.dismissedPath)
        guard read == dismissalReads, !Task.isCancelled else { return }
        // One that was dismissed is better shown again than one that wasn't left out.
        keepHouse(link) { $0.hear(dismissed: answer.map { Set($0.object?.keys ?? []) } ?? $0.dismissed ?? []) }
    }

    /// Takes a problem out of sight, for every admin on every device.
    ///
    /// Its row is gone until the server refuses, so why it came back is kept here.
    public func dismiss(_ notice: Housekeeping.Notice) async throws {
        undismissed[notice.id] = nil
        let link = link
        do { try await saveDismissed([notice.id], true, on: reachable()) } catch {
            if self.link === link { undismissed[notice.id] = (error as? ServerError)?.message ?? "Can’t reach the server." }
            throw error
        }
    }

    private func saveDismissed(_ names: Set<String>, _ isDismissed: Bool, on link: Connection) async throws {
        func show(_ isDismissed: Bool) { keepHouse(link) { for name in names { $0.setDismissed(name, isDismissed) } } }
        dismissalReads += 1
        show(isDismissed)
        if access?.isOpen == true {
            server.dismissed = isDismissed ? server.dismissed.union(names) : server.dismissed.subtracting(names)
            return
        }
        let patch = names.flatMap { name -> [JSON] in
            let path = JSON.string("/" + name.replacing("~", with: "~0").replacing("/", with: "~1"))
            let add = JSON.object(["op": "add", "path": path, "value": .object(["at": .string(Date.now.formatted(.iso8601))])])
            // Removing one that another admin's screen has just removed fails the whole patch, so it is put there first.
            return isDismissed ? [add] : [add, .object(["op": "remove", "path": path])]
        }
        do { _ = try await link.json(Self.dismissedPath, method: "POST", body: .array(patch)) } catch {
            show(!isDismissed)
            throw error
        }
        await readDismissed(link)
    }

    // MARK: - Restarting Signal K

    /// A restart would cut off something on its way: a package being installed, updated or removed, or one this app
    /// has asked for.
    public var isInstalling: Bool { housekeeping.isChanging || !installsAsked.isEmpty }

    /// Asks Signal K to restart, and says how that goes until it is back.
    public func restartServer() async {
        guard serverRestart?.isUnderWay != true else { return }
        let link = link
        serverRestart = .asking
        do {
            guard let link else { throw ServerError(status: nil, message: "") }
            // Someone else can have begun an install since the store was last read, and news of it is lost with the connection.
            let isWaiting = housekeeping.waitingForRestart != nil
            (isStoreCurrent, storeProblem) = (false, nil)
            // Something can change while it answers.
            for _ in 0..<3 where !isStoreCurrent {
                await readStore(link)
                guard serverRestart == .asking else { return }
                if storeProblem != nil { break }
            }
            // Without an answer, that install could be under way.
            if !isStoreCurrent { return serverRestart = .failed(storeProblem?.message ?? "It didn’t answer.") }
            // The server looks a package up before it lists it as changing, so an install this app asked for counts too.
            if isInstalling || (isWaiting && housekeeping.waitingForRestart == nil) { return serverRestart = nil }
            _ = try await link.json("/skServer/restart", method: "PUT", within: 10)
        } catch {
            guard serverRestart == .asking else { return }
            let error = error as? ServerError
            // Losing the connection is what a restart looks like, whether or not the answer got here first.
            if error?.status != nil || link == nil || self.link === link {
                serverRestart = error?.status == 401 ? .refused : .failed(error?.status == nil ? "It didn’t answer." : error!.message)
                return
            }
        }
        guard serverRestart == .asking else { return }
        serverRestart = .waiting
        waitingForReturn = Task {
            do { try await Task.sleep(for: Self.slowAfter) } catch { return }
            if serverRestart == .waiting { serverRestart = .slow }
        }
    }

    /// Someone has read how the restart is going.
    public func forgetRestart() { serverRestart = nil }

    /// Being connected again ends the wait, also when someone restarted it by hand.
    private func hasRestarted() {
        guard let restart = serverRestart else { return }
        waitingForReturn?.cancel()
        serverRestart = nil
        if restart.isUnderWay { housekeeping.restarted() }
    }

    // MARK: - Signing in

    /// The boat, checked again just before it is told anything.
    private func confirmed(at address: String) async throws -> Connection {
        do {
            let found = try await reach([address], vessel: server.vessel, certificates: server.certificates)
            return Connection(address: found.address, certificate: server.certificates[found.address])
        } catch .otherBoat {
            throw ServerError(status: nil, message: "Another boat answered at this address, so your sign-in wasn’t sent.")
        } catch .changedCertificate {
            throw ServerError(status: nil, message: "The certificate changed, so your sign-in wasn’t sent.")
        } catch {
            throw ServerError(status: nil, message: "Can’t reach the server.")
        }
    }

    /// Signs in where the boat is now, and nowhere else: another address could be anyone's.
    public func signIn(name: String, password: String) async throws {
        let body = JSON.object(["username": .string(name), "password": .string(password), "rememberMe": true])
        let link = try await confirmed(at: address)
        let answer = try await link.json("/signalk/v1/auth/login", method: "POST", body: body)
        guard !isDiscarded else { return }
        guard let token = answer["token"]?.string else { throw ServerError(status: nil, message: "Couldn’t sign in.") }
        take(token, from: link.address)
    }

    private func take(_ token: String, from address: String) {
        era += 1
        secrets.setToken(token, for: id, at: address)
        server.asked = nil
        server.hasSignedIn = true
        refusal = nil
        isSignedOut = false
        forgetBoat()
        restart()
    }

    /// Forgets the sign-in at every address.
    public func signOut() {
        era += 1
        secrets.forget(id)
        server.hasSignedIn = false
        forgetBoat()
        onSignOut(true)
        access = nil
        isSignedOut = false
        restart()
    }

    /// A request for access is on its way to the server.
    public private(set) var isAsking = false
    /// Counts the times that who is let in here changed. An answer to what was sent before the last one is too late.
    @ObservationIgnored private var era = 0
    @ObservationIgnored private var isDiscarded = false

    /// Stops for good, for a boat that is removed. Whatever is still on its way changes nothing.
    public func discard() {
        isDiscarded = true
        era += 1
        stop()
    }

    /// Asks an admin to let this device in, with no password. It does nothing while another request is waiting.
    ///
    /// - Parameter device: What the admin sees it as.
    public func ask(as device: String) async throws {
        guard !isAsking, server.asked == nil else { return }
        isAsking = true
        defer { isAsking = false }
        refusal = nil
        let before = era
        // A new ID each time: the server refuses a second request from one it is still thinking about.
        let body = JSON.object(["clientId": .string(UUID().uuidString.lowercased()), "description": .string(device), "permissions": "readwrite"])
        let link = try await confirmed(at: address)
        let answer = try await link.json("/signalk/v1/access/requests", method: "POST", body: body)
        guard let href = answer["href"]?.string, href.hasPrefix("/") else {
            throw ServerError(status: nil, message: "The server didn’t take the request.")
        }
        guard era == before else { return }
        server.asked = AskedAccess(address: link.address, href: href, device: device)
        followRequest()
    }

    /// Someone has seen how the last request ended.
    public func forgetRefusal() { refusal = nil }

    public func stopAsking() {
        asking?.cancel()
        asking = nil
        server.asked = nil
    }

    private func followRequest() {
        guard let asked = server.asked else { return }
        asking?.cancel()
        asking = Task {
            while !Task.isCancelled {
                do {
                    let link = try await confirmed(at: asked.address)
                    let answer = try await link.json(asked.href)
                    if Task.isCancelled { return }
                    if answer["state"]?.string == "COMPLETED" {
                        if let token = answer["accessRequest"]?["token"]?.string { return take(token, from: link.address) }
                        return endRequest(.denied)
                    }
                } catch let error as ServerError where error.status == 404 || error.status == 500 && error.message.contains("not found") {
                    // The server keeps requests in memory, and forgets them after an hour or when it restarts.
                    return endRequest(.lost)
                } catch {}
                try? await Task.sleep(for: .seconds(3))
            }
        }
    }

    private func endRequest(_ refusal: Refusal) {
        server.asked = nil
        self.refusal = refusal
    }

    // MARK: - Changing what is saved

    /// Believes a certificate someone has looked at, and tries again.
    public func trust(_ certificate: Certificate, at address: String) {
        let isAnother = server.certificates[address] != certificate.fingerprint
        server.certificates[address] = certificate.fingerprint
        if isAnother { distrust(address) }
        restart()
    }

    /// Whoever holds another certificate may be another server, so someone has to sign in to it again. It could also read
    /// what the web apps kept for that address, or answer a request for access.
    private func distrust(_ address: String) {
        era += 1
        secrets.setToken(nil, for: id, at: address)
        if server.asked?.address == address { server.asked = nil }
        onSignOut(true)
    }

    public func rename(_ name: String) {
        server.isRenamed = !name.isEmpty
        if !name.isEmpty { server.name = name } else if let link { Task { await readName(link) } }
    }

    /// Another way to reach the same boat. Says no to plain HTTP where the boat uses https.
    public func add(_ arrival: Arrival, certificate: String? = nil) -> Bool {
        guard arrival.vessel == server.vessel else { return false }
        let known = server
        guard server.add(arrival.address, certificate: certificate) else { return false }
        if let certificate, known.addresses.contains(arrival.address), known.certificates[arrival.address] != certificate {
            distrust(arrival.address)
        }
        for gone in known.addresses where !server.addresses.contains(gone) { secrets.setToken(nil, for: id, at: gone) }
        restart()
        return true
    }
}

extension String {
    /// Itself as one part of an address, whatever it holds.
    var asPathPart: String { addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? self }
}
#endif
