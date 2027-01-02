import SignalKCore
import SignalKServer
import SwiftUI

/// Adds a connection, from nothing or from one that Signal K found on the network, whose form is a page of its own in the
/// sheet. The web's is ConnectionPage in src/pages/ConnectionsPage.tsx.
struct NewConnection: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var blank = ConnectionEntry(ConnectionForm().start)
    /// The form for the one that was chosen.
    @State private var filled = ConnectionEntry()
    /// The ID of the one that was chosen, while its form is open.
    @State private var chosen: [String] = []
    @State private var isSearchOver = false
    @State private var isBusy = false
    @State private var isLeaving = false
    /// Why it couldn’t be added.
    @State private var problem: String?

    private var hasChanges: Bool { blank.isChanged || !chosen.isEmpty && filled.isChanged }

    var body: some View {
        NavigationStack(path: $chosen) {
            ConnectionFields(entry: $blank, isSaving: isBusy) { discovered }
                .navigationTitle("Add connection")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) {
                        Button("Cancel") { if hasChanges { isLeaving = true } else { dismiss() } }.disabled(isBusy)
                    }
                    ToolbarItem(placement: .confirmationAction) {
                        if isBusy { ProgressView() } else { Button("Add") { add($blank) }.disabled(!blank.isChanged) }
                    }
                }
                .notice(
                    "Couldn’t save", isPresented: Binding { problem != nil && chosen.isEmpty } set: { if !$0 { problem = nil } },
                    message: problem ?? ""
                )
                .navigationDestination(for: String.self) { _ in
                    ConnectionFields(entry: $filled, isSaving: isBusy) {}
                        .navigationTitle("Add connection")
                        .navigationBarTitleDisplayMode(.inline)
                        .savedByHand(isChanged: filled.isChanged, canSave: true, isSaving: isBusy, label: "Add", problem: $problem) { add($filled) }
                }
        }
        .asksBeforeLeaving(hasChanges: hasChanges, isBusy: isBusy, isLeaving: $isLeaving)
        // What a search finds before then would be missed.
        .task(id: session.connections.hearsSearches) { if session.connections.hearsSearches { await search() } }
    }

    @ViewBuilder private var discovered: some View {
        // Which of them are connections already isn't known before the list is.
        if let existing = session.connections.list.value {
            let found = ConnectionForm.notAdded(session.connections.found, beside: existing)
            if !found.isEmpty || !isSearchOver {
                Section("Discovered connections") {
                    ForEach(ConnectionForm.describe(found), id: \.connection.id) { one in
                        OpeningRow(title: one.name, line: one.line) {
                            filled = ConnectionEntry(ConnectionForm().filled(ConnectionForm.values(ofFound: one.connection, beside: existing.map(\.id))))
                            chosen = [one.connection.id]
                        }
                    }
                    if found.isEmpty { ProgressView().frame(maxWidth: .infinity) }
                }
            }
        }
    }

    private func search() async {
        do {
            try await session.searchForConnections()
            let end = (session.connections.searchedAt ?? .now) + Session.searchLasts
            try await Task.sleep(for: .seconds(max(0, end.timeIntervalSinceNow)))
        } catch is CancellationError { return } catch {}
        isSearchOver = true
    }

    private func add(_ entry: Binding<ConnectionEntry>) {
        guard !isBusy, entry.wrappedValue.check() == nil else { return }
        isBusy = true
        Task {
            do {
                try await session.addConnection(entry.wrappedValue.values, in: entry.wrappedValue.form)
                dismiss()
            } catch is CancellationError { dismiss() } catch {
                problem = (error as? ServerError)?.message ?? "Can’t reach the server."
            }
            isBusy = false
        }
    }
}
