import SignalKCore
import SignalKServer
import SwiftUI
import UserNotifications

/// Tells someone about the boat's notifications outside the app, while the app can hear them.
///
/// iOS closes the connection half a minute after the app leaves the screen. Hearing an alarm later takes Apple's
/// permission for Local Push, so this only covers the app being open and the moments after.
@Observable
final class Alerts: NSObject {
    private(set) var isOn = UserDefaults.standard.bool(forKey: "alerts")
    /// The device's owner has turned them off in Settings.
    private(set) var isRefused = false
    @ObservationIgnored weak var servers: Servers?
    @ObservationIgnored private var told = UserDefaults.standard.data(forKey: Alerts.toldKey).flatMap { try? JSONDecoder().decode(Told.self, from: $0) } ?? Told() {
        didSet { if told != oldValue { UserDefaults.standard.set(try? JSONEncoder().encode(told), forKey: Alerts.toldKey) } }
    }

    /// Each as it was last seen.
    @ObservationIgnored private var latest: [String: Raised] = [:]

    private static let boat = "boat"
    private static let notification = "notification"
    private static let isReworded = "isReworded"
    /// Early test builds kept another scale of loudness under "told".
    private static let toldKey = "announced"
    private var center: UNUserNotificationCenter { .current() }

    func attach(_ servers: Servers) {
        self.servers = servers
        center.delegate = self
        refresh()
    }

    func refresh() {
        Task {
            let isDenied = await center.notificationSettings().authorizationStatus == .denied
            isRefused = isOn && isDenied
        }
    }

    func turn(on: Bool) async {
        if on {
            let isAllowed = (try? await center.requestAuthorization(options: [.alert, .sound, .badge])) ?? false
            isRefused = !isAllowed
            isOn = isAllowed
        } else {
            isOn = false
            isRefused = false
            told = Told()
            center.removeAllDeliveredNotifications()
        }
        UserDefaults.standard.set(isOn, forKey: "alerts")
    }

    /// Brings the device's notifications in line with every boat's.
    func update(_ all: Everything) {
        guard isOn else { return }
        let ids = Set(all.raised.map(\.id))
        // A boat that hasn't answered yet says nothing about what it raised before.
        var told = told
        defer { self.told = told }
        let over = told.forget { id in !ids.contains(id) && !all.unheard.contains { id.hasPrefix($0.uuidString) } }
        if !over.isEmpty {
            center.removeDeliveredNotifications(withIdentifiers: over)
            center.removePendingNotificationRequests(withIdentifiers: over)
        }
        // One from before the boat was last out of reach may have been answered since, so it gets no louder until it is heard again.
        for one in all.raised where !all.behind.contains(one.server) && !one.isUnworded {
            if told.tell(one.id, loudness: one.loudness, serverID: one.serverID, createdAt: one.createdAt) {
                post(
                    id: one.id, title: one.title, boat: one.boat, server: one.server, notification: one.notification, level: one.level, attempt: one.attempt)
            } else if latest[one.id].map({ $0.title != one.title || $0.level != one.level }) ?? true {
                // The one that is up can also be from before the app was last closed.
                reword(one)
            }
            latest[one.id] = one
        }
        latest = latest.filter { ids.contains($0.key) }
    }

    /// Puts better words, or a lower level, on one that is still up, without another sound.
    private func reword(_ now: Raised) {
        let id = now.id
        Task {
            // One that was only just posted isn't listed as delivered yet, and a busy device can take a while.
            var found: UNNotificationContent?
            for wait in [1, 2, 4, 8] where found == nil {
                try? await Task.sleep(for: .seconds(wait))
                found = await center.deliveredNotifications().first { $0.request.identifier == id }?.request.content
            }
            guard let up = found else { return }
            // It can have ended, or changed again, in the meantime.
            guard isOn, let one = latest[id], one.title == now.title, one.level == now.level, up.title != one.title || up.body != Self.body(one.level, boat: one.boat) else { return }
            post(
                id: id, title: one.title, boat: one.boat, server: one.server, notification: one.notification, level: one.level,
                attempt: Attempt(one.attempt.attention, makesSound: false), isReworded: true)
        }
    }

    private static func body(_ level: UrgentLevel, boat: String?) -> String { [level.name, boat].compactMap(\.self).joined(separator: " · ") }

