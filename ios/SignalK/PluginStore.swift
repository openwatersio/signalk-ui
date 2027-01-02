import SignalKCore
import SignalKServer
import SwiftUI

/// The first page of the store: the most popular, the categories, and what changed lately. Searching looks through all of it.
struct PluginStorePage: View {
    @Environment(Session.self) private var session
    @State private var query: String

    init(query: String) { _query = State(initialValue: query) }

    var body: some View {
        let asked = query.trimmingCharacters(in: .whitespacesAndNewlines)
        StoreState {
            let plugins = session.plugins
            if asked.isEmpty {
                List {
                    short("Popular", plugins.popular)
                    Section("Categories") {
                        ForEach(Array(StarterSet.shared.categories.enumerated()), id: \.offset) { index, name in
                            NavigationLink(value: PluginStep.category(index)) {
                                Label {
                                    Text(name)
                                } icon: {
                                    switch PluginIcon.categoryIcon(index) {
                                    case .system(let name): Image(systemName: name)
                                    case .drawn(let name): Image(name)
                                    }
                                }
                            }
                        }
                    }
                    short("Recently updated", plugins.recent)
                    Section { NavigationLink("All plugins", value: PluginStep.allPlugins) }
                }
            } else {
                let found = Plugin.search(plugins.all, rank: plugins.rank)(query)
                if found.isEmpty {
                    ContentUnavailableView {
                        MessageLabel("Nothing found for “\(asked)”", systemImage: "magnifyingglass")
                    } description: {
                        Text("Try fewer words, or look through the categories.")
                    } actions: {
                        Button("Show categories") { query = "" }
                    }
                } else {
                    List { ForEach(found) { PluginRow(plugin: $0, inStore: true) } }
                }
            }
        }
        .navigationTitle("Install a plugin")
        .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search all plugins")
    }

    /// As many as the web shows in one column.
    @ViewBuilder private func short(_ title: String, _ plugins: [Plugin]) -> some View {
        if !plugins.isEmpty { Section(title) { ForEach(plugins.prefix(6)) { PluginRow(plugin: $0, inStore: true) } } }
    }
}

/// Everything in one of the starter set's categories, installed or not.
struct PluginCategoryPage: View {
    @Environment(Session.self) private var session
    let index: Int
    @State private var query = ""

    var body: some View {
        let categories = StarterSet.shared.categories
        let name = categories.indices.contains(index) ? categories[index] : "Category"
        let asked = query.trimmingCharacters(in: .whitespacesAndNewlines)
        StoreState {
            let plugins = session.plugins
            let found = Plugin.search(Plugin.inCategory(index, of: plugins.all, rank: plugins.rank), rank: plugins.rank, within: index)(query)
            if !found.isEmpty {
                List { ForEach(found) { PluginRow(plugin: $0, inStore: true) } }
            } else if !asked.isEmpty {
                ContentUnavailableView {
                    MessageLabel("Nothing in \(name) matches “\(asked)”", systemImage: "magnifyingglass")
                } actions: {
                    NavigationLink("Search all plugins", value: PluginStep.store(asked))
                }
            }
        }
        .navigationTitle(name)
        .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search \(name)")
    }
}

/// Everything the store has and everything installed.
struct AllPluginsPage: View {
    @Environment(Session.self) private var session
    @State private var query = ""

    var body: some View {
        let asked = query.trimmingCharacters(in: .whitespacesAndNewlines)
        StoreState {
            let plugins = session.plugins
            let found = Plugin.search(plugins.all, rank: plugins.rank)(query)
            if !found.isEmpty {
                List { ForEach(found) { PluginRow(plugin: $0, inStore: true) } }
            } else if !asked.isEmpty {
                ContentUnavailableView {
                    MessageLabel("Nothing found for “\(asked)”", systemImage: "magnifyingglass")
                } description: {
                    Text("Try fewer words.")
                }
            }
        }
        .navigationTitle("All plugins")
        .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search all plugins")
    }
}

/// The store comes from the internet, which a boat doesn't always have.
private struct StoreState<Content: View>: View {
    @Environment(Session.self) private var session
    @ViewBuilder let content: Content

