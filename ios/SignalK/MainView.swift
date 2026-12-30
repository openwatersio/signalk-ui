import SignalKCore
import SignalKServer
import SwiftUI

enum Place: String, CaseIterable, Identifiable {
    case home, data, notifications, settings

    var id: Self { self }

    var title: String {
        switch self {
        case .home: "Home"
        case .data: "Data"
        case .notifications: "Notifications"
        case .settings: "Settings"
        }
    }

    var systemImage: String {
        switch self {
        case .home: "house"
        case .data: "cylinder.split.1x2"
        case .notifications: "bell"
        case .settings: "gearshape"
        }
    }
}

/// The main menu: a glass bar on a phone, and a bar or a sidebar on a tablet. Until a boat is open there is only one thing
/// to do, so it's the whole screen.
struct MainView: View {
    @Environment(Servers.self) private var servers
    @Environment(\.scenePhase) private var scenePhase
    @SceneStorage("place") private var place = Place.home
    @State private var joining: Joining?
    /// The boat someone is getting into. An alert can open another, which nobody asked to get into.
    @State private var joiningBoat: UUID?
    /// The web apps on the screen. Each has a line for alarms of its own.
    @State private var openApps: Set<UUID> = []

    var body: some View {
        if let session = servers.open {
            let joining = Binding {
                joiningBoat == session.id ? joining : nil
            } set: {
                joining = $0
                joiningBoat = session.id
            }
            menu(session)
                .environment(session)
                .sheet(item: joining, onDismiss: session.forgetRefusal) { way in
                    NavigationStack {
                        if way == .password {
                            SignInView(session: session)
                        } else {
                            JoinView(session: session, asksAtOnce: way == .request) { joining.wrappedValue = nil }
                        }
                    }
                    .id(session.id)
                    .themed()
                }
                .environment(\.joining, joining)
                .environment(\.openApps, $openApps)
                .environment(\.place, $place)
                // Coming back to the first boat later would open it again, and ask again.
                .onChange(of: session.id) { self.joining = nil }
                .onChange(of: servers.timesTouched) { self.joining = nil }
        } else {
            AddServerView(isFirst: true)
        }
    }

    private func menu(_ session: Session) -> some View {
        TabView(selection: $place) {
            Tab(Place.home.title, systemImage: Place.home.systemImage, value: Place.home) { HomeView().id(session.id) }
            Tab(Place.data.title, systemImage: Place.data.systemImage, value: Place.data) { DataView().id(session.id) }
            Tab(Place.notifications.title, systemImage: Place.notifications.systemImage, value: Place.notifications) { NotificationsView().id(session.id) }
                .badge(session.waitingCount)
            Tab(Place.settings.title, systemImage: Place.settings.systemImage, value: Place.settings) { SettingsView() }
        }
        .tabViewStyle(.sidebarAdaptable)
        // The badge counts it on every page. The boat's own connection says when to begin again.
        .task(id: "\(session.id) \(session.state == .open) \(session.link?.address ?? "") \(scenePhase == .background)") {
            if session.state == .open, scenePhase != .background { await session.keepHousekeeping() }
        }
        .modifier(StatusAccessory(session: session, isAppOpen: !openApps.isEmpty))
        .restartDialogs(session)
        .onChange(of: servers.destination, initial: true) {
            guard let destination = servers.destination else { return }
            place = destination
            servers.destination = nil
        }
    }
}

extension EnvironmentValues {
    /// The way into the boat that is open, while someone is taking it.
    @Entry var joining: Binding<Joining?> = .constant(nil)
    @Entry var openApps: Binding<Set<UUID>> = .constant([])
    @Entry var place: Binding<Place> = .constant(.home)
}

/// The one line that matters wherever you are, in the system's own place for it: an alarm on another boat, or that this
/// one can't be reached.
private struct StatusAccessory: ViewModifier {
    let session: Session
    let isAppOpen: Bool
    @Environment(Servers.self) private var servers

    func body(content: Content) -> some View {
        TimelineView(.periodic(from: .now, by: 1)) { timeline in
            let isLost = session.isLost(at: timeline.date)
            let elsewhere = servers.alarm(isAppOpen: false)
            content.tabViewBottomAccessory(isEnabled: !isAppOpen && (elsewhere != nil || isLost)) {
                Group {
                    if let elsewhere {
                        AlarmLine(alarm: elsewhere.first, more: elsewhere.more)
                    } else if isLost {
                        StatusLine(text: "Can’t reach Signal K. Trying again…", systemImage: "wifi.exclamationmark", color: .secondary)
                    }
                }
                // The system keeps this as tall as it is, so larger text would be cut off.
                .dynamicTypeSize(...DynamicTypeSize.xxLarge)
            }
        }
    }
}

