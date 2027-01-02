import SignalKCore
import SignalKServer
import SwiftUI

/// The settings of a connection. The web's are on the page of the connection itself, in src/pages/ConnectionsPage.tsx.
struct ConnectionSettings: View {
    @Environment(Session.self) private var session
    /// The ID it had when the page was opened.
    let opened: String
    @State private var entry = ConnectionEntry()
    @State private var isSaving = false
    @State private var problem: String?

    private var connection: BoatConnection? {
        let id = session.connections.id(now: opened)
        return session.connections.list.value?.first { $0.id == id }
    }
    private var isChanged: Bool { entry.connection != nil && (connection?.isEditable == true || isSaving) && entry.isChanged }

    var body: some View {
        LoadedConnections { _ in
            if connection?.isEditable == false, !isSaving {
                SetUpByHand {}
            } else if connection == nil, !isSaving {
                NoSuchConnection()
            } else if entry.connection != nil {
                ConnectionFields(entry: $entry, isSaving: isSaving) {}
            } else {
                // A page that draws nothing never appears, and then never takes the connection either.
                ProgressView()
            }
        }
        .navigationTitle("Settings")
        .savedByHand(isChanged: isChanged, isSaving: isSaving, problem: $problem, save: save)
        // Someone can change the connection elsewhere, or on the web UI's page.
        .onChange(of: connection, initial: true) { follow() }
        .onChange(of: entry.isChanged) { follow() }
    }

    private func follow() { if let connection { entry.follow(connection) } }

    private func save() {
        guard entry.connection != nil, !isSaving, entry.check() == nil else { return }
        isSaving = true
        Task {
            do {
                try await session.save(entry.values, in: entry.form)
                // What the server has by now is what the next save starts from.
                if let connection { entry.begin(with: connection) }
            } catch {
                problem = (error as? ServerError)?.message ?? "Can’t reach the server."
                if error as? ServerError == .connectionHasChanged, let connection { entry.move(to: connection) }
            }
            isSaving = false
        }
    }
}
