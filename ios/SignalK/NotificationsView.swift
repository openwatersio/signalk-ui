import SignalKCore
import SignalKServer
import SwiftUI

/// What on the boat needs someone, most urgent first.
struct NotificationsView: View {
    @Environment(Session.self) private var session
    @Environment(Servers.self) private var servers
    @Environment(\.joining) @Binding private var joining
    @State private var path = NavigationPath()
    @State private var isClearing = false
    /// Why Clear all left some.
    @State private var uncleared: String?

    var body: some View {
        NavigationStack(path: $path) {
            BoatContent(hasContent: hasContent) {
                if session.notifications.isEmpty, request == nil, !hasAccess, !hasHousekeeping {
                    if let why = session.housekeepingError {
                        ContentUnavailableView {
                            MessageLabel("Couldn’t check the plugins", systemImage: "exclamationmark.triangle")
                        } description: { Text(why) } actions: {
                            Button("Try again") { Task { await session.reloadHousekeeping() } }.mainButton()
                        }
                    } else if let checking = session.housekeeping.checking {
                        ContentUnavailableView {
                            MessageLabel("Checking \(checking)", systemImage: "puzzlepiece.extension")
                        } description: { Text("An error shows up here if it lasts a minute.") }
                    } else {
                        ContentUnavailableView {
                            MessageLabel("Nothing needs your attention", systemImage: "bell")
                        } description: { Text("Notifications show up here when something does.") }
                    }
                } else {
                    TimelineView(.periodic(from: .now, by: 1)) { timeline in
                        List {
                            // Each row says what it is, so the kinds have no headings.
                            if !session.notifications.isEmpty || hasAccess || hasHousekeeping {
                                Section {
                                    ForEach(session.notifications, id: \.swipe) { AlarmRow(notification: $0, now: timeline.date) }
                                    requests
                                    HousekeepingRows()
                                } footer: {
                                    if let uncleared { Text(uncleared).foregroundStyle(.wrong) }
                                }
                            }
                            // This device's own, so it comes after what the boat says.
                            if let request { Section { requestRow(request) } }
                        }
                    }
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
            .navigationTitle("Notifications")
            .toolbar {
                // Only while something can be cleared.
                if !session.clearable.isEmpty {
                    ToolbarItem(placement: .primaryAction) {
                        Menu("More", systemImage: "ellipsis") {
                            Button("Clear all", systemImage: "xmark", action: clearAll).disabled(isClearing)
                        }
                    }
                }
            }
            .onDisappear { uncleared = nil }
            .navigationDestination(for: DataStep.self, destination: DataPage.init)
            .navigationDestination(for: WebApp.self) { WebAppView(app: $0) }
            // A notice about plugins leads to the app's own pages for them.
            .pluginPages()
            .navigationDestination(for: NotificationStep.self) { step in
                switch step {
                case .alarm(let id): AlarmPage(id: id)
                case .request(let request): RequestPage(request: request)
                case .notice(let notice): NoticePage(notice: notice)
                }
            }
        }
        // An open page would go on talking to whoever is at the address now.
        .onChange(of: session.state) {
            switch session.state {
            case .needsSignIn, .otherBoat, .certificate: path = NavigationPath()
            default: break
            }
        }
        // A notice leads to pages that are an admin's, and those would wait for what is no longer read.
        .onChange(of: session.access?.isAdmin == false) { _, isNoAdmin in if isNoAdmin { path = NavigationPath() } }
        // The one someone touched, wherever they were.
        .onChange(of: servers.touched, initial: true) {
            guard let touched = servers.touched, touched.boat == session.id else { return }
            path = NavigationPath([NotificationStep.alarm(touched.id)])
            servers.touched = nil
        }
    }

    /// Clears every one that was acknowledged and can be cleared. The others still go when some are refused.
    private func clearAll() {
        isClearing = true
        uncleared = nil
        Task {
            let errors = await session.clear(session.clearable)
            isClearing = false
            guard !errors.isEmpty else { return }
            let reasons = Set(errors.map(Answering.whyNot))
            let what = errors.count == 1 ? "Couldn’t clear it" : "Couldn’t clear \(errors.count) notifications"
            uncleared = reasons.count == 1 ? "\(what). \(reasons.first!)" : what
        }
    }

    /// It only says that nothing needs anyone once it can tell.
    private var hasContent: Bool {
        if !session.notifications.isEmpty || request != nil || hasAccess || hasHousekeeping { return true }
        if case .waiting = session.requests, session.answersRequests { return false }
        if session.access?.isAdmin == true, session.housekeeping.isPending, session.housekeepingError == nil { return false }
        return session.state == .open
    }

    private var waiting: [AccessRequest] { session.requests.value ?? [] }
    private var failure: String? { if case .failed(let why) = session.requests { why } else { nil } }

    private var hasAccess: Bool { !waiting.isEmpty || failure != nil }
    private var hasHousekeeping: Bool { session.housekeeping.waitingForRestart != nil || !session.housekeeping.notices.isEmpty }
    @ViewBuilder private var requests: some View {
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

private extension BoatNotification {
    /// A swipe is for the one it began on. Another at the same path, or the same one at another level or acknowledged again,
    /// starts closed.
    var swipe: [String?] { [id, serverID, "\(level)", acknowledgedAt, canClear ? "clear" : nil] }
}

/// One of the boat's, which a swipe answers too. The swipe only shows the buttons, since an answer is for everyone. One that
/// was acknowledged and can be cleared is the exception: a long swipe clears it, since it can't be a touch meant for something else.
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
        .swipeActions(allowsFullSwipe: answers == [.clear]) {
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
