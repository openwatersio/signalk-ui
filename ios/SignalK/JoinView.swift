import SignalKCore
import SignalKServer
import SwiftUI

/// What the sheet for getting into a boat starts with.
enum Joining: String, Identifiable {
    /// Asks an admin right away.
    case request
    /// How a request stands, or every way in when there is none.
    case status
    case password

    var id: Self { self }
}

/// Asks how to go on with a boat: request access, sign in, or only look. Also where someone waits for an admin.
struct JoinView: View {
    let session: Session
    /// Right after the boat was added, when only looking is one of the choices.
    var isNew = false
    var asksAtOnce = false
    let onDone: () -> Void
    @State private var isDone = false
    @State private var hasAnswered = false
    @State private var hasAsked = false
    @State private var isAsking = false
    @State private var problem: String?

    /// Both this page and the one for a password notice a sign-in, and only the first may close anything.
    private func leave() {
        guard !isDone else { return }
        isDone = true
        onDone()
    }

    private var canLook: Bool { isNew && session.access?.canRead == true }
    private var needsNothing: Bool { session.access.map { $0.isOpen || $0.isSignedIn } ?? false }

    var body: some View {
        Group {
            if isNew, !hasAnswered {
                ProgressView("Connecting…")
            } else if let asked = session.server.asked {
                waiting(asked)
            } else {
                choices
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
        .navigationTitle(session.server.name)
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden()
        .toolbar {
            if !canLook { ToolbarItem(placement: .cancellationAction) { Button(isNew ? "Not now" : "Close", action: leave) } }
        }
        .task {
            if isNew { await answer() }
            // This runs again when someone comes back from the page for a password.
            if asksAtOnce, !hasAsked {
                hasAsked = true
                if session.server.asked == nil { ask() }
            }
        }
        .onChange(of: session.state) { if session.state == .open, needsNothing { leave() } }
    }

    /// Waits for the boat to say who may do what. One with security off, or that can't be used yet, has nothing to ask here.
    private func answer() async {
        for _ in 0..<300 {
            switch session.state {
            case .open, .needsSignIn:
                if needsNothing { return leave() }
                hasAnswered = true
                return
            case .connecting:
                do { try await Task.sleep(for: .milliseconds(100)) } catch { return }
            default: return leave()
            }
        }
        leave()
    }

    private var choices: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 28) {
                VStack(alignment: .leading, spacing: 8) {
                    Text("How do you want to continue?").font(.title2.bold()).accessibilityAddTraits(.isHeader)
                    if let refusal = session.refusal { Text(refusal.text).foregroundStyle(.wrong) }
                    if let problem { Label(problem, systemImage: "exclamationmark.circle").foregroundStyle(.wrong) }
                }
                if session.access?.canAsk == true {
                    choice("An admin approves this \(UIDevice.current.model) in Signal K. You don’t need a password.") {
                        Button(action: ask) { wide("Request access", isBusy: isAsking) }.buttonStyle(.borderedProminent).disabled(isAsking)
                    }
                }
                choice(session.access.flatMap(\.singleSignOnNote)) {
                    let link = NavigationLink { SignInView(session: session, onDone: leave) } label: { wide("Sign in with a password") }
                    if session.access?.canAsk == true { link.buttonStyle(.bordered) } else { link.buttonStyle(.borderedProminent) }
                }
                if canLook {
                    choice("You can see what the boat shows everyone, and can’t change anything. Account has the other choices later.") {
                        Button(action: look) { wide("Continue without signing in") }.buttonStyle(.bordered)
                    }
                }
            }
            .controlSize(.large)
            .frame(maxWidth: 480)
            .padding(24)
            .frame(maxWidth: .infinity)
        }
    }

    private func choice(_ note: String?, @ViewBuilder button: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            button()
            if let note { Text(note).font(.subheadline).foregroundStyle(.secondary) }
        }
    }

    private func wide(_ title: String, isBusy: Bool = false) -> some View {
        HStack {
            Text(title)
            if isBusy { ProgressView() }
        }
        .frame(maxWidth: .infinity)
    }

    private func waiting(_ asked: AskedAccess) -> some View {
        ContentUnavailableView {
            ProgressView().controlSize(.large)
            Text("Waiting for an admin").font(.title2.bold())
        } description: {
            Text("An admin can approve “\(asked.device)” under Notifications in Signal K. If you stop waiting, they may still see it there.")
        } actions: {
            if canLook { Button("Continue while you wait", action: leave).buttonStyle(.borderedProminent) }
            Button("Stop waiting", role: .destructive) { session.stopAsking() }
        }
    }

    private func look() {
        session.forgetRefusal()
        leave()
    }

    /// Apps are only told that this is an iPhone, so a code tells an admin which one is asking.
    private func ask() {
        guard !isAsking else { return }
        problem = nil
        isAsking = true
        Task {
            defer { isAsking = false }
            do {
                try await session.ask(as: "Signal K on \(UIDevice.current.name) (\(UUID().uuidString.prefix(4)))")
            } catch { problem = (error as? ServerError)?.message ?? "Couldn’t send the request." }
        }
    }
}

extension Session.Refusal {
    var text: String {
        switch self {
        case .denied: "An admin denied the request."
        case .lost: "Signal K no longer has the request."
        }
    }
}

extension Access {
    var singleSignOnNote: String? { singleSignOn.map { "This app can’t use \($0) yet." } }
}
