import SignalKCore
import SignalKServer
import SwiftUI

/// A version of a plugin someone asked to install. An update is an install of the newer version.
struct InstallRequest: Equatable {
    let plugin: Plugin
    let version: String
    /// Whether someone chose it among all the versions. The question is then always asked, and names the version.
    var isChosen = false
    /// What the question says about a version older than the one installed.
    var warning: String?

    var verb: String { plugin.installed == nil || isChosen ? "Install" : "Update" }
}

extension View {
    /// Carries out an install someone asked for: learns what comes along, asks when something does, and says so when
    /// the server refuses. The request is there until it has been asked or begun.
    ///
    /// - Parameters:
    ///   - required: What the store's details say the plugin requires, when the page already has them.
    ///   - onStart: Once the server has taken it.
    func installs(_ request: Binding<InstallRequest?>, required: [String]? = nil, onStart: @escaping () -> Void = {}) -> some View {
        modifier(Installs(request: request, required: required, onStart: onStart))
    }
}

private struct Installs: ViewModifier {
    @Environment(Session.self) private var session
    @Binding var request: InstallRequest?
    let required: [String]?
    let onStart: () -> Void
    @State private var asked: InstallRequest?
    @State private var comesAlong: [String] = []
    @State private var isAsking = false
    @State private var problem: (title: String, message: String)?

    func body(content: Content) -> some View {
        let name = asked?.plugin.name ?? ""
        let isChosen = asked?.isChosen == true
        let verb = asked?.verb ?? "Install"
        content
            .task(id: request) { await learn() }
            .confirm(
                isChosen ? "Install \(name) \(asked?.version ?? "")?" : "\(verb) \(name)?", isPresented: $isAsking,
                message: ([asked?.warning] + [comesAlong.isEmpty ? nil : Plugin.alongWith(comesAlong)]).compactMap(\.self).joined(separator: "\n\n"), action: verb, role: nil
            ) { if let asked { start(asked) } }
            .notice(problem?.title ?? "", isPresented: Binding { problem != nil } set: { if !$0 { problem = nil } }, message: problem?.message ?? "")
    }

    /// The server installs what the store's details say a plugin requires, or what the list says when they leave it
    /// out. Without an answer nobody can be asked about it, and nothing is sent.
    private func learn() async {
        guard let request else { return }
        // A later request is not this one's to end.
        defer { if self.request == request { self.request = nil } }
        let plugin = request.plugin
        var needed = required
        if needed == nil {
            do { needed = try await session.pluginDetail(plugin.id).requires ?? plugin.requires } catch {
                if !Task.isCancelled { say(error, about: request) }
                return
            }
        }
        guard !Task.isCancelled else { return }
        (asked, comesAlong) = (request, plugin.comesAlong(among: session.plugins.all, required: needed ?? []))
        if comesAlong.isEmpty, !request.isChosen { start(request) } else { isAsking = true }
    }

    private func start(_ request: InstallRequest) {
        Task {
            do {
                try await session.install(request.plugin.id, version: request.version)
                onStart()
            } catch { say(error, about: request) }
        }
    }

    private func say(_ error: Error, about request: InstallRequest) {
        problem = ("Couldn’t \(request.verb.lowercased()) \(request.plugin.name)", (error as? ServerError)?.message ?? "Can’t reach the server.")
    }
}

/// The plugins with a newer version, and the ones being updated or waiting for a restart.
struct PluginUpdatesPage: View {
    @Environment(Session.self) private var session
    @Environment(\.dynamicTypeSize) private var size
    @State private var problem: (title: String, message: String)?
    @State private var isChecking = false
    @State private var request: InstallRequest?
    /// What Update all would bring along and for which plugins, while someone is asked about it.
    @State private var comesAlong: [String] = []
    @State private var askedAbout: [String: String] = [:]
    @State private var isAskingAll = false
    @State private var isLearningAll = false

