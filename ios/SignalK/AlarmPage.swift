import SignalKCore
import SignalKServer
import SwiftUI

/// Where a row in Notifications leads.
enum NotificationStep: Hashable {
    /// One of the boat's own, by its id.
    case alarm(String)
    case request(AccessRequest)
}

/// Sends an answer for everyone, and says why when it couldn't. A yes needs no word: the boat tells every device.
struct Acknowledging {
    var isBusy = false
    var problem: String?

    @MainActor static func answer(_ notification: BoatNotification, on session: Session, _ state: Binding<Acknowledging>) {
        guard !state.wrappedValue.isBusy else { return }
        state.wrappedValue = Acknowledging(isBusy: true)
        Task {
            do {
                try await session.acknowledge(notification)
                state.wrappedValue = Acknowledging()
            } catch { state.wrappedValue = Acknowledging(problem: "Couldn’t acknowledge it. \(whyNot(error))") }
        }
    }

    private static func whyNot(_ error: any Error) -> String {
        guard let error = error as? ServerError else { return "Can’t reach the server." }
        return switch error.status {
        case 401, 403: "You don’t have permission to answer notifications."
        case 400, 404: "It may have ended, or been answered somewhere else."
        default: error.message
        }
    }
}

/// One notification and its answer. Someone who isn't signed in has nothing to answer, and sees what it's about instead.
struct AlarmPage: View {
    @Environment(Session.self) private var session
    let id: String
    @State private var answer = Acknowledging()

    var body: some View {
        if let notification = session.notifications.first(where: { $0.id == id }) {
            if session.access?.canSignIn == true {
                DataPage(step: .value(notification.subject))
            } else {
                page(notification).task { await session.readData() }
            }
        } else {
            BoatContent(hasContent: session.hasSaidNotifications) {
                ContentUnavailableView("This has ended", systemImage: "bell")
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
            .navigationBarTitleDisplayMode(.inline)
        }
    }

    private func page(_ notification: BoatNotification) -> some View {
        CenteredPage {
            Image(systemName: notification.level.systemImage).font(.system(size: 64)).foregroundStyle(notification.level.color)
                .accessibilityHidden(true)
            VStack(spacing: 8) {
                PageTitle(session.title(of: notification))
                if let item = session.data.value?.items[notification.subject], !session.isDataOld, !item.reading.isTimedOut {
                    ReadingText(parts: item.valueParts(of: item.reading), isSubject: true)
                }
                TimelineView(.periodic(from: .now, by: 1)) { Text(notification.standing(now: $0.date)).foregroundStyle(.secondary) }
            }
            if session.data.value?.items[notification.subject] != nil {
                NavigationLink(value: DataStep.value(notification.subject)) {
                    HStack(spacing: 6) {
                        Text(session.subjectName(of: notification))
                        Image(systemName: "chevron.right").imageScale(.small)
                    }
                }
            }
        }
        .safeAreaInset(edge: .bottom) {
            // It keeps its room once it has been touched, or everything above would jump.
            let isOpen = session.canAcknowledge(notification)
            VStack(spacing: 12) {
                if let problem = answer.problem, isOpen { Text(problem).foregroundStyle(.wrong).multilineTextAlignment(.center) }
                let button = Button { Acknowledging.answer(notification, on: session, $answer) } label: { WideLabel("Acknowledge", isBusy: answer.isBusy) }
                    .mainButton()
                    .controlSize(.large)
                    .disabled(answer.isBusy)
                if isOpen { button } else { button.hidden() }
            }
            .frame(maxWidth: 400)
            .padding(24)
        }
    }
}

/// Someone or something asking for access, with the web's choices.
struct RequestPage: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    let request: AccessRequest
    @State private var permission: Permission
    @State private var expiration = Expiration.never
    @State private var isBusy = false
    @State private var problem: String?

    init(request: AccessRequest) {
        self.request = request
        _permission = State(initialValue: request.permission)
    }

    var body: some View {
        Form {
            Section {
                VStack(spacing: 8) {
                    Image(systemName: request.systemImage).font(.system(size: 48)).foregroundStyle(.tint).accessibilityHidden(true)
                    PageTitle(request.title)
                    Text(request.line).foregroundStyle(.secondary)
                }
                .multilineTextAlignment(.center)
                .frame(maxWidth: .infinity)
            }
            .listRowBackground(Color.clear)
            Section {
                Picker("Permission", selection: $permission) { ForEach(Permission.allCases, id: \.self) { Text($0.title) } }
                // Only a device's access can run out.
                if !request.isPerson {
                    Picker("Expiration", selection: $expiration) { ForEach(Expiration.allCases, id: \.self) { Text($0.title) } }
                }
            } footer: { Text(permission.line) }
            Section {
                VStack(spacing: 12) {
                    if let problem { Text(problem).foregroundStyle(.wrong).multilineTextAlignment(.center) }
                    Button { reply(approves: true) } label: { WideLabel("Approve") }.mainButton()
                    Button { reply(approves: false) } label: { WideLabel("Deny") }.buttonStyle(.bordered)
                }
                .controlSize(.large)
                .disabled(isBusy)
            } footer: {
                if !request.origin.isEmpty { Text(request.origin).frame(maxWidth: .infinity).multilineTextAlignment(.center).padding(.top, 8) }
            }
            .listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets())
        }
        .navigationBarTitleDisplayMode(.inline)
        // Answered here or anywhere else, or too old for the server.
        .onChange(of: isWaiting, initial: true) { if !isWaiting { dismiss() } }
    }

    private var isWaiting: Bool { session.requests.value?.contains { $0.id == request.id } == true }

    private func reply(approves: Bool) {
        problem = nil
        isBusy = true
        Task {
            do {
                try await session.answer(request, approves: approves, permission: permission, expiration: expiration)
            } catch { problem = "Couldn’t answer it. \((error as? ServerError)?.message ?? "Can’t reach the server.")" }
            isBusy = false
        }
    }
}

extension AccessRequest {
    var systemImage: String { isPerson ? "person.badge.plus" : "ipad.and.iphone" }

    /// What it asked for, and when.
    var line: String {
        [
            wanted.map { "Asked for \($0.title.lowercased())" },
            date.flatMap(SignalKCore.date)?.formatted(date: .omitted, time: .shortened)
        ].compactMap(\.self).joined(separator: " · ")
    }
}
