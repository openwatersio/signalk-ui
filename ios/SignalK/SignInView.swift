import SignalKCore
import SignalKServer
import SwiftUI

/// Signs in with a password, or makes the first admin on a boat where nobody has an account.
struct SignInView: View {
    let session: Session
    /// What to do once someone is signed in, when this follows another page.
    var onDone: (() -> Void)?
    var canClose = true
    /// Goes on without signing in, where this is the first thing someone sees of a boat they can look at.
    var onLook: (() -> Void)?
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var password = ""
    @State private var setupCode = ""
    @State private var nameProblem: String?
    @State private var isWorking = false
    /// Keeps the page what it was while they are signed in to the account it made.
    @State private var isCreating = false
    @State private var problem: String?
    @FocusState private var focus: Field?

    private enum Field { case name, password, setupCode }

    private var isFirst: Bool { isCreating || session.access?.needsFirstAdmin == true }
    private var asksForCode: Bool { isFirst && session.access?.needsSetupCode == true }
    private var typedName: String { name.trimmingCharacters(in: .whitespaces) }
    private var typedCode: String { setupCode.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var canSend: Bool {
        !typedName.isEmpty && !password.isEmpty && !(asksForCode && typedCode.isEmpty) && !isWorking && !isCreating
    }

    var body: some View {
        Form {
            fields
        }
        .navigationTitle(isFirst ? "Create an admin account" : "Sign in to \(session.server.name)")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let onDone {
                if canClose { ToolbarItem(placement: .topBarTrailing) { Button("Close", action: onDone) } }
            } else {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
            }
        }
        .onChange(of: name) { nameProblem = nil }
        .onChange(of: session.state) {
            // The boat didn't take them after all, so the page is for whatever it needs now.
            if session.state == .needsSignIn { isCreating = false }
            if session.state == .open, session.access.map({ $0.isSignedIn || $0.isOpen }) == true { if let onDone { onDone() } else { dismiss() } }
        }
    }

    @ViewBuilder private var fields: some View {
        Section {
            FieldRow("User name", problem: nameProblem) { focus = .name } field: {
                TextField("User name", text: $name)
                    .textContentType(.username)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .focused($focus, equals: .name)
                    .submitLabel(.next)
                    .onSubmit { focus = .password }
            }
            FieldRow("Password") { focus = .password } field: {
                SecureField("Password", text: $password)
                    .textContentType(.typedPassword)
                    .focused($focus, equals: .password)
                    .submitLabel(asksForCode ? .next : .go)
                    .onSubmit { if asksForCode { focus = .setupCode } else { send() } }
            }
        } footer: {
            if let problem {
                Label(problem, systemImage: "exclamationmark.circle").foregroundStyle(.wrong)
            } else if let host = URL(string: session.address)?.host() {
                Text(["Your password goes to \(host).", isFirst ? nil : session.access?.singleSignOnNote].compactMap(\.self).joined(separator: " "))
            }
        }
        if asksForCode {
            Section {
                FieldRow("Setup code") { focus = .setupCode } field: {
                    TextField("Setup code", text: $setupCode)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .focused($focus, equals: .setupCode)
                        .submitLabel(.go)
                        .onSubmit(send)
                }
            } footer: {
                Text("Enter the setup code the server printed to its console output (service or container log) when it started.")
            }
        }
        Section {
            Button(action: send) {
                HStack {
                    Text(isFirst ? "Enable security" : "Sign in")
                    Spacer()
                    if isWorking { ProgressView() }
                }
            }
            .disabled(!canSend)
        }
        if let onLook { Button("Continue without signing in", action: onLook) }
    }

    private func send() {
        guard canSend else { return }
        guard isFirst else { return work(or: "Couldn’t sign in.") { try await session.signIn(name: name, password: password) } }
        nameProblem = BoatUser.problem(withName: typedName)
        guard nameProblem == nil else { return focus = .name }
        // The keyboard adds a space after a word it suggests, and a code can be copied with more than itself.
        let (name, code) = (typedName, asksForCode ? typedCode : nil)
        isCreating = true
        work(or: "Couldn’t enable security") {
            do {
                try await session.createFirstAdmin(name: name, password: password, setupCode: code)
            } catch {
                isCreating = false
                throw error
            }
        }
    }

    private func work(or words: String, _ what: @escaping () async throws -> Void) {
        problem = nil
        isWorking = true
        Task {
            defer { isWorking = false }
            do { try await what() } catch { problem = (error as? ServerError)?.message ?? words }
        }
    }
}