    var body: some View {
        let installed = session.plugins.installed
        let available = installed.filter { $0.updateVersion != nil }
        let all = installed.filter { $0.updateVersion != nil || $0.change?.kind == .update }
        Group {
            if !all.isEmpty {
                List {
                    Section(available.isEmpty ? "Updated" : "\(available.count) available") { ForEach(all) { row($0) } }
                }
                .refreshable { await check() }
            } else if session.plugins.isStorePending, !session.isStoreOffline {
                ProgressView()
            } else if session.isStoreOffline {
                ContentUnavailableView {
                    MessageLabel("Couldn’t check for updates", systemImage: "wifi.slash")
                } description: {
                    Text("This needs the internet.")
                } actions: {
                    Button("Try again") { Task { await session.reloadHousekeeping() } }
                }
            } else {
                ContentUnavailableView {
                    MessageLabel("Everything is up to date", systemImage: "checkmark.circle")
                } actions: {
                    Button { Task { await check() } } label: { WideLabel("Check for updates", isBusy: isChecking) }.disabled(isChecking)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
        .navigationTitle("Updates")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if !available.isEmpty {
                ToolbarItem(placement: .primaryAction) {
                    Button("Update all") { Task { await updateAll(available) } }
                        .disabled(
                            isLearningAll || request != nil || available.allSatisfy { session.installsAsked.contains($0.id) } || session.serverRestart?.isUnderWay == true)
                }
            }
        }
        .installs($request)
        .confirm("Update all?", isPresented: $isAskingAll, message: Plugin.alongWith(comesAlong), action: "Update all", role: nil) {
            for plugin in session.plugins.installed { if let version = askedAbout[plugin.id] { update(plugin, to: version) } }
        }
        .notice(problem?.title ?? "", isPresented: Binding { problem != nil } set: { if !$0 { problem = nil } }, message: problem?.message ?? "")
    }

    private func row(_ plugin: Plugin) -> some View {
        NavigationLink(value: PluginStep.plugin(plugin.id)) {
            HStack(spacing: 12) {
                PluginIcon(plugin: plugin)
                // At large text sizes a row stacks, with what ends it under its words.
                let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout(spacing: 8))
                layout {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(plugin.name)
                        if let versions = plugin.versions { Text(versions).font(.subheadline).foregroundStyle(.secondary) }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    HStack(spacing: 6) {
                        if let change = plugin.change {
                            if change.isBusy { ProgressView() }
                            Text(change.words).foregroundStyle(change.step == .failed ? AnyShapeStyle(.wrong) : AnyShapeStyle(.secondary))
                        }
                        if let version = plugin.updateVersion {
                            let isStarting = session.installsAsked.contains(plugin.id) || request?.plugin.id == plugin.id
                            // One question at a time.
                            let isHeld = request != nil || isLearningAll
                            Button { request = InstallRequest(plugin: plugin, version: version) } label: {
                                WideLabel(plugin.change == nil ? "Update" : "Try again", isBusy: isStarting)
                            }
                                // Its own touch, apart from the row's.
                                .buttonStyle(.bordered)
                                .accessibilityLabel("Update \(plugin.name)")
                                .disabled(isStarting || isHeld || session.serverRestart?.isUnderWay == true)
                        }
                    }
                }
            }
        }
    }

    /// Asks once about everything the updates bring along. Without the store's word on each, nothing is sent.
    private func updateAll(_ plugins: [Plugin]) async {
        isLearningAll = true
        defer { isLearningAll = false }
        var along: [String] = []
        let versions = Dictionary(plugins.compactMap { plugin in plugin.updateVersion.map { (plugin.id, $0) } }) { $1 }
        for plugin in plugins {
            do {
                let required = try await session.pluginDetail(plugin.id).requires ?? plugin.requires
                for name in plugin.comesAlong(among: session.plugins.all, required: required) where !along.contains(name) { along.append(name) }
            } catch {
                return problem = ("Couldn’t update \(plugin.name)", (error as? ServerError)?.message ?? "Can’t reach the server.")
            }
        }
        if along.isEmpty {
            for plugin in plugins { if let version = versions[plugin.id] { update(plugin, to: version) } }
        } else {
            (comesAlong, askedAbout, isAskingAll) = (along, versions, true)
        }
    }

    /// The server takes them one after another.
    private func update(_ plugin: Plugin, to version: String) {
        guard !session.installsAsked.contains(plugin.id) else { return }
        Task {
            do { try await session.install(plugin.id, version: version) } catch {
                problem = ("Couldn’t update \(plugin.name)", (error as? ServerError)?.message ?? "Can’t reach the server.")
            }
        }
    }

    private func check() async {
        isChecking = true
        defer { isChecking = false }
        do { try await session.checkForUpdates() } catch {
            problem = ("Couldn’t check for updates", (error as? ServerError)?.message ?? "Can’t reach the server.")
        }
    }
}

/// Any version of a plugin, for when the newest one is the problem.
struct PluginVersionsPage: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    let id: String
    /// What npm has. Nothing while it is asked.
    @State private var versions: Result<PluginVersions, Error>?
    @State private var asks = 0
    @State private var showsAll = false
    @State private var request: InstallRequest?

    /// Until the store says so, a plugin may be one the server holds back.
    private var isBlocked: Bool {
        (session.plugins.isStorePending && !session.isStoreOffline) || session.plugins.all.first { $0.id == id }?.installed?.blockedUpdate != nil
    }

