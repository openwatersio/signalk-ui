import SignalKServer
import SwiftUI

extension Session {
    /// How it stands, in one line.
    var status: String {
        // It connects only while it's open, and its alarms are nobody's to answer.
        if server.isDemo, state == .open || state == .connecting { return server.addresses.first.flatMap { URL(string: $0)?.host() } ?? "" }
        if let urgent, state == .open { return title(of: urgent) }
        return switch state {
        case .open: "Connected"
        case .connecting: "Connecting…"
        case .lost: "Can’t be reached"
        case .needsSignIn: server.asked != nil ? "Waiting for approval" : isSignedOut ? "Sign in again" : "Not signed in"
        case .otherBoat: "Another boat answered"
        case .certificate(_, _, let isChanged): isChanged ? "The certificate changed" : "Is this your boat?"
        }
    }
}

struct ServerLabel: View {
    let session: Session
    let line: String
    @Environment(Servers.self) private var servers

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(session.server.name).foregroundStyle(Color.primary)
            if let address = servers.tellingAddress(of: session), address != line { Text(address).font(.subheadline).foregroundStyle(Color.secondary) }
            Text(line).font(.subheadline).foregroundStyle(Color.secondary).lineLimit(2)
        }
    }
}

/// Every boat this device knows. Touch one to open it.
struct ServersView: View {
    var isSheet = false
    @Environment(Servers.self) private var servers
    @Environment(\.dismiss) private var dismiss
    @State private var isAdding = false
    @State private var renaming: Session?
    @State private var name = ""
    @State private var removing: Session?

    var body: some View {
        List {
            ForEach(servers.sessions) { session in
                HStack {
                    Button {
                        servers.open(session, at: .home)
                        dismiss()
                    } label: {
                        HStack {
                            ServerLabel(session: session, line: session.status)
                            Spacer()
                            if session.id == servers.openID { Image(systemName: "checkmark").foregroundStyle(.tint).fontWeight(.semibold) }
                        }
                        .contentShape(.rect)
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(session.id == servers.openID ? .isSelected : [])
                    Menu { actions(session) } label: { Image(systemName: "ellipsis").frame(minWidth: 44, minHeight: 44).contentShape(.rect) }
                        .accessibilityLabel("More for \(session.server.name)")
                }
                .swipeActions {
                    Button("Remove", systemImage: "trash", role: .destructive) { removing = session }
                    Button("Rename", systemImage: "pencil") { rename(session) }
                }
                .contextMenu { actions(session) }
            }
        }
        .navigationTitle("Servers")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if isSheet { ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() } } }
            ToolbarItem(placement: .primaryAction) { Button("Add a boat", systemImage: "plus") { isAdding = true } }
        }
        .sheet(isPresented: $isAdding) { AddServerView().themed() }
        .onChange(of: servers.timesTouched) {
            isAdding = false
            renaming = nil
        }
        .sheet(item: $renaming) { session in
            NavigationStack {
                Form {
                    Section { TextField("Name", text: $name) } footer: {
                        Text("Only on this device. Leave it empty for the boat’s own name.")
                    }
                }
                    .navigationTitle("Rename")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) { Button("Cancel") { renaming = nil } }
                        ToolbarItem(placement: .confirmationAction) {
                            Button("Save") {
                                session.rename(name.trimmingCharacters(in: .whitespaces))
                                renaming = nil
                            }
                        }
                    }
            }
            .presentationDetents([.medium])
            .themed()
        }
        .confirm(
            "Remove \(removing?.server.name ?? "")?", isPresented: Binding { removing != nil } set: { if !$0 { removing = nil } },
            message: "This device forgets its address and your sign-in. Nothing changes on the boat.", action: "Remove"
        ) { [removing] in if let removing { servers.remove(removing) } }
    }

    @ViewBuilder private func actions(_ session: Session) -> some View {
        Button("Rename", systemImage: "pencil") { rename(session) }
        Button("Remove", systemImage: "trash", role: .destructive) { removing = session }
    }

    private func rename(_ session: Session) {
        name = session.server.name
        renaming = session
    }
}
