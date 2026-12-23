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
    /// How loud each one is now, so it's told again only when it gets louder.
    @ObservationIgnored private var told: [String: Loudness] = [:]

    private static let boat = "boat"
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
            told = [:]
            center.removeAllDeliveredNotifications()
        }
        UserDefaults.standard.set(isOn, forKey: "alerts")
    }

    /// Brings the device's notifications in line with every boat's.
    func update(_ raised: [Raised]) {
        guard isOn else { return }
        let ids = Set(raised.map(\.id))
        let over = told.keys.filter { !ids.contains($0) }
        if !over.isEmpty {
            center.removeDeliveredNotifications(withIdentifiers: over)
            center.removePendingNotificationRequests(withIdentifiers: over)
            for id in over { told[id] = nil }
        }
        for one in raised {
            let last = told.updateValue(one.loudness, forKey: one.id)
            if let last, last >= one.loudness { continue }
            post(id: one.id, title: one.title, boat: one.boat, server: one.server, level: one.level, loudness: one.loudness)
        }
    }

    private func post(id: String, title: String, boat: String?, server: UUID?, level: UrgentLevel, loudness: Loudness, after delay: Double? = nil) {
        let content = UNMutableNotificationContent()
        content.title = title
        content.body = [level.name, boat].compactMap(\.self).joined(separator: " · ")
        content.interruptionLevel =
            switch loudness {
            case .listed: .passive
            case .shown: .active
            case .sounding, .reachingOut: .timeSensitive
            }
        content.sound = loudness == .listed ? nil : .default
        if let server {
            content.threadIdentifier = server.uuidString
            content.userInfo = [Self.boat: server.uuidString]
        }
        let trigger = delay.map { UNTimeIntervalNotificationTrigger(timeInterval: $0, repeats: false) }
        center.add(UNNotificationRequest(identifier: id, content: content, trigger: trigger))
    }

    /// One that arrives by itself in a while, so there is time to lock the device.
    func test() { post(id: "test", title: "Test alarm", boat: nil, server: servers?.openID, level: .alarm, loudness: .sounding, after: 10) }

    /// The rungs of the ladder in docs/specs/notifications.md.
    enum Loudness: Int, Comparable {
        case listed, shown, sounding, reachingOut

        static func < (a: Loudness, b: Loudness) -> Bool { a.rawValue < b.rawValue }
    }

    struct Raised: Equatable {
        let id: String
        let title: String
        let boat: String?
        let server: UUID
        let level: UrgentLevel
        let loudness: Loudness
    }
}

extension BoatNotification {
    /// One that someone silenced, or that an admin gave no sound, is only listed.
    fileprivate var loudness: Alerts.Loudness {
        if isSilenced || !hasSound { return .listed }
        return switch level {
        case .alert: .listed
        case .warn: .shown
        case .alarm: .sounding
        case .emergency: .reachingOut
        }
    }
}

extension Alerts: UNUserNotificationCenterDelegate {
    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter, willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions { [.banner, .list, .sound] }

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let server = (response.notification.request.content.userInfo["boat"] as? String).flatMap(UUID.init)
        await open(server)
    }

    private func open(_ server: UUID?) {
        guard let servers, let session = servers.sessions.first(where: { $0.id == server }) else { return }
        servers.open(session, at: .notifications)
    }
}

/// Passes on every boat's notifications as they change.
struct Alerting: ViewModifier {
    @Environment(Servers.self) private var servers
    @Environment(Alerts.self) private var alerts

    func body(content: Content) -> some View {
        content
            .onAppear { alerts.attach(servers) }
            .onChange(of: raised, initial: true) { alerts.update(raised) }
            .onChange(of: alerts.isOn) { alerts.update(raised) }
    }

    private var raised: [Alerts.Raised] {
        servers.sessions.flatMap { session in
            session.notifications.filter { !$0.isAcknowledged }.map {
                Alerts.Raised(
                    id: "\(session.id) \($0.id)", title: $0.title, boat: servers.sessions.count > 1 ? session.server.name : nil,
                    server: session.id, level: $0.level, loudness: $0.loudness)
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
