import SignalKCore
import SignalKServer
import SwiftUI

/// What on the boat needs someone, most urgent first.
struct NotificationsView: View {
    @Environment(Session.self) private var session

    var body: some View {
        NavigationStack {
            BoatContent(hasContent: session.state == .open || !session.notifications.isEmpty) {
                if session.notifications.isEmpty {
                    ContentUnavailableView(
                        "Nothing needs your attention", systemImage: "bell",
                        description: Text("Notifications show up here when something does."))
                } else {
                    TimelineView(.periodic(from: .now, by: 1)) { timeline in
                        List(session.notifications) { row($0, now: timeline.date) }
                    }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
            .navigationTitle("Notifications")
            .navigationDestination(for: DataStep.self, destination: DataPage.init)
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