    private func post(
        id: String, title: String, boat: String?, server: UUID?, notification: String? = nil, level: UrgentLevel, attempt: Attempt, after delay: Double? = nil, isReworded: Bool = false
    ) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = Self.body(level, boat: boat)
        content.interruptionLevel =
            switch attempt.attention {
            case .listed: .passive
            case .shown: .active
            case .asking, .sounding, .reachingOut: .timeSensitive
            }
        content.sound = attempt.makesSound ? .default : nil
        if let server {
            content.threadIdentifier = server.uuidString
            content.userInfo = [Self.boat: server.uuidString, Self.isReworded: isReworded]
            // The test is about nothing on the boat.
            if let notification { content.userInfo[Self.notification] = notification }
        }
        let trigger = delay.map { UNTimeIntervalNotificationTrigger(timeInterval: $0, repeats: false) }
        let request = UNNotificationRequest(identifier: id, content: content, trigger: trigger)
        // Handed over at once, so that taking it down later can't overtake it.
        center.add(request) { error in
            guard error != nil, !isReworded else { return }
            // A request that the device refused announced nothing.
            Task { @MainActor in _ = self.told.forget { $0 == id } }
        }
    }

    /// One that arrives by itself in a while, so there is time to lock the device.
    func test() { post(id: "test", title: "Test alarm", boat: nil, server: servers?.openID, level: .alarm, attempt: Attempt(.sounding, makesSound: true), after: 10) }

    struct Raised: Equatable {
        let id: String
        let title: String
        /// What it says is still being read.
        let isUnworded: Bool
        let boat: String?
        let server: UUID
        /// Its id on the boat, where `id` also says which boat.
        let notification: String
        let level: UrgentLevel
        let attempt: Attempt
        let serverID: String?
        let createdAt: String?

        /// One that becomes more urgent is news, even when it was already as loud as it gets.
        var loudness: Int { UrgentLevel.allCases.firstIndex(of: level)! * 10 + attempt.attention.rawValue }
    }

    struct Everything: Equatable {
        let raised: [Raised]
        /// The boats that haven't said what they raise since they were last connected.
        let unheard: [UUID]
        /// The boats that are about to say everything again.
        let behind: [UUID]
    }
}

extension Alerts: UNUserNotificationCenterDelegate {
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        notification.request.content.userInfo["isReworded"] as? Bool == true ? [.list] : [.banner, .list, .sound]
    }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let content = response.notification.request.content.userInfo
        let server = (content["boat"] as? String).flatMap(UUID.init)
        await open(server, content["notification"] as? String)
    }

    private func open(_ server: UUID?, _ notification: String?) {
        guard let servers, let session = servers.sessions.first(where: { $0.id == server }) else { return }
        if let notification { servers.open(session, showing: notification) } else { servers.open(session, at: .notifications) }
    }
}

/// Passes on every boat's notifications as they change, and as they go unanswered. The demo's are nobody's to answer, so they
/// stay in the app.
struct Alerting: ViewModifier {
    @Environment(Servers.self) private var servers
    @Environment(Alerts.self) private var alerts
    @State private var wakes = 0

    private struct Wake: Equatable {
        let at: Date?
        let count: Int
    }

    func body(content: Content) -> some View {
        let now = Date.now
        let all = all(at: now)
        content
            .onAppear { alerts.attach(servers) }
            .onChange(of: all, initial: true) { alerts.update(all) }
            .onChange(of: alerts.isOn) { alerts.update(all) }
            .task(id: Wake(at: nextStep(after: now), count: wakes)) {
                guard let next = nextStep(after: now) else { return }
                try? await Task.sleep(for: .seconds(max(0, next.timeIntervalSinceNow)))
                if !Task.isCancelled { wakes += 1 }
            }
    }

    /// When the next one that nobody answers gets louder.
    private func nextStep(after now: Date) -> Date? {
        servers.own.flatMap { session in session.notifications.compactMap { session.climbs.nextStep($0, after: now) } }.min()
    }

    private func all(at now: Date) -> Alerts.Everything {
        Alerts.Everything(
            raised: raised(at: now), unheard: servers.own.filter { !$0.hasSaidNotifications }.map(\.id),
            behind: servers.own.filter(\.isCatchingUp).map(\.id))
    }

    private func raised(at now: Date) -> [Alerts.Raised] {
        servers.own.flatMap { session in
            // Whoever isn't signed in can't answer, so nothing insists that they do. One whose access ended counted on the alarms.
            let isPlain = session.access?.canSignIn == true && !session.isSignedOut
            return session.notifications.filter { !$0.isAcknowledged }.map {
                let attempt = session.climbs.attempt($0, at: now)
                return Alerts.Raised(
                    id: "\(session.id) \($0.id)", title: session.title(of: $0), isUnworded: $0.waitsForWords && session.learning.contains($0.subject),
                    boat: servers.own.count > 1 ? session.server.name : nil,
                    server: session.id, notification: $0.id, level: $0.level, attempt: isPlain ? attempt.plain : attempt,
                    serverID: $0.serverID, createdAt: $0.createdAt)
            }
        }
    }
}

struct AlertsView: View {
    @Environment(Alerts.self) private var alerts
    @Environment(\.openURL) private var openURL
    @Environment(\.scenePhase) private var phase

    var body: some View {
        let device = UIDevice.current.model
        List {
            Section {
                Toggle("Alerts on this \(device)", isOn: Binding { alerts.isOn } set: { on in Task { await alerts.turn(on: on) } })
                if alerts.isRefused {
                    Button("Open Settings") { URL(string: UIApplication.openNotificationSettingsURLString).map { openURL($0) } }
                }
            } footer: {
                Text(
                    alerts.isRefused
                        ? "Notifications are off for Signal K in Settings."
                        : "They arrive while the app is open, and for about half a minute after. An \(device) locked for longer hears nothing from the boat yet, so this must never be your only alarm."
                )
            }
            Section {
                Button("Send a test") { alerts.test() }.disabled(!alerts.isOn)
            } footer: { Text("It arrives in 10 seconds. Lock the \(device) to see it there.") }
        }
        .navigationTitle("Alerts")
        .navigationBarTitleDisplayMode(.inline)
        .onChange(of: phase) { alerts.refresh() }
    }
}
