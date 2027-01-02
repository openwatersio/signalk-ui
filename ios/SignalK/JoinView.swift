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

/// The ways into a boat: request access, sign in, or only look. Also where someone waits for an admin.
struct JoinView: View {
    let session: Session
    /// Right after the boat was added, when only looking is one of the choices.
    var isNew = false
    var asksAtOnce = false
    /// Whether there is anything behind this to go back to.
    var canClose = true
    let onDone: () -> Void
    @State private var isDone = false
    @State private var hasAnswered = false
    @State private var hasAsked = false
    @State private var problem: String?
    /// Nobody had an account when this came up. Making one can fail and leave one all the same, and the page for it then goes
    /// on as the one to sign in, with what went wrong.
    @State private var isForFirstAdmin = false

    /// Both this page and the one for a password notice a sign-in, and only the first may close anything.
    private func leave() {
        guard !isDone else { return }
        isDone = true
        onDone()
    }

    private var isFirst: Bool { isForFirstAdmin || session.access?.needsFirstAdmin == true }
    /// There is someone to sign in as by now, and maybe to ask, so the other ways in are behind this one.
    private var hasOtherWays: Bool { isForFirstAdmin && !needsNothing && session.access?.needsFirstAdmin == false }
    private var canLook: Bool { session.access?.canRead == true }
    private var needsNothing: Bool { session.access.map { $0.isOpen || $0.isSignedIn } ?? false }

    /// Whoever came to see how a request stands only looks at it, and leaves it as it is.
    private var isStatus: Bool { !isNew && !asksAtOnce }

    /// Going back from here stops the wait, so another way in can be chosen.
    private var isWaiting: Binding<Bool> {
        Binding { !isFirst && session.server.asked != nil && !isStatus && (hasAnswered || !isNew) } set: { if !$0, !isDone { session.stopAsking() } }
    }

    var body: some View {
        Group {
            if isNew, !hasAnswered {
                ProgressView("Connecting…").frame(maxWidth: .infinity, maxHeight: .infinity)
                    .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
            } else if isStatus, session.server.asked != nil {
                waiting
            } else if isFirst {
                firstAdmin
            } else {
                choices
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            // A new boat follows other pages, so the way back has the other corner.
            if canClose { ToolbarItem(placement: isNew || hasOtherWays ? .topBarTrailing : .cancellationAction) { Button("Close", action: leave) } }
        }
        .navigationDestination(isPresented: isWaiting) { waiting }
        .task {
            if isNew { await answer() }
            // This runs again when someone comes back from another page.
            if asksAtOnce, !isFirst, !hasAsked {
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
            // It keeps trying, and a slow boat can take more than one.
            case .connecting, .lost:
                do { try await Task.sleep(for: .milliseconds(100)) } catch { return }
            default: return leave()
            }
        }
        leave()
    }

    private var choices: some View {
        CenteredPage {
            PageTitle("Connect to \(session.server.name)")
            if let problem = problem ?? session.refusal?.text { Text(problem).foregroundStyle(.wrong) }
            VStack(spacing: 12) {
                if session.access?.canAsk == true {
                    Button(action: ask) { WideLabel("Request access", isBusy: session.isAsking) }.disabled(session.isAsking)
                }
                NavigationLink { SignInView(session: session, onDone: leave, canClose: canClose) } label: { WideLabel("Sign in with a password") }
            }
            .mainButton()
            if isNew, canLook { Button("Continue without signing in", action: look) }
        }
    }

    private var firstAdmin: some View {
        let onLook: (() -> Void)? = if isNew, canLook { look } else { nil }
        return SignInView(session: session, onDone: leave, canClose: false, onLook: onLook)
            .onAppear { isForFirstAdmin = true }
            .navigationBarBackButtonHidden(hasOtherWays)
            .toolbar {
                if hasOtherWays { ToolbarItem(placement: .topBarLeading) { Button("Back", systemImage: "chevron.backward") { isForFirstAdmin = false } } }
            }
    }

    private var waiting: some View {
        CenteredPage {
            PageTitle("Waiting for approval")
            VStack(spacing: 8) {
                Text("Open Signal K on \(session.server.name) and approve").foregroundStyle(.secondary)
                Text(session.server.asked?.device ?? "").font(.title2.bold())
            }
            if canLook { Button(action: leave) { WideLabel("Continue while you wait") }.mainButton() }
            if isStatus { Button("Cancel request", action: session.stopAsking) }
        }
        .toolbar { if canClose, !isStatus, !canLook { ToolbarItem(placement: .topBarTrailing) { Button("Close", action: leave) } } }
    }

    private func look() {
        session.forgetRefusal()
        leave()
    }

    /// Apps are only told that this is an iPhone, so a code tells an admin which one is asking.
    private func ask() {
        problem = nil
        Task {
            do {
                try await session.ask(as: "\(UIDevice.current.name) \(UUID().uuidString.prefix(4))")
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
