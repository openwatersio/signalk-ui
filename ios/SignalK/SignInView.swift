import SignalKServer
import SwiftUI

/// Signs in with a password.
struct SignInView: View {
    let session: Session
    /// What to do once someone is signed in, when this follows another page.
    var onDone: (() -> Void)?
    var canClose = true
    /// Who is signing in again after their sign-in ended while they had changes to save.
    var again: String?
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var password = ""
    @State private var isWorking = false
    @State private var problem: String?
    @FocusState private var focus: Field?

    private enum Field { case name, password }

    var body: some View {
        Form {
            fields
        }
        .navigationTitle(again == nil ? "Sign in to \(session.server.name)" : "Sign in to save your changes")
        .onAppear { if let again, name.isEmpty { name = again } }
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            // One that asks again closes only by leaving what wasn't saved.
            if let onDone {
                if canClose, again == nil { ToolbarItem(placement: .topBarTrailing) { Button("Close", action: onDone) } }
            } else if again == nil {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
            }
        }
        .onChange(of: session.state) {
            // One that asks again closes when the boat says the sign-in is back.
            guard again == nil, session.state == .open, session.access?.isSignedIn == true else { return }
            if let onDone { onDone() } else { dismiss() }
        }
    }

    @ViewBuilder private var fields: some View {
        Section {
            FieldRow("User name") { focus = .name } field: {
                TextField("User name", text: $name)
                    .textContentType(.username)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .focused($focus, equals: .name)
                    .submitLabel(.next)
                    .onSubmit { focus = .password }
                    // The changes under this are theirs, so only they sign in again.
                    .disabled(again != nil)
            }
            FieldRow("Password") { focus = .password } field: {
                SecureField("Password", text: $password)
                    .textContentType(.password)
                    .focused($focus, equals: .password)
                    .submitLabel(.go)
                    .onSubmit(signIn)
            }
        } footer: {
            if let problem {
                Label(problem, systemImage: "exclamationmark.circle").foregroundStyle(.wrong)
            } else if let host = URL(string: session.address)?.host() {
                Text(["Your password goes to \(host).", session.access?.singleSignOnNote].compactMap(\.self).joined(separator: " "))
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
        if again != nil {
            Section { Button("Leave without saving", role: .destructive) { session.leaveEndedSignIn() } }
        }
    }

    private func signIn() {
        guard !name.isEmpty, !password.isEmpty else { return }
        work { try await session.signIn(name: name, password: password) }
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
