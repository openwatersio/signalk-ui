import SignalKCore
import SignalKServer
import SwiftUI

/// Where a row about the boat's connections leads.
enum ConnectionStep: Hashable {
    case list
    case connection(String)
    /// The form for a connection.
    case settings(String)
    /// A device on a connection, by the source its data has.
    case device(String)
    /// What a device sends.
    case data(String)
    case value(String)
}

struct ConnectionsPage: View {
    @Environment(Session.self) private var session
    let step: ConnectionStep

    var body: some View {
        Group {
            switch step {
            case .list: ConnectionList()
            case .connection(let id): ConnectionView(opened: id)
            case .settings(let id): ConnectionSettings(opened: id)
            case .device(let source): DeviceView(source: source)
            case .data(let source): DeviceData(source: source)
            case .value(let path): DataPage(step: .value(path))
            }
        }
        .navigationBarTitleDisplayMode(.inline)
        // Someone can change them on another device while the boat is out of reach. Only an admin can read them.
        .task(id: session.access?.isAdmin == true ? session.link?.address : nil) { await session.loadConnections() }
    }
}

/// Shows the connections once they have been read.
struct LoadedConnections<Content: View>: View {
    @Environment(Session.self) private var session
    @ViewBuilder let content: ([BoatConnection]) -> Content

    var body: some View {
        Group {
            switch session.connections.list {
            case .waiting: ProgressView()
            case .failed(let why):
                ContentUnavailableView {
                    MessageLabel("Couldn’t load the connections", systemImage: "exclamationmark.triangle")
                } description: { Text(why) } actions: { Button("Try again") { Task { await session.loadConnections() } } }
            case .loaded(let list): content(list)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
    }
}

private struct ConnectionList: View {
    @State private var isAdding = false

    var body: some View {
        LoadedConnections { list in
            if list.isEmpty {
                ContentUnavailableView(
                    "No connections yet", systemImage: "cable.connector",
                    description: Text("Add one for each way instruments reach Signal K, such as an NMEA 2000 gateway."))
            } else {
                // Signal K lets two have the same ID.
                List(list.indices, id: \.self) { ConnectionRow(connection: list[$0]) }
            }
        }
        .navigationTitle("Connections")
        .toolbar {
            ToolbarItem(placement: .primaryAction) { Button("Add connection", systemImage: "plus") { isAdding = true } }
        }
        .sheet(isPresented: $isAdding) { NewConnection().themed() }
    }
}

private struct ConnectionRow: View {
    @Environment(Session.self) private var session
    let connection: BoatConnection

    var body: some View {
        NavigationLink(value: SettingsStep.connections(.connection(connection.id))) {
            VStack(alignment: .leading, spacing: 2) {
                Text(connection.id)
                HealthText(health: session.health(of: connection)).font(.subheadline)
            }
        }
    }
}

private struct HealthText: View {
    let health: BoatConnection.Health

    var body: some View {
        Text(health.text).foregroundStyle(health.isProblem ? AnyShapeStyle(.wrong) : AnyShapeStyle(.secondary)).monospacedDigit()
    }
}

/// How one connection is doing, whether it is enabled, and the devices behind it.
private struct ConnectionView: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    /// The ID it had when the page was opened.
    let opened: String
    /// What it is being changed to.
    @State private var enabling: Bool?
    @State private var isAskingToRemove = false
    @State private var isRemoving = false
    @State private var isOnTop = false
    @State private var problem: (title: String, why: String)?

    private var id: String { session.connections.id(now: opened) }

    var body: some View {
        LoadedConnections { list in
            if isRemoving {
                ProgressView()
            } else if let connection = list.first(where: { $0.id == id }) {
                if connection.isEditable { details(connection) } else { SetUpByHand { removal } }
            } else {
                NoSuchConnection()
            }
        }
        .navigationTitle(id)
        // Someone removed it, or gave it another name on the web UI's page for its settings.
        .onChange(of: session.connections.list.value?.contains { $0.id == id }) { was, isThere in
            // Leaving from under another page would close that one too.
            if was == true, isThere == false, !isRemoving, isOnTop { dismiss() }
        }
        .onAppear { isOnTop = true }
        .onDisappear { isOnTop = false }
        .task { await session.readData() }
        .confirm(
            "Remove \(id)?", isPresented: $isAskingToRemove, message: "Data that only comes from this connection stops arriving.",
            action: "Remove", perform: remove
        )
        .notice(problem?.title ?? "", isPresented: Binding { problem != nil } set: { if !$0 { problem = nil } }, message: problem?.why ?? "")
    }

    private func details(_ connection: BoatConnection) -> some View {
        List {
            Section {
                HealthText(health: session.health(of: connection))
                Toggle("Enabled", isOn: Binding { enabling ?? connection.isEnabled } set: { enable($0) }).disabled(enabling != nil)
            }
            let sources = session.data.value?.sources(on: id) ?? []
            if !sources.isEmpty {
                Section("Devices") { ForEach(sources, id: \.self) { DeviceRow(source: $0) } }
            }
            Section {
                NavigationLink("Settings", value: SettingsStep.connections(.settings(id)))
                if connection.lacksAccess, session.hasWebUI == true {
                    // The web UI asks, and keeps waiting for the answer.
                    NavigationLink("Request access", value: SettingsStep.settings(connection.page))
                }
            }
            Section { removal }
        }
    }

    private var removal: some View { Button("Remove connection", role: .destructive) { isAskingToRemove = true } }

    private func enable(_ isEnabled: Bool) {
        enabling = isEnabled
        Task {
            do { try await session.setEnabled(isEnabled, connection: id) } catch { say("Couldn’t change it", error) }
            enabling = nil
        }
    }

    private func remove() {
        isRemoving = true
        Task {
            do {
                try await session.removeConnection(id)
                dismiss()
            } catch {
                isRemoving = false
                say("Couldn’t remove it", error)
            }
        }
    }

    private func say(_ title: String, _ error: any Error) { problem = (title, words(for: error)) }
}

struct NoSuchConnection: View {
    var body: some View {
        ContentUnavailableView(
            "There’s no such connection", systemImage: "questionmark.circle", description: Text("It may have been removed."))
    }
}

struct SetUpByHand<Actions: View>: View {
    @ViewBuilder let actions: Actions

