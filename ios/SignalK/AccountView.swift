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
        if access.isOpen { return "Security is off, so nobody signs in" }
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