/// The most urgent alarm in one line, with the boat it's on and how many more there are. Touching it goes there.
struct AlarmLine: View {
    let alarm: Servers.Alarm
    let more: Int
    @Environment(Servers.self) private var servers

    var body: some View {
        let text = "\(alarm.session.server.name): \(alarm.session.title(of: alarm.notification))"
        HStack(spacing: 0) {
            Button { servers.open(alarm.session, showing: alarm.notification.id) } label: {
                StatusLine(text: text, more: more, systemImage: alarm.notification.level.systemImage, color: .red)
            }
            .accessibilityLabel(more > 0 ? "\(text), and \(more) more" : text)
            .accessibilityShowsLargeContentViewer { Label(text, systemImage: alarm.notification.level.systemImage) }
            // One at a time, so an alarm that hasn't been read isn't closed with the one that has.
            Button { alarm.session.close(alarm.notification) } label: {
                Image(systemName: "xmark").foregroundStyle(.secondary).frame(minWidth: 44, minHeight: 44).contentShape(.rect)
            }
            .accessibilityLabel("Close")
        }
        .buttonStyle(.plain)
    }
}

private struct StatusLine: View {
    let text: String
    var more = 0
    let systemImage: String
    let color: Color
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        Label {
            let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout())
            layout {
                Text(text).lineLimit(2).minimumScaleFactor(0.8)
                if more > 0 { Text("and \(more) more").foregroundStyle(.secondary).fixedSize() }
            }
        } icon: { Image(systemName: systemImage).foregroundStyle(color) }
            .font(.subheadline.weight(.medium))
            .padding(.horizontal)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(.rect)
    }
}

/// What a page shows in place of the boat's own content, until there is some.
struct BoatContent<Content: View>: View {
    @Environment(Session.self) private var session
    @Environment(\.joining) @Binding private var joining
    let hasContent: Bool
    @ViewBuilder let content: Content

    var body: some View {
        switch session.state {
        case .needsSignIn:
            ContentUnavailableView {
                MessageLabel(session.isSignedOut ? "Your access ended" : "Connect to \(session.server.name)", systemImage: "person.badge.key")
            } description: {
                if session.server.asked != nil {
                    Text("Waiting for approval")
                } else if let refusal = session.refusal {
                    Text(refusal.text)
                }
            } actions: {
                if session.server.asked != nil {
                    Button("See the request") { joining = .status }.mainButton()
                } else if session.access?.canAsk == true {
                    VStack(spacing: 12) {
                        Button { joining = .request } label: { WideLabel("Request access") }
                        Button { joining = .password } label: { WideLabel("Sign in with a password") }
                    }
                    .mainButton()
                    .controlSize(.large)
                } else {
                    Button("Sign in with a password") { joining = .password }.mainButton()
                }
            }
        case .otherBoat:
            ContentUnavailableView {
                MessageLabel("This isn’t \(session.server.name)", systemImage: "sailboat")
            } description: { Text("Another boat answered at this address, so your sign-in wasn’t sent.") }
        case .certificate(let certificate, let address, let isChanged):
            CertificateView(certificate: certificate, isChanged: isChanged) { session.trust(certificate, at: address) }
        default:
            if hasContent {
                content
            } else {
                TimelineView(.periodic(from: .now, by: 1)) { timeline in
                    if session.isLost(at: timeline.date) {
                        ContentUnavailableView {
                            MessageLabel("Can’t reach \(session.server.name)", systemImage: "wifi.exclamationmark")
                        } description: { Text("Check that this device is on the boat’s network.") }
                    } else {
                        ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
                    }
                }
            }
        }
    }
}

struct CertificateView: View {
    let certificate: Certificate
    let isChanged: Bool
    let trust: () -> Void

    var body: some View {
        ContentUnavailableView {
            MessageLabel(isChanged ? "The certificate changed" : "Is this your boat?", systemImage: "lock.trianglebadge.exclamationmark")
        } description: {
            Text(
                isChanged
                    ? "It may have been renewed, or this may be another server. Your sign-in wasn’t sent, and if you trust this one you sign in to it again."
                    : "This server made its own certificate, so nobody else vouches for it. If you trust this network, the app remembers the certificate and refuses any other.")
            Text(certificate.name)
            Text(certificate.readable).font(.caption.monospaced())
        } actions: {
            Button("Trust certificate", action: trust).buttonStyle(.bordered)
        }
    }
}

extension UrgentLevel {
    /// Each level has its own shape as well as a color, so they can be told apart at night and without color.
    var systemImage: String {
        switch self {
        case .alert: "info.circle"
        case .warn: "exclamationmark.triangle"
        case .alarm: "exclamationmark.octagon"
        case .emergency: "light.beacon.max"
        }
    }

    var color: Color {
        switch self {
        case .alert: .accentColor
        case .warn: .orange
        case .alarm, .emergency: .red
        }
    }
}