    var body: some View {
        ContentUnavailableView {
            MessageLabel("This connection is set up by hand", systemImage: "wrench.and.screwdriver")
        } description: {
            Text("Its settings are more than this page can show. Change it in the settings file, or in the standard admin UI.")
        } actions: { actions }
    }
}

private func words(for error: any Error) -> String { (error as? ServerError)?.message ?? "Can’t reach the server." }

private struct DeviceRow: View {
    @Environment(Session.self) private var session
    let source: String

    var body: some View {
        NavigationLink(value: SettingsStep.connections(.device(source))) {
            VStack(alignment: .leading, spacing: 2) {
                Text(session.connections.sources.title(of: source))
                if let line = session.connections.sources.line(of: source) { Text(line).font(.subheadline).foregroundStyle(.secondary) }
            }
        }
    }
}

/// What a device is, when it was last heard, and the way to its data.
private struct DeviceView: View {
    @Environment(Session.self) private var session
    let source: String
    @State private var isRenaming = false

    var body: some View {
        let sources = session.connections.sources
        let reported = session.data.value?.reported(by: source)
        List {
            Section {
                ForEach(sources.details(of: source), id: \.title) { LabeledContent($0.title, value: $0.value) }
                LabeledContent("Source") { Text(source).font(.callout.monospaced()).textSelection(.enabled) }
                LabeledContent("Last heard") {
                    if let reported { LastHeard(at: reported.compactMap(\.reading.lastHeard).max()) } else { Text("…") }
                }
            }
            if let count = reported?.count, count > 0 {
                Section {
                    NavigationLink(value: SettingsStep.connections(.data(source))) { LabeledContent("Data", value: "\(count)") }
                }
            }
            Section { Button("Rename") { isRenaming = true } }
        }
        .navigationTitle(sources.title(of: source))
        .task { await session.readData() }
        .sheet(isPresented: $isRenaming) {
            RenameDevice(source: source, given: sources.names[source] ?? "", ownName: sources.ownTitle(of: source)).themed()
        }
    }
}

private struct LastHeard: View {
    /// In milliseconds.
    let at: Double?

    var body: some View {
        if let at {
            TimelineView(.periodic(from: .now, by: 1)) { Text(BoatData.ago(seconds: $0.date.timeIntervalSince1970 - at / 1000)).monospacedDigit() }
        } else {
            Text("Not since Signal K started")
        }
    }
}

/// Names a device for everyone on the boat. Without a name it goes by its own.
private struct RenameDevice: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    let source: String
    let given: String
    let ownName: String
    @State private var typed: String?
    @State private var isSaving = false
    @State private var problem: String?

    private var name: String { typed ?? given }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Name", text: Binding { name } set: { typed = $0 }, prompt: Text(ownName)).accessibilityLabel("Name").submitLabel(.done).onSubmit(save)
                    if let problem { Text("Couldn’t save. \(problem)").foregroundStyle(.wrong) }
                }
            }
            .disabled(isSaving)
            .navigationTitle("Rename")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() }.disabled(isSaving) }
                ToolbarItem(placement: .confirmationAction) { Button("Save", action: save).disabled(isSaving || name == given) }
            }
        }
        .presentationDetents([.medium])
        .interactiveDismissDisabled(isSaving)
    }

    private func save() {
        guard name != given else { return dismiss() }
        (isSaving, problem) = (true, nil)
        Task {
            do {
                try await session.name(name, source: source)
                dismiss()
            } catch {
                let why = words(for: error)
                problem = why
                AccessibilityNotification.Announcement("Couldn’t save. \(why)").post()
            }
            isSaving = false
        }
    }
}

/// Everything one device sends, as it says it, whichever source Signal K uses.
private struct DeviceData: View {
    @Environment(Session.self) private var session
    let source: String

    var body: some View {
        let groups = Dictionary(grouping: session.data.value?.reported(by: source) ?? []) { BoatData.group(of: $0.path) }
        List(groups.keys.sorted { BoatData.groupName($0) < BoatData.groupName($1) }, id: \.self) { group in
            Section(BoatData.groupName(group)) {
                ForEach(groups[group]!.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }) { row($0) }
            }
        }
        .navigationTitle("Data")
        .task { await session.readData() }
    }

    private func row(_ item: Item) -> some View {
        NavigationLink(value: SettingsStep.connections(.value(item.path))) {
            LabeledContent {
                ReadingText(parts: item.valueParts(of: item.reading)).lineLimit(3)
            } label: {
                Text(item.name)
                if item.reading.isTimedOut { Text("Timed out").foregroundStyle(.wrong) }
            }
        }
    }
}
