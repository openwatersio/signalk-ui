import SignalKServer
import SwiftUI

/// Signs in with a password, or asks an admin to let this device in.
struct SignInView: View {
    let session: Session
    var isLast = false
    var close: (() -> Void)?
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var password = ""
    @State private var isWorking = false
    @State private var problem: String?
    @FocusState private var focus: Field?

    private enum Field { case name, password }

    var body: some View {
        Form {
            if let asked = session.server.asked { waiting(asked) } else { choices }
        }
        .navigationTitle("Sign in to \(session.server.name)")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button(session.access?.canRead == true ? "Not now" : "Close", action: leave)
            }
        }
        .navigationBarBackButtonHidden(isLast)
        .onChange(of: session.state) { if session.state == .open, session.access?.isSignedIn == true { leave() } }
    }

    private func leave() { if let close { close() } else { dismiss() } }

    @ViewBuilder private func waiting(_ asked: AskedAccess) -> some View {
        Section {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text("Waiting for an admin")
                    Text("Approve “\(asked.device)” in Signal K’s notifications.").font(.subheadline).foregroundStyle(.secondary)
                }
                Spacer()
                ProgressView()
            }
            Button("Stop waiting", role: .destructive) { session.stopAsking() }
        }
    }

    @ViewBuilder private var choices: some View {
        Section {
            TextField("User name", text: $name)
                .textContentType(.username)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .focused($focus, equals: .name)
                .submitLabel(.next)
                .onSubmit { focus = .password }
            SecureField("Password", text: $password)
                .textContentType(.password)
                .focused($focus, equals: .password)
                .submitLabel(.go)
                .onSubmit(signIn)
        } footer: {
            if let problem {
                Label(problem, systemImage: "exclamationmark.circle").foregroundStyle(.wrong)
            } else if let host = URL(string: session.address)?.host() {
                Text("Your password goes to \(host).")
            }
        }
        Section {
            Button(action: signIn) {
                HStack {
                    Text("Sign in")
                    Spacer()
                    if isWorking { ProgressView() }
                }
            }
            .disabled(name.isEmpty || password.isEmpty || isWorking)
        }
        if session.access?.canAsk == true {
            Section {
                Button("Ask for access", action: ask).disabled(isWorking)
            } footer: {
                VStack(alignment: .leading, spacing: 8) {
                    switch session.refusal {
                    case .denied: Text("The request was denied.").foregroundStyle(.wrong)
                    case .lost: Text("Signal K restarted and lost the request. Ask again.").foregroundStyle(.wrong)
                    case nil: EmptyView()
                    }
                    if let provider = session.access?.singleSignOn {
                        Text("This app can’t use \(provider) yet. Ask for access instead.")
                    }
                    Text("An admin approves this device on the boat, so you don’t need a password.")
                }
            }
        }
    }

    private func signIn() {
        guard !name.isEmpty, !password.isEmpty else { return }
        work { try await session.signIn(name: name, password: password) }
    }

    /// Apps are only told that this is an iPhone, so a code tells an admin which one is asking.
    private func ask() {
        work { try await session.ask(as: "Signal K on \(UIDevice.current.name) (\(UUID().uuidString.prefix(4)))") }
    }

    private func work(_ what: @escaping () async throws -> Void) {
        guard !isWorking else { return }
        problem = nil
        isWorking = true
        Task {
            defer { isWorking = false }
            do { try await what() } catch { problem = (error as? ServerError)?.message ?? "Couldn’t sign in." }
        }
    }
}
