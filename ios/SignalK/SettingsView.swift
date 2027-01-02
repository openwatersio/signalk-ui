import SignalKCore
import SignalKServer
import SwiftUI

/// Where a row of Settings leads.
enum SettingsStep: Hashable {
    case boat, boats, units, background, appearance, alerts
    /// What is behind Home for everyone who hasn't chosen their own, for an admin.
    case defaultBackground
    /// All the photos to choose one from, as the default or for oneself.
    case photos(asDefault: Bool)
    case connections(ConnectionStep)
    /// The boat's sets of units, for an admin.
    case unitPresets
    /// Who can sign in to the boat, and the displays and apps an admin let in.
    case users, accessDevices
    /// The boat's settings, on the boat.
    case web(WebApp)
    /// A page of the boat's settings that is a file, by its name.
    case form(String)

    /// One of the web UI's pages of Settings.
    static func settings(_ address: String) -> SettingsStep { .web(.page(address, named: "Settings", hasWebUI: true)) }

    /// Whether it shows the boat that is open, and nothing of the next one.
    var isOfBoat: Bool {
        switch self {
        case .boat, .units, .background, .defaultBackground, .photos, .unitPresets, .users, .accessDevices, .connections, .web, .form: true
        case .boats, .appearance, .alerts: false
        }
    }

    /// Whether Settings closes it for someone who is no admin. The boat's sets of units, users and devices close themselves.
    var isForAdmins: Bool {
        switch self {
        case .connections, .web, .defaultBackground: true
        case .photos(let asDefault): asDefault
        case .boat, .units, .background, .unitPresets, .users, .accessDevices, .form, .boats, .appearance, .alerts: false
        }
    }
}

/// Settings as a place in the main menu.
struct SettingsView: View {
    @Environment(Session.self) private var session
    @State private var path: [Step] = []

    var body: some View {
        NavigationStack(path: $path) { SettingsPage().steps() }
            .onChange(of: session.state) { path.close(for: session.state) }
            .onChange(of: session.access?.isAdmin == false) { _, isNoAdmin in if isNoAdmin { path.removeAll(where: \.isForAdmins) } }
            .onChange(of: session.id) { path.removeAll(where: \.isOfBoat) }
    }
}

/// The boat that is open and who is signed in to it, then how this device behaves.
struct SettingsPage: View {
    @Environment(Session.self) private var session
    @AppStorage("appearance") private var appearance = Appearance.automatic
    private static let privacyPolicy = URL(string: "https://github.com/openwatersio/signalk-ui/blob/main/PRIVACY.md")!

    var body: some View {
        List {
            Section {
                NavigationLink(value: Step.settings(.boat)) { ServerLabel(session: session, line: session.who) }
                NavigationLink("Boats", value: Step.settings(.boats))
            }
            Section("This \(UIDevice.current.model)") {
                NavigationLink(value: Step.settings(.appearance)) { LabeledContent("Appearance", value: appearance.label) }
                NavigationLink("Alerts", value: Step.settings(.alerts))
            }
            Section {
                Link(destination: Self.privacyPolicy) {
                    HStack {
                        Text("Privacy policy")
                        Spacer()
                        Image(systemName: "arrow.up.right").foregroundStyle(.secondary).accessibilityHidden(true)
                    }
                }
                .foregroundStyle(.primary)
            }
        }
        .navigationTitle("Settings")
    }
}

extension SettingsStep {
    @ViewBuilder var page: some View {
        switch self {
        case .boat: BoatView()
        case .boats: ServersView()
        case .units: UnitsView()
        case .unitPresets: UnitPresetsView()
        case .background: BackgroundView()
        case .defaultBackground: BackgroundView(isDefault: true)
        case .photos(let asDefault): PhotosView(isDefault: asDefault)
        case .appearance: AppearanceView()
        case .alerts: AlertsView()
        case .connections(let step): ConnectionsPage(step: step)
        case .users: UsersView()
        case .accessDevices: AccessDevicesView()
        case .web(let app): WebAppView(app: app)
        case .form(let name): if let file = SettingsFile.all[name] { SettingsFormPage(file: file) }
        }
    }
}

