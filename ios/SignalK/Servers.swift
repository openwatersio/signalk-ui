import Foundation
import Network
import Observation
import SignalKCore
import SignalKServer
import WebKit

/// Every server this device knows, and which one is open. All stay connected while the app is in front, except the demo,
/// which nobody waits to hear from: it connects while it's open, and opens only when someone chooses it.
@Observable
final class Servers {
    private(set) var sessions: [Session] = []
    private(set) var openID: UUID?
    /// Where in the menu to go next, such as after touching an alert.
    var destination: Place?
    /// The notification someone touched, for its page to open.
    var touched: Touched?
    /// Counts them, so whatever covers the page closes.
    private(set) var timesTouched = 0

    struct Touched: Equatable {
        let boat: UUID
        let id: String
    }

    @ObservationIgnored private let secrets = Keychain()
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private var monitor: NWPathMonitor?
    @ObservationIgnored private var network: NWPath?

    /// Saved servers this version can't read.
    @ObservationIgnored private let unread: [Data]
    private static let key = "servers"
    private static let openKey = "openServer"

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        #if DEBUG
        // A UI test starts from a new install.
        if CommandLine.arguments.contains("-reset") { defaults.dictionaryRepresentation().keys.forEach(defaults.removeObject) }
        #endif
        let kept = defaults.data(forKey: Self.key)
        let (saved, unread) = kept.map(SavedServer.all) ?? ([.demo], [])
        self.unread = unread
        sessions = saved.map(session)
        openID = defaults.string(forKey: Self.openKey).flatMap(UUID.init)
        WebAppFiles.hasAlarm = { [weak self] in self?.alarmsNow.isEmpty == false }
        WebAppFiles.forgetEarlier()
        if open == nil { openID = own.first?.id }
        // From now on this isn't a new install, so a demo that is removed stays out of the list until someone asks for it.
        if kept == nil { save() }
        // What belongs to one this version can't read waits for a version that can.
        guard unread.isEmpty else { return }
        secrets.keepOnly(saved.map(\.id))
        Task { await WebAppPage.keepOnly(saved.map(\.id)) }
    }

    var open: Session? { sessions.first { $0.id == openID } }

    /// Every boat but the demo.
    var own: [Session] { sessions.filter { !$0.server.isDemo } }

    private var connected: [Session] { sessions.filter { !$0.server.isDemo || $0.id == openID } }

    private func session(_ server: SavedServer) -> Session {
        let id = server.id
        return Session(server, secrets: secrets) { [weak self] _ in
            self?.save()
        } onSignOut: { forgetsAll in
            WebAppPage.close(id)
            Task { await WebAppPage.forgetSignIn(id, andSettings: forgetsAll) }
        }
    }

    private func save() {
        defaults.set(SavedServer.data(for: sessions.map(\.server), unread: unread), forKey: Self.key)
        defaults.set(openID?.uuidString, forKey: Self.openKey)
    }

    func start() {
        connected.forEach { $0.start() }
        guard monitor == nil else { return }
        let monitor = NWPathMonitor()
        // Another network can have another boat at the same address, so finding the right one starts over.
        monitor.pathUpdateHandler = { [weak self] path in Task { @MainActor in self?.moved(to: path) } }
        monitor.start(queue: .main)
        self.monitor = monitor
    }

    func stop() {
        monitor?.cancel()
        monitor = nil
        network = nil
        sessions.forEach { $0.stop() }
    }

    private func moved(to path: NWPath) {
        defer { network = path }
        guard let network, network != path, path.status == .satisfied else { return }
        connected.forEach { $0.restart() }
    }

    /// The address, when another boat in the list goes by the same name.
    func tellingAddress(of session: Session) -> String? {
        let isShared = sessions.contains { $0 !== session && $0.server.name.localizedCaseInsensitiveCompare(session.server.name) == .orderedSame }
        return isShared ? session.address.withoutScheme : nil
    }

    func open(_ session: Session, at place: Place? = nil) {
        if let open, open !== session, open.server.isDemo { open.stop() }
        openID = session.id
        if monitor != nil { session.start() }
        if let place { destination = place }
        save()
    }

    /// Opens a notification's page, from wherever someone touched it.
    func open(_ session: Session, showing id: String) {
        touched = Touched(boat: session.id, id: id)
        timesTouched += 1
        open(session, at: .notifications)
    }

    /// Opens the demo, and puts it in the list when it isn't there: someone can have removed it, or have saved their list before
    /// there was one.
    func openDemo() {
        if let demo = sessions.first(where: \.server.isDemo) { return open(demo, at: .home) }
        let demo = session(.demo)
        sessions.append(demo)
        open(demo, at: .home)
    }

    /// Adds a boat, which stays closed until someone is through the ways into it. One that is already here opens, and learns another
    /// address, unless that would undo its https.
    func add(_ arrival: Arrival, name: String, certificate: String?) throws(UsesHTTPS) -> Session {
        // The demo matches only at its own address, and is the better answer there.
        let matching = sessions.filter { $0.server.matches(arrival) }
        if let known = matching.first(where: \.server.isDemo) ?? matching.first {
            guard known.add(arrival, certificate: certificate) else { throw UsesHTTPS(name: known.server.name) }
            open(known, at: .home)
            return known
        }
        let added = session(SavedServer(name: name, arrival: arrival, certificate: certificate))
        sessions.append(added)
        save()
        added.start()
        return added
    }

    /// Forgets a server, with its sign-in and whatever its web apps kept here.
    func remove(_ session: Session) {
        session.discard()
        secrets.forget(session.id)
        sessions.removeAll { $0.id == session.id }
        if openID == session.id { openID = own.first?.id }
        save()
        let id = session.id
        WebAppPage.close(id)
        Task {
            await WebAppPage.forgetSignIn(id, andSettings: true)
            // The empty store goes the next time the app opens, if a page still holds it now.
            try? await WKWebsiteDataStore.remove(forIdentifier: id)
        }
    }

    /// Whether someone already chose to believe this certificate at this address.
    func knows(_ certificate: Certificate, at address: String) -> Bool {
        sessions.contains { $0.server.certificates[address] == certificate.fingerprint }
    }

    /// An alarm that nobody has acknowledged, on one of the boats.
    struct Alarm {
        let session: Session
        let notification: BoatNotification
    }

    /// The most urgent alarm on a boat that isn't open, and how many more there are. Where nothing else on the page says what
    /// the open boat raises, such as in a web app, that one's count too.
    ///
    /// - Parameter besides: The open boat's alarm that the page is about, by its id.
    func alarm(isAppOpen: Bool, besides: String? = nil) -> (first: Alarm, more: Int)? {
        let shown = connected.filter { isAppOpen || $0.id != openID }.flatMap(alarms)
            .filter { !($0.session.id == openID && $0.notification.id == besides) }
        guard let first = shown.max(by: { $0.notification.level < $1.notification.level }) else { return nil }
        return (first, shown.count - 1)
    }

    /// What the line on an open web app stands for, each by its boat and its place there.
    var alarmsNow: [String: BoatNotification] {
        Dictionary(connected.flatMap(alarms).map { ("\($0.session.id) \($0.notification.id)", $0.notification) }) { first, _ in first }
    }

    private func alarms(on session: Session) -> [Alarm] {
        session.notifications.filter { !$0.isAcknowledged && $0.level >= .alarm && !session.closedIDs.contains($0.id) }.map { Alarm(session: session, notification: $0) }
    }
}

extension String {
    /// An address as people write it.
    var withoutScheme: String { replacing(/^https?:\/\//, with: "") }
}

struct UsesHTTPS: Error {
    let name: String
}

extension Session {
    /// The most urgent notification nobody has acknowledged.
    var urgent: BoatNotification? { notifications.first { !$0.isAcknowledged } }

    /// How much needs someone here: what the boat raises, who asks for access, and what Signal K itself needs. Not being able
    /// to tell who asks counts as one.
    var waitingCount: Int {
        let asking = if case .failed = requests { 1 } else { requests.value?.count ?? 0 }
        let waits = housekeeping.waitingForRestart == nil ? 0 : 1
        return notifications.count { !$0.isAcknowledged } + asking + waits + housekeeping.notices.count
    }
}
