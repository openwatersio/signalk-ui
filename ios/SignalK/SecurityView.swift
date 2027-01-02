import SignalKCore
import SignalKServer
import SwiftUI

private func reason(_ error: Error) -> String { (error as? ServerError)?.message ?? "Can’t reach the server." }

/// Whether people have to sign in to the boat, and its settings for that. The form with security on is a file's, and the
/// other states take its place. The web's page is src/pages/SecurityPage.tsx.
struct SecurityView: View {
    /// What the server's answer depends on.
    private struct Moment: Equatable {
        let address: String?
        let isOpen: Bool?
    }

    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var read = Loading<BoatSecurity>.waiting
    /// The admin that security was enabled with from this page.
    @State private var newAdmin: String?

    private var isForm: Bool { if case .on = read.value { true } else { false } }
    private var isOff: Bool { if case .off = read.value { true } else { false } }

    var body: some View {
        Group {
            switch read {
            case .waiting: message { ProgressView() }
            case .failed(let why):
                message {
                    ContentUnavailableView {
                        MessageLabel("Couldn’t load the security settings", systemImage: "exclamationmark.triangle")
                    } description: { Text(why) } actions: { Button("Try again") { Task { await load() } } }
                }
            case .loaded(.off(let hasBackup)):
                EnableSecurityForm(hasBackup: hasBackup, reload: { await load(); return isOff }) { name in
                    newAdmin = name
                    read = .loaded(.turningOn)
                }
            case .loaded(.turningOn):
                message {
                    ContentUnavailableView {
                        MessageLabel("Security will be enabled when Signal K restarts", systemImage: "lock")
                    } description: { Text(BoatSecurity.howToFinish(as: newAdmin)) }
                }
            case .loaded(.turningOff): message { TurningOff() }
            case .loaded(.fixed):
                message {
                    ContentUnavailableView {
                        MessageLabel("These settings are fixed", systemImage: "lock")
                    } description: { Text("Signal K was started with its admin set from outside, so security can’t be changed here.") }
                }
            case .loaded(.on(let canDisable)):
                if let file = SettingsFile.all["security"] {
                    SecuritySettings(file: file, canDisable: canDisable, reload: { await load(); return isForm }) { read = .loaded(.turningOff) }
                }
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .task(id: Moment(address: session.link?.address, isOpen: session.access?.isOpen)) { await load() }
        // The boat's settings are an admin's. The form closes itself, and two pages would close if this did too.
        .onChange(of: session.access?.isAdmin == true, initial: true) { _, isAdmin in if !isAdmin, !isForm { dismiss() } }
    }

    private func message(_ content: () -> some View) -> some View {
        content().frame(maxWidth: .infinity, maxHeight: .infinity).navigationTitle("Security")
    }

    private func load() async {
        do { read = .loaded(try await session.security()) } catch {
            // What was there stays while the boat can't be asked, unless Signal K came back with security the other way.
            let isCurrent = read.value.map { $0.isOn == (session.access?.isOpen == false) } ?? false
            if !(error is CancellationError), !isCurrent { read = .failed(reason(error)) }
        }
    }
}

// MARK: - On

/// The form, with what disables security under it.
private struct SecuritySettings: View {
    @Environment(Session.self) private var session
    let file: SettingsFile
    let canDisable: Bool
    /// Asks the server again, and says whether the form is still what there is to show.
    let reload: () async -> Bool
    let onDisabled: () -> Void
    @State private var isAsking = false
    @State private var isDisabling = false
    @State private var password = ""
    @State private var problem: String?

    var body: some View {
        SettingsFormPage(
            file: file, under: canDisable ? AnyView(disable) : nil, isHeld: isDisabling,
            // Someone else may have disabled security, which takes the form away.
            onProblem: { Task { _ = await reload() } }
        )
        .modifier(DisableQuestion(isPresented: $isAsking, password: $password, problem: problem, perform: send))
    }

    private var disable: some View {
        Section {
            Button(role: .destructive) {
                problem = nil
                password = ""
                isAsking = true
            } label: {
                HStack {
                    Text("Disable security")
                    Spacer()
                    if isDisabling { ProgressView() }
                }
            }
        }
    }

    private func send() {
        guard !password.isEmpty, !isDisabling else { return }
        let password = password
        self.password = ""
        isDisabling = true
        Task {
            defer { isDisabling = false }
            do {
                try await session.disableSecurity(password: password)
                onDisabled()
            } catch {
                problem = BoatSecurity.problem(disabling: reason(error))
                // Someone else may have disabled it, and then there is nothing left to ask.
                guard await reload() else { return }
                // UIKit drops an alert that is presented while the last one is still being dismissed, and SwiftUI doesn't say when that ends.
                try? await Task.sleep(for: .milliseconds(600))
                isAsking = true
            }
        }
    }
}

/// Asks for the password before security is disabled. At night a sheet of ours asks, because the system's alert has white text.
private struct DisableQuestion: ViewModifier {
    @Binding var isPresented: Bool
    @Binding var password: String
    /// Why it wasn't disabled the last time.
    let problem: String?
    let perform: () -> Void
    @Environment(\.isNight) private var isNight
    private static let title = "Disable security?"

    func body(content: Content) -> some View {
        content
            .alert(Self.title, isPresented: Binding { isPresented && !isNight } set: { isPresented = $0 }) {
                SecureField("Password", text: $password).textContentType(.password)
                Button("Disable", role: .destructive, action: perform).disabled(password.isEmpty)
                Button("Cancel", role: .cancel) { password = "" }
            } message: { if let problem { Text(problem) } }
            // Swiping it away cancels too.
            .sheet(isPresented: Binding { isPresented && isNight } set: { isPresented = $0 }, onDismiss: { password = "" }) {
                NavigationStack {
                    Form {
                        Section {
                            EntryRow(title: "Password") {
                                SecureField("Password", text: $password, prompt: Text("")).textContentType(.password).accessibilityLabel("Password")
                            } under: { if let problem { Text(problem).font(.subheadline).foregroundStyle(.wrong) } }
                        }
                        Section {
                            Button("Disable", role: .destructive) {
                                isPresented = false
                                perform()
                            }
                            .disabled(password.isEmpty)
                        }
                    }
                    .navigationTitle(Self.title)
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { isPresented = false } } }
                }
                .presentationDetents([.medium])
                .themed()
            }
    }
}

