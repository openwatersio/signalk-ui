import SignalKCore
import SignalKServer
import SwiftUI

/// What on the boat needs someone, most urgent first.
struct NotificationsView: View {
    @Environment(Session.self) private var session
    @Environment(Servers.self) private var servers
    @Environment(\.joining) @Binding private var joining
    @State private var path = NavigationPath()

    var body: some View {
        NavigationStack(path: $path) {
            BoatContent(hasContent: hasContent) {
                if session.notifications.isEmpty, request == nil, waiting.isEmpty, failure == nil {
                    ContentUnavailableView(
                        "Nothing needs your attention", systemImage: "bell",
                        description: Text("Notifications show up here when something does."))
                } else {
                    TimelineView(.periodic(from: .now, by: 1)) { timeline in
                        List {
                            if !session.notifications.isEmpty {
                                Section { ForEach(session.notifications) { AlarmRow(notification: $0, now: timeline.date) } }
                            }
                            if !waiting.isEmpty || failure != nil { requests }
                            if let request { Section { requestRow(request) } }
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
            .navigationTitle("Notifications")
            .navigationDestination(for: DataStep.self, destination: DataPage.init)
            .navigationDestination(for: NotificationStep.self) { step in
                switch step {
                case .alarm(let id): AlarmPage(id: id)
                case .request(let request): RequestPage(request: request)
                }
            }
        }
        // The one someone touched, wherever they were.
        .onChange(of: servers.touched, initial: true) {
            guard let touched = servers.touched, touched.boat == session.id else { return }
            path = NavigationPath([NotificationStep.alarm(touched.id)])
            servers.touched = nil
        }
    }

    /// It only says that nothing needs anyone once it can tell.
    private var hasContent: Bool {
        if !session.notifications.isEmpty || request != nil { return true }
        if case .waiting = session.requests, session.answersRequests { return false }
        return session.state == .open
    }

    private var waiting: [AccessRequest] { session.requests.value ?? [] }
    private var failure: String? { if case .failed(let why) = session.requests { why } else { nil } }

    private var requests: some View {
        Section {
            if let failure {
                LabeledContent {
                    Button("Try again") { Task { await session.loadRequests() } }
                } label: {
                    Text("Couldn’t load access requests")
                    Text(failure)
                }
            }
            ForEach(waiting) { request in
                NavigationLink(value: NotificationStep.request(request)) {
                    Label {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(request.title)
                            Text(request.line).font(.subheadline).foregroundStyle(.secondary)
                        }
                    } icon: { Image(systemName: request.systemImage).foregroundStyle(.tint) }
                }
            }
        } header: { if !session.notifications.isEmpty { Text("Access requests") } }
    }

    /// This device's own request for access, and what it needs.
    private var request: (title: String, line: String)? {
        if let asked = session.server.asked { return ("Waiting for approval", "To approve “\(asked.device)”") }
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
}

/// One of the boat's, which a swipe answers too. The swipe only shows the buttons, since an answer is for everyone.
private struct AlarmRow: View {
    @Environment(Session.self) private var session
    let notification: BoatNotification
    let now: Date
    @State private var answering = Answering()

    var body: some View {
        let answers = session.answers(to: notification)
        NavigationLink(value: NotificationStep.alarm(notification.id)) {
            VStack(alignment: .leading, spacing: 4) {
                NotificationLabel(notification: notification, now: now)
                if let problem = answering.problem(answers) { Text(problem).font(.subheadline).foregroundStyle(.wrong) }
            }
        }
        .opacity(notification.isAcknowledged ? 0.6 : 1)
        .swipeActions(allowsFullSwipe: false) {
            ForEach(answers, id: \.self) { answer in
                Button(answer.name, systemImage: answer.systemImage) { Answering.send(answer, to: notification, on: session, $answering) }
                    .tint(answer == .acknowledge ? .accentColor : .gray)
            }
        }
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
