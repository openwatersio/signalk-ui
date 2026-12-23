import SignalKCore
import SignalKServer
import SwiftUI

enum Place: String {
    case home, data, notifications, account
}

/// The main menu: a glass bar on a phone, and a bar or a sidebar on a tablet. Without a server there is only one thing to
/// do, so it's the whole screen.
struct MainView: View {
    @Environment(Servers.self) private var servers
    @SceneStorage("place") private var place = Place.home
    @State private var isSigningIn = false

    var body: some View {
        if let session = servers.open {
            menu(session)
                .environment(session)
                .sheet(isPresented: $isSigningIn) {
                    NavigationStack { SignInView(session: session).id(session.id) }.themed()
                }
                .environment(\.isSigningIn, $isSigningIn)
        } else {
            NavigationStack { AddServerView(isFirst: true) }
        }
    }

    private func menu(_ session: Session) -> some View {
        TabView(selection: $place) {
            Tab("Home", systemImage: "house", value: Place.home) { HomeView().id(session.id) }
            Tab("Data", systemImage: "cylinder.split.1x2", value: Place.data) { DataView().id(session.id) }
            Tab("Notifications", systemImage: "bell", value: Place.notifications) { NotificationsView().id(session.id) }
                .badge(session.notifications.count { !$0.isAcknowledged })
            Tab("Account", systemImage: "person.crop.circle", value: Place.account) { AccountView() }
        }
        .tabViewStyle(.sidebarAdaptable)
        .modifier(StatusAccessory(session: session))
        .onChange(of: servers.destination, initial: true) {
            guard let destination = servers.destination else { return }
            place = destination
            servers.destination = nil
        }
    }
}

extension EnvironmentValues {
    /// Whether the sign-in for the boat that is open shows.
    @Entry var isSigningIn: Binding<Bool> = .constant(false)
}

/// The one line that matters wherever you are, in the system's own place for it: an alarm on another boat, or that this
/// one can't be reached.
private struct StatusAccessory: ViewModifier {
    let session: Session
    @Environment(Servers.self) private var servers

    func body(content: Content) -> some View {
        TimelineView(.periodic(from: .now, by: 1)) { timeline in
            let isLost = session.isLost(at: timeline.date)
            let elsewhere = servers.alarmElsewhere
            content.tabViewBottomAccessory(isEnabled: elsewhere != nil || isLost) {
                if let elsewhere {
                    AlarmLine(session: elsewhere.session, notification: elsewhere.notification)
                } else if isLost {
                    StatusLine(text: "Can’t reach Signal K. Trying again…", systemImage: "wifi.exclamationmark", color: .secondary)
                }
            }
        }
    }
}

/// An alarm in one line, with the boat it's on. Touching it goes there.
struct AlarmLine: View {
    let session: Session
    let notification: BoatNotification
    @Environment(Servers.self) private var servers

    var body: some View {
        Button { servers.open(session, at: .notifications) } label: {
            StatusLine(text: "\(session.server.name): \(notification.title)", systemImage: notification.level.systemImage, color: .red)
        }
        .buttonStyle(.plain)
    }
}

private struct StatusLine: View {
    let text: String
    let systemImage: String
    let color: Color

    var body: some View {
        Label { Text(text).lineLimit(2).minimumScaleFactor(0.8) } icon: { Image(systemName: systemImage).foregroundStyle(color) }
            .font(.subheadline.weight(.medium))
            .padding(.horizontal)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(.rect)
    }
}

/// What a page shows in place of the boat's own content, until there is some.
struct BoatContent<Content: View>: View {
    @Environment(Session.self) private var session
    @Environment(\.isSigningIn) @Binding private var isSigningIn
    let hasContent: Bool
    @ViewBuilder let content: Content

    var body: some View {
        switch session.state {
        case .needsSignIn:
            ContentUnavailableView {
                Label(session.isSignedOut ? "Sign in again" : "Sign in to \(session.server.name)", systemImage: "person.badge.key")
            } description: {
                Text(session.server.asked == nil ? "This boat shows nothing until someone signs in." : "Waiting for an admin")
            } actions: {
                Button(session.server.asked == nil ? "Sign in" : "See the request") { isSigningIn = true }.buttonStyle(.borderedProminent)
            }
        case .otherBoat:
            ContentUnavailableView(
                "This isn’t \(session.server.name)", systemImage: "sailboat",
                description: Text("Another boat answered at this address, so your sign-in wasn’t sent."))
        case .certificate(let certificate, let address, let isChanged):
            CertificateView(certificate: certificate, isChanged: isChanged) { session.trust(certificate, at: address) }
        default:
            if hasContent {
                content
            } else {
                TimelineView(.periodic(from: .now, by: 1)) { timeline in
                    if session.isLost(at: timeline.date) {
                        ContentUnavailableView(
                            "Can’t reach \(session.server.name)", systemImage: "wifi.exclamationmark",
                            description: Text("Check that this device is on the boat’s network."))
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
            Label(isChanged ? "The certificate changed" : "Is this your boat?", systemImage: "lock.trianglebadge.exclamationmark")
        } description: {
            Text(
                isChanged
                    ? "It may have been renewed, or this may be another server. Your sign-in wasn’t sent, and if you trust this one you sign in to it again."
                    : "This server made its own certificate, so nobody else vouches for it. If you trust this network, the app remembers the certificate and refuses any other.")
            Text(certificate.name)
            Text(certificate.readable).font(.caption.monospaced())
        } actions: {
            Button("Trust it", action: trust).buttonStyle(.bordered)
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
