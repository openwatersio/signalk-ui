import SignalKCore
import SignalKServer
import SwiftUI

/// The server's words for what went wrong, or that it couldn't be asked.
private func reason(_ error: Error) -> String { (error as? ServerError)?.message ?? "Can’t reach the server." }

/// Users and devices only exist with security enabled. Without it, or until the server has said who is let in, the page says so.
private struct WhenSecure<Value: Sendable, Content: View>: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    let read: Loading<Value>
    /// Finishes "Couldn’t load…", such as "the users".
    let what: String
    let isTurningOff: (Value) -> Bool
    let load: () async -> Void
    @ViewBuilder let content: (Value) -> Content

    var body: some View {
        Group {
            if session.access?.isOpen == true {
                ContentUnavailableView {
                    MessageLabel("Security is disabled", systemImage: "lock.open")
                } description: {
                    Text("Anyone on the boat’s network can change anything. Enable security to have people sign in.")
                } actions: {
                    NavigationLink("Enable security", value: SettingsStep.web(.page("/settings/security", named: "Settings", hasWebUI: session.hasWebUI != false)))
                }
            } else {
                switch read {
                case .waiting: ProgressView()
                case .failed(let why):
                    ContentUnavailableView {
                        MessageLabel("Couldn’t load \(what)", systemImage: "exclamationmark.triangle")
                    } description: { Text(why) } actions: { Button("Try again") { Task { await load() } } }
                case .loaded(let value) where isTurningOff(value):
                    ContentUnavailableView { MessageLabel("Security will be disabled when Signal K restarts", systemImage: "lock.open") }
                case .loaded(let value): content(value)
                }
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        .task(id: session.link?.address) { await load() }
        // The boat's settings are an admin's.
        .onChange(of: session.access?.isAdmin == true, initial: true) { _, isAdmin in if !isAdmin { dismiss() } }
    }
}

/// A row that opens what it names.
struct OpeningRow: View {
    let title: String
    let line: String
    let open: () -> Void

    var body: some View {
        Button(action: open) {
            HStack {
                VStack(alignment: .leading, spacing: 2) {
                    Text(title).foregroundStyle(Color.primary)
                    Text(line).font(.subheadline).foregroundStyle(Color.secondary)
                }
                Spacer()
                Image(systemName: "chevron.forward").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary).accessibilityHidden(true)
            }
            .contentShape(.rect)
        }
        .buttonStyle(.plain)
    }
}

private struct PermissionPicker: View {
    @Binding var permission: Permission
    var body: some View {
        Picker("Permission", selection: $permission) { ForEach(Permission.allCases, id: \.self) { Text($0.title) } }
    }
}

// MARK: - Users

/// Who can sign in, and what they can do.
struct UsersView: View {
    @Environment(Session.self) private var session
    @State private var people = Loading<People>.waiting
    @State private var editing: BoatUser?
    @State private var isAdding = false

    var body: some View {
        WhenSecure(read: people, what: "the users", isTurningOff: \.isTurningOff, load: load) { people in
            List(people.users) { user in
                OpeningRow(title: user.title(me: session.access?.name), line: Permission.title(of: user.type)) { editing = user }
            }
            .refreshable { await load() }
            .toolbar { ToolbarItem(placement: .primaryAction) { Button("Add user", systemImage: "plus") { isAdding = true } } }
            .sheet(isPresented: $isAdding, onDismiss: reload) { NewUserForm().themed() }
            .sheet(item: $editing, onDismiss: reload) { UserForm(user: $0, users: people.users).themed() }
        }
        .navigationTitle("Users")
    }

    private func reload() { Task { await load() } }

    private func load() async {
        do { people = .loaded(try await session.people()) } catch {
            // Those already here stay while the boat can't be asked.
            if !(error is CancellationError), people.value == nil { people = .failed(reason(error)) }
        }
    }
}

private struct NewUserForm: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var password = ""
    @State private var permission = Permission.readonly
    @State private var nameProblem: String?
    @State private var passwordProblem: String?
    @State private var problem: String?
    @State private var isBusy = false

    var body: some View {
        FormSheet(title: "Add user", save: "Add user", hasChanges: !name.isEmpty || !password.isEmpty || permission != .readonly, isBusy: isBusy, onSave: add) {
            Section {
                FormField("Username", problem: nameProblem) {
                    TextField("Username", text: $name).textContentType(.username).textInputAutocapitalization(.never).autocorrectionDisabled()
                }
                FormField("Password", problem: passwordProblem) { SecureField("Password", text: $password).textContentType(.newPassword) }
            }
            Section { PermissionPicker(permission: $permission) } footer: { Text(permission.line) }
            if let problem { Section { Problem(problem) } }
        }
        .onChange(of: name) { nameProblem = nil }
        .onChange(of: password) { passwordProblem = nil }
    }

    private func add() {
        // The server takes the spaces off both ends, so the name it would keep is the one to check.
        let name = self.name.trimmingCharacters(in: .whitespaces)
        nameProblem = BoatUser.problem(withName: name)
        passwordProblem = BoatUser.problem(withPassword: password)
        guard nameProblem == nil, passwordProblem == nil else { return }
        problem = nil
        isBusy = true
        Task {
            do {
                try await session.add(user: name, password: password, permission: permission)
                dismiss()
            } catch is CancellationError { dismiss() } catch { say("Couldn’t add them. \(reason(error))") }
            isBusy = false
        }
    }

    private func say(_ why: String) {
        problem = why
        AccessibilityNotification.Announcement(why).post()
    }
}