    var body: some View {
        Group {
            if session.isStoreOffline {
                ContentUnavailableView {
                    MessageLabel("Couldn’t load the plugin store", systemImage: "wifi.slash")
                } description: {
                    Text("Signal K needs the internet to find new plugins. The ones you have still work.")
                } actions: {
                    Button("Try again") { Task { await session.reloadHousekeeping() } }
                }
            } else if session.plugins.isStorePending {
                ProgressView().accessibilityLabel("Loading plugins")
            } else {
                content
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// What a plugin that isn't installed is, and the one thing someone most likely came to do: install it.
struct PluginOffer: View {
    @Environment(Session.self) private var session
    let plugin: Plugin
    /// What the store's details say it requires, which is what the server installs by, or what the list says when the
    /// details leave it out, as the server does. Nothing when the details didn't answer.
    let required: [String]?
    /// The details are being asked for, so what comes along isn't known yet.
    let isAsking: Bool
    /// What the details said when Install asked for them again.
    @State private var learned: [String]?
    @State private var isLearning = false
    @State private var isConfirming = false
    @State private var problem: String?

    var body: some View {
        Section {
            HStack(spacing: 16) {
                PluginIcon(plugin: plugin, size: 72)
                VStack(alignment: .leading, spacing: 4) {
                    Text(plugin.name).font(.title2.bold()).accessibilityAddTraits(.isHeader)
                    if !plugin.line.isEmpty { Text(plugin.line).foregroundStyle(.secondary) }
                }
            }
            .listRowBackground(Color.clear)
            .listRowInsets(EdgeInsets(top: 0, leading: 4, bottom: 0, trailing: 4))
        }
        ChangeNotice(plugin: plugin)
        if plugin.isDeprecated {
            Section { Text(["No longer maintained.", plugin.deprecation].compactMap(\.self).joined(separator: " ")) }
        }
        // Signal K's own update is listed among the plugins when it fails, and is installed from Settings.
        if plugin.change?.step != .done, plugin.id != Plugin.serverPackage {
            let comesAlong = plugin.comesAlong(among: session.plugins.all, required: required ?? learned ?? [])
            // Asked, and not yet in what the server lists as changing.
            let isStarting = session.installsAsked.contains(plugin.id)
            Section {
                Group {
                    // While it's happening, the button stays where it was pressed and says so.
                    if let words = plugin.changeInProgress {
                        Button {} label: { WideLabel(words, isBusy: true) }.disabled(true)
                    } else if !plugin.version.isEmpty {
                        Button { begin() } label: { WideLabel("Install", isBusy: isStarting || isLearning) }
                            // A restart would cut it off.
                            .disabled(isStarting || isAsking || isLearning || session.serverRestart?.isUnderWay == true)
                    }
                }
                .mainButton()
                .controlSize(.large)
                .listRowInsets(EdgeInsets())
                .listRowBackground(Color.clear)
            }
            .confirm("Install \(plugin.name)?", isPresented: $isConfirming, message: Plugin.alongWith(comesAlong), action: "Install", role: nil) { install() }
            .notice("Couldn’t install \(plugin.name)", isPresented: Binding { problem != nil } set: { if !$0 { problem = nil } }, message: problem ?? "")
        }
    }

    /// Asks before installing when something comes along. The server installs what the store's details say the plugin
    /// requires, so without them nobody can be asked, and nothing is sent.
    private func begin() {
        Task {
            var needed = required
            if needed == nil {
                isLearning = true
                defer { isLearning = false }
                do { needed = try await session.pluginDetail(plugin.id).requires ?? plugin.requires } catch {
                    problem = (error as? ServerError)?.message ?? "Can’t reach the server."
                    return
                }
                learned = needed
            }
            if plugin.comesAlong(among: session.plugins.all, required: needed ?? []).isEmpty { install() } else { isConfirming = true }
        }
    }

    private func install() {
        Task {
            do { try await session.install(plugin.id, version: plugin.version) } catch {
                problem = (error as? ServerError)?.message ?? "Can’t reach the server."
            }
        }
    }
}

/// How a change to a plugin ended, with what npm said, and the restart that finishes it.
struct ChangeNotice: View {
    @Environment(Session.self) private var session
    let plugin: Plugin
    @State private var log: (log: String, code: Int?, version: String?)?
    @State private var showsLog = false

    var body: some View {
        if let change = plugin.change, !change.isBusy {
            Section {
                Text(change.notice).foregroundStyle(change.step == .failed ? AnyShapeStyle(.wrong) : AnyShapeStyle(.primary))
                if let log, !log.log.isEmpty {
                    DisclosureGroup("Details", isExpanded: $showsLog) {
                        if let code = log.code { Text("npm finished with code \(code)").font(.subheadline).foregroundStyle(.secondary) }
                        ShareLink(item: log.log)
                        // npm can say a great deal.
                        ScrollView { Text(log.log).font(.caption.monospaced()).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading) }
                            .frame(maxHeight: 256)
                    }
                }
                if change.step == .done, let names = session.housekeeping.waitingForRestart { RestartRow(names: names) }
            }
            .task(id: "\(plugin.id) \(change.step)") {
                // What npm said the time before isn't about this one.
                log = nil
                log = try? await session.installLog(plugin.id)
            }
        }
    }
}