// MARK: - Off

/// Someone who had security on turns it back on as one of its admins. Anyone else becomes the first.
private struct EnableSecurityForm: View {
    @Environment(Session.self) private var session
    let hasBackup: Bool
    /// Asks the server again, and says whether the form is still what there is to show.
    let reload: () async -> Bool
    /// Called with the admin's name.
    let onEnabled: (String) -> Void
    @State private var isStartingOver = false
    @State private var name = ""
    @State private var password = ""
    @State private var anyoneCanRead = true
    @State private var nameProblem: String?
    @State private var passwordProblem: String?
    @State private var problem: String?
    @State private var isBusy = false
    @FocusState private var focus: Field?

    private enum Field { case name, password }

    private var trimmedName: String { name.trimmingCharacters(in: .whitespaces) }
    private var isEarlier: Bool { hasBackup && !isStartingOver }

    var body: some View {
        Form {
            if !isEarlier {
                Section {
                    VStack(alignment: .leading, spacing: 4) {
                        Text("Security is disabled").font(.headline)
                        Text("Anyone on the boat’s network can change settings, install plugins and control equipment. Enable it to have people sign in. You’ll be the first admin.")
                            .font(.subheadline).foregroundStyle(.secondary)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            Section {
                EntryRow(title: "Username") {
                    TextField("Username", text: $name, prompt: Text(""))
                        .accessibilityLabel("Username")
                        .textContentType(.username)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .focused($focus, equals: .name)
                        .submitLabel(.next)
                        .onSubmit { focus = .password }
                } under: { wrong(nameProblem) }
                EntryRow(title: "Password") {
                    SecureField("Password", text: $password, prompt: Text(""))
                        .accessibilityLabel("Password")
                        .textContentType(isEarlier ? .password : .newPassword)
                        .focused($focus, equals: .password)
                        .submitLabel(.go)
                        .onSubmit(enable)
                } under: { wrong(passwordProblem) }
            }
            if !isEarlier {
                Section {
                    Toggle(isOn: $anyoneCanRead) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Allow anyone to view data")
                            Text("Without signing in. They can’t change anything.").font(.subheadline).foregroundStyle(.secondary)
                        }
                    }
                }
            }
            Section {
                Button(action: enable) {
                    HStack {
                        Text("Enable security")
                        Spacer()
                        if isBusy { ProgressView() }
                    }
                }
                .disabled(isEarlier && (trimmedName.isEmpty || password.isEmpty))
                if let problem { Problem(problem) }
            }
            if hasBackup {
                Section { Button(isEarlier ? "Start over with a new admin" : "Use an earlier admin") { startOver(isEarlier) } }
            }
        }
        .disabled(isBusy)
        .navigationTitle(isEarlier ? "Security is disabled" : "Security")
        .onChange(of: name) { nameProblem = nil }
        .onChange(of: password) { passwordProblem = nil }
        // An earlier admin's password is no start for a new one's.
        .onChange(of: isEarlier) { password = "" }
    }

    @ViewBuilder private func wrong(_ words: String?) -> some View {
        if let words { Text(words).font(.subheadline).foregroundStyle(.wrong) }
    }

    private func startOver(_ isStartingOver: Bool) {
        self.isStartingOver = isStartingOver
        (name, password, anyoneCanRead) = ("", "", true)
        (nameProblem, passwordProblem, problem) = (nil, nil, nil)
    }

    private func enable() {
        guard !isBusy else { return }
        let name = trimmedName
        if isEarlier {
            guard !name.isEmpty, !password.isEmpty else { return }
        } else {
            nameProblem = BoatUser.problem(withName: name)
            passwordProblem = BoatUser.problem(withPassword: password)
            let wrong = [nameProblem, passwordProblem].compactMap(\.self)
            if !wrong.isEmpty { return AccessibilityNotification.Announcement(wrong.joined(separator: ". ")).post() }
        }
        let admin: SecurityAdmin = isEarlier ? .earlier(name: name, password: password) : .new(name: name, password: password, anyoneCanRead: anyoneCanRead)
        problem = nil
        isBusy = true
        Task {
            defer { isBusy = false }
            do {
                try await session.enableSecurity(with: admin)
                onEnabled(admin.name)
            } catch {
                // The reply can get lost after security was enabled, and trying again is then refused.
                guard await reload() else { return }
                let why = isEarlier ? reason(error) : "Couldn’t enable security. \(reason(error))"
                problem = why
                AccessibilityNotification.Announcement(why).post()
            }
        }
    }
}