    /// npm's address, or in a test the stand-in for it.
    private static var registry: String {
        #if DEBUG
            if let other = UserDefaults.standard.string(forKey: "npmRegistry") { return other }
        #endif
        return PluginVersions.registry
    }

    var body: some View {
        PluginFinder(id: id) { plugin in
            // The store says whether the server holds this one back, and what else it needs.
            if session.plugins.isStorePending, !session.isStoreOffline {
                ProgressView()
            } else if plugin.installed?.blockedUpdate != nil {
                ContentUnavailableView {
                    MessageLabel("Updates are disabled", systemImage: "lock")
                } description: {
                    Text("This server keeps \(plugin.name) at the version it has.")
                }
            } else {
                switch versions {
                case nil: ProgressView()
                case .failure:
                    ContentUnavailableView {
                        MessageLabel("Couldn’t load the versions", systemImage: "wifi.slash")
                    } description: {
                        Text("This needs the internet.")
                    } actions: {
                        Button("Try again") { asks += 1 }
                    }
                case .success(let versions) where versions.all.isEmpty:
                    ContentUnavailableView {
                        MessageLabel("No versions to choose from", systemImage: "clock.arrow.circlepath")
                    } description: {
                        Text("The author of \(plugin.name) doesn’t offer any.")
                    }
                case .success(let versions): list(versions, of: plugin)
                }
            }
        }
        .navigationTitle("Versions")
        .task(id: [asks, isBlocked ? 1 : 0]) {
            // npm is asked only for a list that is shown.
            guard !isBlocked else { return }
            versions = nil
            do { versions = .success(try await PluginVersions.read(of: id, from: Self.registry)) } catch {
                if !Task.isCancelled { versions = .failure(error) }
            }
        }
        // Its own page is where the install shows its progress. A refusal is said here.
        .installs($request) { dismiss() }
    }

    private func list(_ versions: PluginVersions, of plugin: Plugin) -> some View {
        let installed = plugin.installed?.version
        // Nothing else can start while npm is busy with this plugin.
        let isBusy = request != nil || session.installsAsked.contains(plugin.id) || plugin.change?.isBusy == true || session.serverRestart?.isUnderWay == true
        return List {
            Section {
                ForEach(showsAll ? versions.all : versions.recent, id: \.self) { version in
                    LabeledContent {
                        if version == installed {
                            Text("Installed")
                        } else {
                            Button("Install") {
                                let isOlder = installed.map { PluginVersions.compare(version, $0) < 0 } == true
                                request = InstallRequest(
                                    plugin: plugin, version: version, isChosen: true,
                                    warning: isOlder
                                        ? "This version is older than the one installed, and may not work with settings the newer one saved. Signal K needs a restart afterwards."
                                        : "Signal K needs a restart afterwards.")
                            }
                            .buttonStyle(.bordered)
                            .accessibilityLabel("Install \(version)")
                            .disabled(isBusy)
                        }
                    } label: {
                        Text(version)
                        let line = versions.line(of: version)
                        if !line.isEmpty { Text(line) }
                    }
                }
            }
            if versions.all.count > versions.recent.count {
                Section { Button(showsAll ? "Show recent versions" : "Show all \(versions.all.count) versions") { showsAll.toggle() } }
            }
        }
    }
}

/// Asks before a plugin is uninstalled, and whether what it saved goes with it.
struct UninstallSheet: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    let plugin: Plugin
    /// Says why the server refused, once this is gone.
    let onProblem: (String) -> Void
    @State private var deletesData = false
    @State private var size: (bytes: Int64?, hasData: Bool)?

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Text(deletesData ? "Its settings and data are deleted for good." : "Its settings are kept, in case you install it again.")
                    if let size, size.hasData {
                        Toggle("Also delete its settings and data\(size.bytes.map { " (\($0.formatted(.byteCount(style: .file))))" } ?? "")", isOn: $deletesData)
                    }
                }
                Section {
                    Button(role: .destructive) {
                        uninstall()
                    } label: {
                        Text("Uninstall").frame(maxWidth: .infinity)
                    }
                }
            }
            .navigationTitle("Uninstall \(plugin.name)?")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
            .task { size = try? await session.dataSize(of: plugin.id) }
        }
        // Large text needs the room.
        .presentationDetents([.medium, .large])
        .themed()
    }

    private func uninstall() {
        let (session, plugin, deletesData, onProblem) = (session, plugin, deletesData, onProblem)
        Task {
            do { try await session.uninstall(plugin.id, deletingData: deletesData) } catch {
                onProblem((error as? ServerError)?.message ?? "Can’t reach the server.")
            }
        }
        dismiss()
    }
}
