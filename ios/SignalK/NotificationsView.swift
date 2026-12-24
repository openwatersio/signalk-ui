import SignalKCore
import SignalKServer
import SwiftUI

/// What on the boat needs someone, most urgent first.
struct NotificationsView: View {
    @Environment(Session.self) private var session
    @Environment(\.joining) @Binding private var joining

    var body: some View {
        NavigationStack {
            BoatContent(hasContent: session.state == .open || !session.notifications.isEmpty || request != nil) {
                if session.notifications.isEmpty, request == nil {
                    ContentUnavailableView(
                        "Nothing needs your attention", systemImage: "bell",
                        description: Text("Notifications show up here when something does."))
                } else {
                    TimelineView(.periodic(from: .now, by: 1)) { timeline in
                        List {
                            if !session.notifications.isEmpty { Section { ForEach(session.notifications) { row($0, now: timeline.date) } } }
                            if let request { Section { requestRow(request) } }
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
            .navigationTitle("Notifications")
            .navigationDestination(for: DataStep.self, destination: DataPage.init)
        }
    }

    /// This device's own request for access, and what it needs.
    private var request: (title: String, line: String)? {
        if let asked = session.server.asked { return ("Waiting for an admin", "To approve “\(asked.device)”") }
        return session.refusal.map { ($0.text, "You can request access again.") }
    }

    private func requestRow(_ request: (title: String, line: String)) -> some View {
        Button { joining = .status } label: {
            Label {
                VStack(alignment: .leading, spacing: 2) {
                    Text(request.title).foregroundStyle(Color.primary)
                    Text(request.line).font(.subheadline).foregroundStyle(Color.secondary)
                }
            } icon: { Image(systemName: "person.badge.key").foregroundStyle(Color.secondary) }
        }
    }

    private func row(_ notification: BoatNotification, now: Date) -> some View {
        NavigationLink(value: DataStep.value(notification.subject)) {
            NotificationLabel(notification: notification, now: now)
        }
        .opacity(notification.isAcknowledged ? 0.6 : 1)
    }
}

struct NotificationLabel: View {
    @Environment(Session.self) private var session
    let notification: BoatNotification
    let now: Date

    var body: some View {
        Label {
            VStack(alignment: .leading, spacing: 2) {
                Text(session.title(of: notification))
                Text(notification.standing(now: now)).font(.subheadline).foregroundStyle(.secondary)
            }
        } icon: {
            Image(systemName: notification.level.systemImage).foregroundStyle(notification.level.color)
        }
    }
}
