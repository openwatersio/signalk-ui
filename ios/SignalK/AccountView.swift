import SignalKServer
import SwiftUI

/// The boat that is open, who is signed in to it, and how this device behaves.
struct AccountView: View {
    @Environment(Session.self) private var session
    @Environment(Servers.self) private var servers
    @Environment(\.isSigningIn) @Binding private var isSigningIn
    @AppStorage("appearance") private var appearance = Appearance.automatic
    @State private var isSigningOut = false

    var body: some View {
        NavigationStack {
            List {
                Section {
                    NavigationLink { ServersView() } label: { ServerLabel(session: session, line: who) }
                    if session.access?.isSignedIn == true {
                        Button("Sign out", role: .destructive) { isSigningOut = true }
                            .confirm(
                                "Sign out of \(session.server.name)?", isPresented: $isSigningOut,
                                message: "The boat stays in your list.", action: "Sign out") { servers.signOut(session) }
                    } else if session.access?.canSignIn == true {
                        Button("Sign in") { isSigningIn = true }
                    }
                }
                Section("This \(UIDevice.current.model)") {
                    NavigationLink { AppearanceView() } label: { LabeledContent("Appearance", value: appearance.label) }
                    NavigationLink("Alerts") { AlertsView() }
                }
            }
            .navigationTitle("Account")
        }
    }

    private var who: String {
        guard let access = session.access else { return session.status }
        if access.isOpen { return "Security is off, so nobody signs in" }
        guard access.isSignedIn else { return session.server.asked == nil ? "Not signed in" : "Waiting for an admin" }
        // A device that was let in is known to the server by an ID, which says nothing to anyone.
        guard let name = access.name, UUID(uuidString: name) == nil else { return "Let in by an admin" }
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
