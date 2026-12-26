import SignalKCore
import SignalKServer
import SwiftUI

/// The boat that is open, who is signed in to it, and how this device behaves.
struct AccountView: View {
    @Environment(Session.self) private var session
    @Environment(Servers.self) private var servers
    @Environment(\.joining) @Binding private var joining
    @AppStorage("appearance") private var appearance = Appearance.automatic
    /// The boat to sign out of, which stays the one asked about if another opens meanwhile.
    @State private var signingOut: Session?
    private static let privacyPolicy = URL(string: "https://github.com/openwatersio/signalk-ui/blob/main/PRIVACY.md")!

    /// The web's Settings, on the boat they were opened on.
    @State private var path: [WebApp] = []

    var body: some View {
        NavigationStack(path: $path) {
            List {
                Section {
                    NavigationLink { ServersView() } label: { ServerLabel(session: session, line: who) }
                    if let units = session.units, let name = units.currentName {
                        if units.canChange {
                            NavigationLink { UnitsView() } label: { LabeledContent("Units", value: name) }
                        } else {
                            LabeledContent("Units", value: name)
                        }
                    }
                    if session.access?.isAdmin == true, session.link != nil, let settings = session.settings {
                        NavigationLink("Settings", value: settings)
                    }
                    if session.access?.isSignedIn == true {
                        Button("Sign out", role: .destructive) { signingOut = session }
                    } else if session.server.asked != nil {
                        Button("See the request") { joining = .status }
                    } else if session.access?.canSignIn == true {
                        if session.access?.canAsk == true { Button("Request access") { joining = .request } }
                        Button("Sign in with a password") { joining = .password }
                    }
                }
                Section("This \(UIDevice.current.model)") {
                    NavigationLink { AppearanceView() } label: { LabeledContent("Appearance", value: appearance.label) }
                    NavigationLink("Alerts") { AlertsView() }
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
            .navigationTitle("Account")
            .task(id: session.link?.address) { await session.loadUnits() }
            .navigationDestination(for: WebApp.self) { WebAppView(app: $0) }
            .confirm(
                "Sign out of \(signingOut?.server.name ?? "")?",
                isPresented: Binding { signingOut != nil } set: { if !$0 { signingOut = nil } },
                message: "The boat stays in your list. What its web apps saved on this \(UIDevice.current.model) goes too.", action: "Sign out"
            ) { [signingOut] in signingOut?.signOut() }
        }
        // An open page would go on talking to whoever is at the address now.
        .onChange(of: session.state) {
            switch session.state {
            case .needsSignIn, .otherBoat, .certificate: path = []
            default: break
            }
        }
        .onChange(of: session.id) { path = [] }
    }

    private var who: String {
        guard let access = session.access else { return session.status }
        if access.isOpen { return "Security is disabled, so nobody signs in" }
        guard access.isSignedIn else { return session.server.asked == nil ? "Not signed in" : "Waiting for approval" }
        // An approved device is known to the server by an ID, which says nothing to anyone.
        guard let name = access.name, UUID(uuidString: name) == nil else { return "Approved by an admin" }
        return "Signed in as \(name)"
    }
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
        /// Making someone's own units the boat's.
        case sharing
    }

    var body: some View {
        List {
            if let units = session.units {
                Section {
                    Picker("Units", selection: Binding { picked(units) } set: { save($0, units) }) {
                        if units.canChooseOwn { row("Default", units.boatName ?? " ", .standard) }
                        ForEach(units.presets) { row($0.name, session.unitSamples[$0.id] ?? " ", .preset($0.id)) }
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                }
                if units.canShareOwn, let own = units.own {
                    Section {
                        Button("Make \(units.name(of: own)) the default") { save(.sharing, units) }
                        if let problem, problem.at == .sharing { Text(problem.why).foregroundStyle(.wrong) }
                    } footer: {
                        Text("Replaces \(units.boatName ?? "") for anyone who hasn’t chosen their own units.")
                    }
                }
            }
        }
        .disabled(saving != nil)
        .navigationTitle("Units")
        .navigationBarTitleDisplayMode(.inline)
        .task { await session.loadUnits() }
        .task(id: session.units?.presets) { await session.loadUnitSamples() }
        // Someone signed out, or may no longer change them.
        .onChange(of: session.units?.canChange == true, initial: true) { _, canChange in if !canChange { dismiss() } }
        .onChange(of: session.id) { dismiss() }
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
        if let saving, saving != .sharing { return saving }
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
                case .preset(let id): try await session.setBoatUnits(id)
                case .sharing: if let own = units.own { try await session.setBoatUnits(own) }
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