private struct UserForm: View {
    let user: BoatUser
    let users: [BoatUser]
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var permission: Permission
    @State private var password = ""
    @State private var isRemoving = false
    @State private var problem: String?
    @State private var isBusy = false
    private let saved: Permission

    init(user: BoatUser, users: [BoatUser]) {
        self.user = user
        self.users = users
        saved = Permission(rawValue: user.type) ?? .readonly
        _permission = State(initialValue: saved)
    }

    var body: some View {
        let keep = user.whyKeep(among: users, me: session.access?.name)
        FormSheet(title: user.id, hasChanges: permission != saved || !password.isEmpty, isBusy: isBusy, onSave: save) {
            Section { PermissionPicker(permission: $permission).disabled(keep != nil) } footer: { Text(keep ?? permission.line) }
            Section { FormField("New password") { SecureField("New password", text: $password).textContentType(.newPassword) } }
            Section {
                Button("Remove user", role: .destructive) { isRemoving = true }.disabled(keep != nil)
                if let problem { Problem(problem) }
            }
        }
        .confirm("Remove \(user.id)?", isPresented: $isRemoving, message: "They won’t be able to sign in again.", action: "Remove") {
            change("remove them") { try await session.remove(user: user.id) }
        }
    }

    private func save() { change("save") { try await session.save(user: user.id, permission: permission == saved ? nil : permission, password: password) } }

    /// - Parameter what: Finishes "Couldn’t…".
    private func change(_ what: String, _ change: @escaping () async throws -> Void) {
        problem = nil
        isBusy = true
        Task {
            do {
                try await change()
                dismiss()
            } catch is CancellationError { dismiss() } catch {
                let why = "Couldn’t \(what). \(reason(error))"
                problem = why
                AccessibilityNotification.Announcement(why).post()
            }
            isBusy = false
        }
    }
}

// MARK: - Devices

/// The displays, apps and other servers that have access, with whether security is being disabled.
private struct LetIn: Sendable {
    let devices: [AccessDevice]
    let isTurningOff: Bool
}

/// Displays and apps with access, each approved through an access request.
struct AccessDevicesView: View {
    @Environment(Session.self) private var session
    @State private var letIn = Loading<LetIn>.waiting
    @State private var editing: AccessDevice?

    var body: some View {
        WhenSecure(read: letIn, what: "the devices", isTurningOff: \.isTurningOff, load: load) { letIn in
            Group {
                if letIn.devices.isEmpty {
                    ContentUnavailableView(
                        "No devices yet", systemImage: "ipad.and.iphone",
                        description: Text("A display or app that requests access shows up in Notifications. Once it’s approved, it’s listed here."))
                } else {
                    List(letIn.devices) { device in OpeningRow(title: device.name, line: device.line()) { editing = device } }
                        .refreshable { await load() }
                }
            }
            .sheet(item: $editing, onDismiss: { Task { await load() } }) { AccessDeviceForm(device: $0).themed() }
        }
        .navigationTitle("Devices")
    }

    private func load() async {
        do {
            async let people = session.people()
            async let devices = session.accessDevices()
            letIn = .loaded(LetIn(devices: try await devices, isTurningOff: try await people.isTurningOff))
        } catch {
            if !(error is CancellationError), letIn.value == nil { letIn = .failed(reason(error)) }
        }
    }
}

private struct AccessDeviceForm: View {
    let device: AccessDevice
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var name: String
    @State private var permission: Permission
    @State private var isRemoving = false
    @State private var problem: String?
    @State private var isBusy = false
    private let saved: (name: String, permission: Permission)

    init(device: AccessDevice) {
        self.device = device
        saved = (device.description ?? "", Permission(rawValue: device.permissions) ?? .readonly)
        _name = State(initialValue: saved.name)
        _permission = State(initialValue: saved.permission)
    }

    var body: some View {
        FormSheet(title: device.name, hasChanges: name != saved.name || permission != saved.permission, isBusy: isBusy, onSave: save) {
            Section { FormField("Name") { TextField("Name", text: $name) } } footer: { Text("\(device.accessUntil()) · \(device.id)") }
            Section { PermissionPicker(permission: $permission) } footer: { Text(permission.line) }
            Section {
                Button("Remove device", role: .destructive) { isRemoving = true }
                if let problem { Problem(problem) }
            }
        }
        .confirm(
            "Remove \(device.name)?", isPresented: $isRemoving, message: "It loses access right away. To connect again, it has to request access.",
            action: "Remove"
        ) { change("remove it") { try await session.remove(device: device.id) } }
    }

    private func save() { change("save") { try await session.save(device: device.id, permission: permission == saved.permission ? nil : permission, name: name == saved.name ? nil : name) } }

    /// - Parameter what: Finishes "Couldn’t…".
    private func change(_ what: String, _ change: @escaping () async throws -> Void) {
        problem = nil
        isBusy = true
        Task {
            do {
                try await change()
                dismiss()
            } catch is CancellationError { dismiss() } catch {
                let why = "Couldn’t \(what). \(reason(error))"
                problem = why
                AccessibilityNotification.Announcement(why).post()
            }
            isBusy = false
        }
    }
}
