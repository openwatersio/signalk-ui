import SignalKCore
import SignalKServer
import SwiftUI

/// The settings of a connection. The web's are on the page of the connection itself, in src/pages/ConnectionsPage.tsx.
struct ConnectionSettings: View {
    @Environment(Session.self) private var session
    /// The ID it had when the page was opened.
    let opened: String
    /// The connection that the form started from, and the values that gave.
    @State private var started: (connection: BoatConnection, values: JSON)?
    @State private var values = JSON.object([:])
    @State private var errors: [String: String] = [:]
    @State private var ports: [String] = []
    @State private var hasCanboat = false
    @State private var isSaving = false
    @State private var problem: String?
    /// How many times Save found something wrong.
    @State private var checks = 0

    private var connection: BoatConnection? {
        let id = session.connections.id(now: opened)
        return session.connections.list.value?.first { $0.id == id }
    }
    private var form: ConnectionForm { ConnectionForm(started?.connection, ports: ports, hasCanboat: hasCanboat) }
    private var rows: SchemaForm { form.schemaForm(for: values, hasEnabled: false) }
    private var isChanged: Bool {
        guard let started, connection?.isEditable == true || isSaving else { return false }
        return !ConnectionForm.withoutEmpty(values).isSame(as: ConnectionForm.withoutEmpty(started.values))
    }
    private var firstWrong: SchemaForm.Field? { rows.groups(for: values).flatMap(\.fields).first { errors[$0.id] != nil } }

    var body: some View {
        LoadedConnections { _ in
            if connection?.isEditable == false, !isSaving {
                SetUpByHand {}
            } else if connection == nil, !isSaving {
                NoSuchConnection()
            } else if started != nil {
                settings
            }
        }
        .navigationTitle("Settings")
        .savedByHand(isChanged: isChanged, isSaving: isSaving, problem: $problem, save: save)
        .onChange(of: connection, initial: true) { _, connection in take(connection) }
        // What was typed stays, whenever these arrive.
        .task(id: session.link?.address) { if let found = try? await session.serialPorts() { ports = found } }
        .task(id: session.link?.address) { if let has = try? await session.hasCanboat() { hasCanboat = has } }
    }

    private var settings: some View {
        ScrollViewReader { scroll in
            List {
                SchemaFormRows(form: rows, values: entered, errors: errors, pushed: [".kind"])
                if ConnectionForm.sendsToken(values) {
                    SchemaFormRows(form: ConnectionForm.tokenForm, values: entered, errors: [:])
                    if session.hasWebUI == true, ConnectionForm.withoutEmpty(values)["token"] == nil, let page = started?.connection.page {
                        // The web UI asks the saved server, and keeps waiting for its answer.
                        Section { NavigationLink("Request access", value: SettingsStep.settings(page)).disabled(!form.isSavedServer(values)) }
                    }
                }
            }
            .disabled(isSaving)
            .onChange(of: checks) {
                // The first thing that is wrong may be off the screen.
                if let firstWrong { withAnimation { scroll.scrollTo(firstWrong.id, anchor: .center) } }
            }
        }
    }

    /// The values as the rows have them. Another type or way of connecting changes more than itself.
    private var entered: Binding<JSON> {
        Binding { ConnectionForm.withoutEmpty(values) } set: { new in
            let next = form.updated(values, to: new)
            let isOther = next["type"] != values["type"] || next["kind"] != values["kind"]
            values = next
            // A setting that both show can be right in the other.
            if isOther, !errors.isEmpty {
                let wrong = rows.errors(in: next)
                errors = errors.filter { wrong[$0.key] == $0.value }
            }
        }
    }

    /// Someone can change the connection elsewhere, or on the web UI's page. What was entered here stays.
    private func take(_ connection: BoatConnection?) {
        guard let connection, connection != started?.connection else { return }
        values = started.map { ConnectionForm.moved(values, from: $0.connection, to: connection) } ?? ConnectionForm(connection).start
        started = (connection, ConnectionForm(connection).start)
    }

    private func save() {
        guard started != nil, !isSaving else { return }
        errors = rows.errors(in: values)
        if let firstWrong {
            checks += 1
            AccessibilityNotification.Announcement("\(firstWrong.title): \(errors[firstWrong.id] ?? "")").post()
            return
        }
        isSaving = true
        Task {
            do {
                try await session.save(values, in: form)
                // What the server has by now is what the next save starts from.
                started = nil
                take(connection)
            } catch {
                problem = (error as? ServerError)?.message ?? "Can’t reach the server."
            }
            isSaving = false
        }
    }
}