extension Session {
    fileprivate var who: String {
        guard let access else { return status }
        if access.isOpen { return "Security is disabled, so nobody signs in" }
        guard access.isSignedIn else { return server.asked == nil ? "Not signed in" : "Waiting for approval" }
        // An approved device is known to the server by an ID, which says nothing to anyone.
        guard let name = access.name, UUID(uuidString: name) == nil else { return "Approved by an admin" }
        return "Signed in as \(name)"
    }
}

/// Who is signed in to the boat, the units its values are shown in and, for an admin, its settings.
private struct BoatView: View {
    @Environment(Session.self) private var session
    @Environment(\.joining) @Binding private var joining
    /// The boat to sign out of, which stays the one asked about if another opens meanwhile.
    @State private var signingOut: Session?
    @State private var isOrderingSources = false
    @State private var isOpeningAdmin = false

    var body: some View {
        List {
            Section {
                Text(session.who)
                if session.access?.isSignedIn == true {
                    Button("Sign out", role: .destructive) { signingOut = session }
                } else if session.server.asked != nil {
                    Button("See the request") { joining = .status }
                } else if session.access?.canSignIn == true {
                    if session.access?.canAsk == true { Button("Request access") { joining = .request } }
                    Button("Sign in with a password") { joining = .password }
                }
            }
            if let units = session.units, let name = units.currentName {
                Section {
                    let label = LabeledContent("Preferred units", value: name)
                    if units.canChange { NavigationLink(value: Step.settings(.units)) { label } } else { label }
                }
            }
            // Without the plugin's photos there is nothing to choose between.
            if let background = session.background, !session.photos.all.isEmpty {
                Section { NavigationLink(value: Step.settings(.background)) { LabeledContent("Background", value: session.name(of: background.own)) } }
            }
            if session.access?.isAdmin == true, let hasWebUI = session.hasWebUI {
                if hasWebUI {
                    settings
                } else {
                    Section {
                        // The pages the app draws itself need nothing installed on the boat.
                        let groups = BoatSettings.groups(isSecure: session.access?.isOpen != true, version: session.serverVersion)
                        ForEach(groups.flatMap(\.pages).filter { SettingsFormPage.name(at: $0.address) != nil }, id: \.address) { page in
                            row(page.address) { Text(page.title) }
                        }
                        NavigationLink("Standard admin UI", value: Step.settings(.web(.standardAdmin)))
                    }
                }
            }
        }
        .navigationTitle(session.server.name)
        .navigationBarTitleDisplayMode(.inline)
        .task(id: session.link?.address) { await session.loadUnits() }
        .task(id: session.link?.address) { await session.loadPhotos() }
        .sheet(isPresented: $isOrderingSources) { SourcePriorityView { isOpeningAdmin = true }.themed() }
        .navigationDestination(isPresented: $isOpeningAdmin) { WebAppView(app: .standardAdmin) }
        .confirm(
            "Sign out of \(signingOut?.server.name ?? "")?",
            isPresented: Binding { signingOut != nil } set: { if !$0 { signingOut = nil } },
            message: "The boat stays in your list. What its web apps saved on this \(UIDevice.current.model) goes too.", action: "Sign out"
        ) { [signingOut] in signingOut?.signOut() }
    }

    @ViewBuilder private var settings: some View {
        ForEach(BoatSettings.groups(isSecure: session.access?.isOpen != true, version: session.serverVersion), id: \.title) { group in
            Section {
                if group.hasVersion {
                    row(BoatSettings.versionPage) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(["Signal K", session.serverVersion].compactMap(\.self).joined(separator: " "))
                            if let line = session.housekeeping.serverLine { Text(line).font(.subheadline).foregroundStyle(.secondary) }
                        }
                    }
                    if session.access?.isOpen != true { RestartButton() }
                }
                // Without the plugin's photos there is no background to choose.
                ForEach(group.pages.filter { $0.address != Self.background || !session.photos.all.isEmpty }, id: \.address) { page in
                    row(page.address) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(page.title)
                            // Someone's own has a row on this page too.
                            if page.address == Self.background { Text("The default").font(.subheadline).foregroundStyle(.secondary) }
                        }
                    }
                }
            } header: { if let title = group.title { Text(title) } }
        }
    }

    @ViewBuilder private func row(_ address: String, label: () -> some View) -> some View {
        if address == "/settings/priority" {
            // A form is a sheet, and its row looks like the ones that open a page.
            Button { isOrderingSources = true } label: {
                HStack {
                    label().foregroundStyle(Color.primary)
                    Spacer()
                    Image(systemName: "chevron.forward").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary).accessibilityHidden(true)
                }
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
        } else {
            NavigationLink(value: Step.settings(Self.own[address] ?? SettingsFormPage.name(at: address).map(SettingsStep.form) ?? .settings(address)), label: label)
        }
    }

    /// The settings the app has a page of its own for, by their address in the web UI. The rest open there.
    private static let own: [String: SettingsStep] = [
        background: .defaultBackground, "/settings/users": .users, "/settings/devices": .accessDevices, "/settings/units": .unitPresets, BoatConnection.listPage: .connections(.list)
    ]
    private static let background = "/settings/background"
}

