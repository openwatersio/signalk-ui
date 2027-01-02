import SignalKCore
import SignalKServer
import SwiftUI

/// Which plugin answers for the past, for an admin.
struct HistoryView<Step: Hashable>: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    /// How the place it is in opens a page of the web UI.
    let step: (WebApp) -> Step
    /// The one being saved.
    @State private var saving: String?
    @State private var problem: String?

    var body: some View {
        Group {
            switch HistoryPage(version: session.serverVersion, providers: session.housekeeping.historyProviders) {
            case .tooOld:
                ContentUnavailableView {
                    MessageLabel("Needs a newer Signal K", systemImage: "arrow.up.circle")
                } description: { Text("Update Signal K to choose which plugin to use.") }
            case .waiting: ProgressView()
            case .nothing(let nothing):
                ContentUnavailableView {
                    MessageLabel(nothing.title, systemImage: "clock.arrow.circlepath")
                } description: { Text(nothing.text) } actions: { NavigationLink(nothing.action, value: plugins(nothing.page)) }
            case .choice(let providers, let notice):
                List {
                    if let notice {
                        Section {
                            if let page = notice.page { NavigationLink(notice.text, value: plugins(page)) } else { Text(notice.text) }
                        }
                    }
                    Section {
                        Picker("History provider", selection: Binding { saving ?? providers.chosen } set: { choose($0, from: providers) }) {
                            ForEach(providers.all) { Text($0.name).tag(Optional($0.id)) }
                        }
                        // Rows, since a menu can't show that none is chosen while one stands in.
                        .pickerStyle(.inline)
                        .labelsHidden()
                        .disabled(saving != nil || !providers.canChange)
                        if let problem { Problem(problem) }
                    } header: { Text("History provider") } footer: { Text("Which plugin to use for trends and past trips.") }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
        .navigationTitle("History")
        .navigationBarTitleDisplayMode(.inline)
        // Someone signed out, or is no longer an admin.
        .onChange(of: session.access?.isAdmin == true, initial: true) { _, isAdmin in if !isAdmin { dismiss() } }
    }

    /// Plugins are pages of the web UI.
    private func plugins(_ page: String) -> Step { step(.page(page, named: "Plugins", hasWebUI: session.hasWebUI != false)) }

    private func choose(_ id: String?, from providers: HistoryProviders) {
        guard let id, saving == nil, providers.canChoose(id) else { return }
        (saving, problem) = (id, nil)
        Task { [session] in
            do { try await session.choose(historyProvider: id) } catch {
                let why = "Couldn’t save. \((error as? ServerError)?.message ?? "Can’t reach the server.")"
                problem = why
                AccessibilityNotification.Announcement(why).post()
            }
            saving = nil
        }
    }
}