struct AppearanceView: View {
    @AppStorage("appearance") private var appearance = Appearance.automatic

    var body: some View {
        List {
            Section {
                Picker("Appearance", selection: $appearance) {
                    ForEach(Appearance.allCases, id: \.self) { Text($0.label) }
                }
                .pickerStyle(.inline)
                .labelsHidden()
            } footer: {
                Text("Automatic follows the boat, then this device.")
            }
        }
        .navigationTitle("Appearance")
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// The units someone sees the boat's values in. Choosing one saves it.
struct UnitsView: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    /// What is being saved.
    @State private var saving: Choice?
    @State private var problem: (at: Choice, why: String)?

    private enum Choice: Hashable {
        /// The boat's, whatever they are.
        case standard
        case preset(String)
    }

    var body: some View {
        List {
            if let units = session.units {
                Section {
                    Picker("Preferred units", selection: Binding { picked(units) } set: { save($0, units) }) {
                        if units.canChooseOwn { row("Default", units.boatName ?? " ", .standard) }
                        ForEach(units.presets) { row($0.name, session.unitSamples[$0.id] ?? " ", .preset($0.id)) }
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                }
                // Changing what everyone shares happens on a page of its own.
                if units.canSetBoat { Section { NavigationLink("Manage units…", value: Step.settings(.unitPresets)) } }
            }
        }
        .disabled(saving != nil)
        .navigationTitle("Preferred units")
        .navigationBarTitleDisplayMode(.inline)
        .task { await session.loadUnits() }
        .task(id: session.units?.presets) { await session.loadUnitSamples() }
        // Someone signed out, or may no longer change them.
        .onChange(of: session.units?.canChange == true, initial: true) { _, canChange in if !canChange { dismiss() } }
    }

    private func row(_ title: String, _ line: String, _ choice: Choice) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title)
            Text(line).font(.subheadline).foregroundStyle(.secondary)
            if let problem, problem.at == choice { Text(problem.why).font(.subheadline).foregroundStyle(.wrong) }
        }
        .tag(choice)
    }

    private func picked(_ units: UnitChoice) -> Choice? {
        if let saving { return saving }
        return units.canChooseOwn ? units.own.map(Choice.preset) ?? .standard : units.boat.map(Choice.preset)
    }

    private func save(_ choice: Choice?, _ units: UnitChoice) {
        guard let choice, saving == nil, choice != picked(units) else { return }
        problem = nil
        saving = choice
        Task { [session] in
            do {
                switch choice {
                case .standard: try await session.chooseUnits(nil)
                case .preset(let id) where units.canChooseOwn: try await session.chooseUnits(id)
                case .preset(let id): try await session.setDefaultUnits(id)
                }
            } catch {
                let why = "Couldn’t change units. \((error as? ServerError)?.message ?? "Can’t reach the server.")"
                problem = (choice, why)
                AccessibilityNotification.Announcement(why).post()
            }
            saving = nil
        }
    }
}

extension Session {
    /// Nothing chosen follows the boat, on one that keeps something for everyone.
    func name(of choice: Background?) -> String {
        switch choice {
        case nil: access?.isOpen == false ? "Default" : "Automatic"
        case .automatic: "Automatic"
        case .some(.none): "None"
        case .photo(let id): photos.all.first { $0.id == id }.map { "Photo by \($0.by)" } ?? "Photo"
        }
    }
}
