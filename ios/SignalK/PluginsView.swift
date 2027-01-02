import SignalKCore
import SignalKServer
import SwiftUI

/// Where a row of Plugins leads.
extension View {
    /// The pages about plugins, for any list that leads to one: Plugins, and the notices about them.
    func pluginPages() -> some View {
        navigationDestination(for: PluginStep.self) { step in
            switch step {
            case .plugin(let id): PluginPage(id: id)
            case .store(let query): PluginStorePage(query: query)
            case .allPlugins: AllPluginsPage()
            case .category(let index): PluginCategoryPage(index: index)
            case .updates: PluginUpdatesPage()
            case .versions(let id): PluginVersionsPage(id: id)
            case .about(let id): PluginAboutPage(id: id)
            case .checks(let id): PluginChecksPage(id: id)
            case .log(let id): PluginLogPage(id: id)
            case .form(let name): if let file = SettingsFile.all[name] { SettingsFormPage(file: file) }
            case .web(let app): WebAppView(app: app)
            }
        }
    }
}

enum PluginStep: Hashable {
    /// One plugin, by its package name: its settings once it is installed, and before that what it offers.
    case plugin(String)
    /// The store: its first page with what someone looks for, all of it, and one of the starter set's categories.
    case store(String)
    case allPlugins
    case category(Int)
    /// The plugins with a newer version, and the versions there are of one.
    case updates
    case versions(String)
    /// What the store says about a plugin, what checks found about it, and what the server logs about it.
    case about(String)
    case checks(String)
    case log(String)
    /// A page of the boat's settings that is a file, by its name.
    case form(String)
    /// An app to open, or a page of the web UI for what the app has no page of its own for.
    case web(WebApp)
}

extension Session {
    /// One of the web UI's pages of Plugins. Nothing until it is known whether the boat has the web UI.
    func pluginsPage(_ address: String, named name: String = "Plugins") -> PluginStep? {
        hasWebUI.map { .web(.page(address, named: name, hasWebUI: $0)) }
    }
}

extension Plugin {
    /// Its address in the web UI, and that of a page under it.
    func address(_ page: String? = nil) -> String {
        "/plugins/\(id.asWebPathPart)" + (page.map { "/\($0)" } ?? "")
    }
}

/// The plugins and web apps on the boat, with how each is doing. An admin's place.
struct PluginsView: View {
    @Environment(Session.self) private var session
    @State private var path: [PluginStep] = []
    @State private var query = ""
    @State private var filter = PluginFilter.all

    var body: some View {
        NavigationStack(path: $path) {
            BoatContent(hasContent: !session.plugins.isPending || session.pluginsProblem != nil) { list }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
                .navigationTitle("Plugins")
                .searchable(text: $query, placement: .navigationBarDrawer(displayMode: .always), prompt: "Search installed plugins")
                .toolbar {
                    ToolbarItem(placement: .topBarTrailing) { FilterMenu(filter: $filter) }
                    ToolbarItem(placement: .primaryAction) {
                        NavigationLink(value: PluginStep.store("")) { Label("Install", systemImage: "plus") }.accessibilityLabel("Install a plugin")
                    }
                }
                .pluginPages()
        }
        // An open page would go on talking to whoever is at the address now, or show the next boat's plugin.
        .onChange(of: session.state) {
            switch session.state {
            case .needsSignIn, .otherBoat, .certificate: path = []
            default: break
            }
        }
        .onChange(of: session.access?.isAdmin == false) { _, isNoAdmin in if isNoAdmin { path = [] } }
        .onChange(of: session.id) { path = [] }
    }

    @ViewBuilder private var list: some View {
        let plugins = session.plugins
        let found = Plugin.search(plugins.installed + plugins.changed.filter { $0.installed == nil })(query).filter(filter.matches)
        let asked = query.trimmingCharacters(in: .whitespacesAndNewlines)
        if plugins.isPending {
            if let problem = session.pluginsProblem {
                ContentUnavailableView {
                    MessageLabel("Couldn’t load your plugins", systemImage: "exclamationmark.triangle")
                } description: {
                    Text(problem)
                } actions: {
                    Button("Try again") { Task { await session.reloadHousekeeping() } }
                }
            }
        } else if !found.isEmpty {
            List {
                let updates = plugins.installed.filter { $0.updateVersion != nil }.count
                if updates > 0 {
                    Section {
                        NavigationLink(value: PluginStep.updates) {
                            Label(updates == 1 ? "1 update available" : "\(updates) updates available", systemImage: "arrow.up.circle")
                        }
                    }
                }
                ForEach(Plugin.groups(found), id: \.title) { group in
                    Section(group.title) { ForEach(group.plugins) { PluginRow(plugin: $0) } }
                }
            }
            // Pulling down also has the server ask npm again what there is.
            .refreshable {
                try? await session.checkForUpdates()
                await session.reloadHousekeeping()
            }
        } else if filter != .all {
            ContentUnavailableView {
                MessageLabel(asked.isEmpty ? filter.empty : "Nothing here matches “\(asked)”", systemImage: "line.3.horizontal.decrease")
            } actions: { Button("Show all") { filter = .all } }
        } else {
            ContentUnavailableView {
                MessageLabel(
                    asked.isEmpty ? "No plugins yet" : "Nothing installed matches “\(asked)”", systemImage: asked.isEmpty ? "puzzlepiece.extension" : "magnifyingglass")
            } actions: {
                NavigationLink(asked.isEmpty ? "Install a plugin" : "Search all plugins", value: PluginStep.store(asked))
            }
        }
    }
}

/// Which of the installed plugins show. A menu is drawn outside the Night colors, in white, so at night a sheet of ours does its job.
private struct FilterMenu: View {
    @Binding var filter: PluginFilter
    @Environment(\.isNight) private var isNight
    @State private var isChoosing = false
    private let icon = "line.3.horizontal.decrease"

    var body: some View {
        if isNight {
            Button("Filter", systemImage: icon) { isChoosing = true }
                // Choosing one is all there is to do.
                .onChange(of: filter) { isChoosing = false }
                .sheet(isPresented: $isChoosing) {
                    NavigationStack {
                        List { choices.pickerStyle(.inline).labelsHidden() }
                            .navigationTitle("Filter")
                            .navigationBarTitleDisplayMode(.inline)
                            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { isChoosing = false } } }
                    }
                    .presentationDetents([.medium])
                    .themed()
                }
        } else {
            Menu("Filter", systemImage: icon) { choices.pickerStyle(.inline).labelsHidden() }
        }
    }

    private var choices: some View {
        Picker("Filter", selection: $filter) { ForEach(PluginFilter.allCases) { Text($0.label).tag($0) } }
    }
}

/// One plugin in a list. Among the installed ones it says what it does or what is wrong with it, and whether it is off
/// or changing. In the store it says what it does, and whether the boat has it.
struct PluginRow: View {
    @Environment(\.dynamicTypeSize) private var size
    let plugin: Plugin
    var inStore = false

    var body: some View { NavigationLink(value: PluginStep.plugin(plugin.id)) { label } }

    private var label: some View {
        HStack(spacing: 12) {
            PluginIcon(plugin: plugin)
            // At large text sizes a row stacks, with what ends it under its words.
            let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading, spacing: 2)) : AnyLayout(HStackLayout(spacing: 8))
            layout {
                VStack(alignment: .leading, spacing: 2) {
                    Text(plugin.name)
                    let line = inStore || plugin.installed == nil ? (plugin.line, false) : plugin.statusLine
                    if !line.0.isEmpty {
                        Text(line.0).font(.subheadline).foregroundStyle(line.1 ? AnyShapeStyle(.wrong) : AnyShapeStyle(.secondary))
                            .lineLimit(size.isAccessibilitySize ? nil : 2)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                HStack(spacing: 6) {
                    if plugin.hasProblem { ProblemMark(plugin: plugin) }
                    if let change = plugin.change, change.isBusy { ProgressView() }
                    if let mark = inStore ? plugin.storeMark : plugin.mark {
                        Text(mark).foregroundStyle(plugin.change?.step == .failed ? AnyShapeStyle(.wrong) : AnyShapeStyle(.secondary))
                    }
                }
            }
        }
    }
}

/// One mark for anything wrong with a plugin. Its page says what. Color is kept for what someone can act on.
struct ProblemMark: View {
    let plugin: Plugin

    var body: some View {
        Image(systemName: "exclamationmark.triangle")
            .foregroundStyle(plugin.needsAttention ? AnyShapeStyle(.red) : AnyShapeStyle(.secondary))
            .accessibilityLabel("Has a problem")
    }
}

/// One installed plugin: whether it is on, how it is doing, and the ways to its data, log and settings.
private struct PluginPage: View {
    @Environment(Session.self) private var session
    let id: String
    @Environment(\.dismiss) private var dismiss
    /// What it is being changed to.
    @State private var enabling: Bool?
    @State private var problem: String?
    /// The settings as someone has changed them. Nothing until they change one, so what the server has shows.
    @State private var typed: JSON?
    /// What the form showed when someone began to change it. The list can be read again meanwhile, with what someone
    /// else saved, and a save sends only what differs from this.
    @State private var begun: JSON?
    @State private var errors: [String: String] = [:]
    @State private var isSaving = false
    @State private var saveProblem: String?
    /// How many times Save found something wrong.
    @State private var checks = 0
    @State private var isLeaving = false
    @State private var request: InstallRequest?
    @State private var isUninstalling = false
    @State private var uninstallProblem: String?

    var body: some View {
        Group {
            let plugin = session.plugins.all.first { $0.id == id }
            if let plugin, let installed = plugin.installed {
                details(plugin, installed)
            } else if plugin != nil {
                // Before it's installed this is what it offers.
                PluginAboutPage(id: id)
            } else if session.plugins.isPending || (session.plugins.isStorePending && !session.isStoreOffline) {
                ProgressView()
            } else {
                ContentUnavailableView {
                    MessageLabel("Not found", systemImage: "questionmark.circle")
                } description: {
                    Text(
                        session.plugins.isOffline
                            ? "It isn’t installed, and the plugin store can’t be loaded without the internet." : "There’s nothing called \(id).")
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
        .navigationBarTitleDisplayMode(.inline)
    }

    /// The settings the app draws itself, for a plugin whose schema its form can show and check.
    private struct Settings {
        let id: String
        let form: SchemaForm
        /// What the server has, with the defaults the standard admin UI fills in.
        let saved: JSON
        /// It has never been set up and isn't enabled, so saving also enables it.
        let isFirstTime: Bool

        init?(_ running: Plugin.Running) {
            let json = running.json
            let configuration = json["data"]?["configuration"]
            // Settings saved as anything but the group the schema describes are left to the web's form.
            guard SchemaForm.drawsPlugin(json["schema"], uiSchema: json["uiSchema"]), (configuration ?? .null) == .null || configuration?.object != nil
            else { return nil }
            id = running.id
            form = .plugin(json["schema"])
            saved = form.pluginValues(from: configuration)
            isFirstTime = (configuration ?? .null) == .null && !running.isEnabled
        }
    }

    private func isChanged(_ settings: Settings?) -> Bool {
        guard let settings, let typed else { return false }
        // Taking a value out and putting it back moves it to the end, which is no change.
        return !settings.form.isUnchanged(typed, from: begun ?? settings.saved)
    }

    private func details(_ plugin: Plugin, _ installed: Plugin.Installed) -> some View {
        let settings = installed.plugin.flatMap { plugin.hasOwnScreen ? nil : Settings($0) }
        let isChanged = isChanged(settings)
        return ScrollViewReader { scroll in
            rows(plugin, installed, settings)
                .disabled(isSaving)
                .onChange(of: checks) {
                    // The first thing that is wrong may be off the screen.
                    if let first = firstWrong(settings) { withAnimation { scroll.scrollTo(first.id, anchor: .center) } }
                }
        }
        .navigationTitle(plugin.name)
        .navigationBarBackButtonHidden(isChanged)
        .toolbar {
            if let settings {
                // One change to a plugin at a time: the switch and a save each send everything saved for it.
                let isBusy = isSaving || enabling != nil
                if isChanged { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { isLeaving = true }.disabled(isBusy) } }
                if isChanged || settings.isFirstTime {
                    ToolbarItem(placement: .confirmationAction) {
                        Button(settings.isFirstTime ? "Save and enable" : "Save") { save(settings) }.disabled(isBusy)
                    }
                }
            }
        }
        .confirm("Leave without saving?", isPresented: $isLeaving, action: "Leave", cancel: "Keep editing") { dismiss() }
        .notice("Couldn’t save", isPresented: Binding { saveProblem != nil } set: { if !$0 { saveProblem = nil } }, message: saveProblem ?? "")
    }

    private func firstWrong(_ settings: Settings?) -> SchemaForm.Field? {
        guard let settings else { return nil }
        return settings.form.groups(for: typed ?? settings.saved).flatMap(\.fields).first { errors[$0.id] != nil }
    }

    private func save(_ settings: Settings) {
        let values = typed ?? settings.saved
        let basis = begun ?? settings.saved
        errors = settings.form.errors(in: values)
        if let first = firstWrong(settings) {
            checks += 1
            AccessibilityNotification.Announcement("\(first.title): \(errors[first.id] ?? "")").post()
            return
        }
        isSaving = true
        Task {
            do {
                try await session.save(plugin: settings.id) { fresh in settings.form.changes(from: basis, to: values, onto: fresh) }
                // What the server now has is what the form shows.
                (typed, begun, errors) = (nil, nil, [:])
            } catch is CancellationError {
            } catch {
                saveProblem = (error as? ServerError)?.message ?? "Can’t reach the server."
            }
            isSaving = false
        }
    }

    private func rows(_ plugin: Plugin, _ installed: Plugin.Installed, _ settings: Settings?) -> some View {
        List {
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
                if installed.open != nil, let app = session.home.value?.installed.first(where: { $0.id == plugin.id }) {
                    NavigationLink("Open", value: PluginStep.web(app))
                }
            }
            ChangeNotice(plugin: plugin)
            if plugin.change?.step != .done {
                MainInstallButton(plugin: plugin, version: plugin.updateVersion, request: $request).installs($request)
            }
            if installed.cantRun {
                Section {
                    Text("This plugin can’t run, because WebAssembly is disabled on this server.")
                    if let features = session.pluginsPage("/settings/features?setting=plugins_wasm", named: "Settings") {
                        NavigationLink("Open Server features", value: features)
                    }
                }
            }
            if plugin.isDeprecated {
                Section { Text(["No longer maintained.", plugin.deprecation].compactMap(\.self).joined(separator: " ")) }
            }
            Section {
                if let running = installed.plugin {
                    Toggle(isOn: Binding { enabling ?? running.isEnabled } set: { enable($0, running) }) {
                        Text("Enabled")
                        if let problem { Text(problem).foregroundStyle(.wrong) }
                    }
                    // A plugin's own settings can have an "Enabled" too.
                    .accessibilityLabel("\(running.name) enabled")
                    .disabled(enabling != nil)
                }
                if let status = installed.status { StatusRow(status: status, isEnabled: installed.plugin?.isEnabled == true) }
                if let running = installed.plugin {
                    if let data = session.pluginsPage("/data?source=\(running.id.asWebPathPart)") { NavigationLink("Data", value: data) }
                    if session.plugins.history.ids.contains(running.id), let history = session.pluginsPage("/settings/history", named: "Settings") {
                        NavigationLink(value: history) {
                            LabeledContent {
                                Text(session.plugins.history.inUse == running.id ? "In use" : "Not in use")
                            } label: {
                                Text("History")
                                Text("Keeps history")
                            }
                        }
                    }
                    NavigationLink("Log", value: PluginStep.log(plugin.id))
                }
                NavigationLink(value: PluginStep.about(plugin.id)) {
                    LabeledContent {
                        Text(installed.version)
                    } label: {
                        Text("About")
                        if installed.blockedUpdate != nil { Text("Updates are disabled on this server") }
                    }
                }
                // Not while the server holds this one where it is.
                if plugin.isListed, installed.blockedUpdate == nil, plugin.change?.step != .working {
                    NavigationLink("Versions", value: PluginStep.versions(plugin.id))
                }
            }
            if let running = installed.plugin {
                if let settings {
                    if let about = settings.form.schema["description"]?.string, !about.isEmpty {
                        Section { Text(about).font(.subheadline).foregroundStyle(.secondary) }
                    }
                    SchemaFormRows(form: settings.form, values: Binding { typed ?? settings.saved } set: {
                        let from = begun ?? settings.saved
                        let next = settings.form.revealing($0, since: typed ?? settings.saved)
                        // Put back as it was, the form shows what is saved again, which someone else can have changed.
                        (typed, begun) = settings.form.isUnchanged(next, from: from) ? (nil, nil) : (next, from)
                    }, errors: errors)
                } else if !plugin.hasOwnScreen, running.json["schema"]?["properties"]?.object?.keys.isEmpty != false {
                    Section { Text("No settings").foregroundStyle(.secondary) }
                } else if let web = session.pluginsPage(plugin.address()) {
                    // Its own settings screen is a web page, and so is the web's form for what this one can't show.
                    Section { NavigationLink("Settings", value: web) }
                }
            }
            // One that comes with Signal K stays.
            if !installed.isBundled, plugin.change?.kind != .uninstall, plugin.change?.isBusy != true {
                Section {
                    Button("Uninstall", role: .destructive) { isUninstalling = true }
                        .disabled(session.installsAsked.contains(plugin.id) || session.serverRestart?.isUnderWay == true)
                }
            }
        }
        .sheet(isPresented: $isUninstalling) { UninstallSheet(plugin: plugin) { uninstallProblem = $0 } }
        .notice(
            "Couldn’t uninstall \(plugin.name)", isPresented: Binding { uninstallProblem != nil } set: { if !$0 { uninstallProblem = nil } },
            message: uninstallProblem ?? "")
    }

    private func enable(_ isEnabled: Bool, _ running: Plugin.Running) {
        (enabling, problem) = (isEnabled, nil)
        Task {
            do {
                try await session.setEnabled(isEnabled, plugin: running.id)
            } catch is NeedsSettings {
                say("Fill in the settings first. This plugin needs a few details before it can start.")
            } catch is CancellationError {
            } catch {
                say("Couldn’t save. \((error as? ServerError)?.message ?? "Can’t reach the server.")")
            }
            enabling = nil
        }
    }

    private func say(_ why: String) {
        problem = why
        AccessibilityNotification.Announcement(why).post()
    }
}

/// What a plugin says now, and the last thing that went wrong. "Started" says nothing the switch doesn't.
private struct StatusRow: View {
    let status: Plugin.Status
    let isEnabled: Bool

    var body: some View {
        let news = status.message.flatMap { !$0.isEmpty && $0 != "Started" && isEnabled ? $0 : nil }
        let last = status.lastError.flatMap { !$0.isEmpty && $0 != status.message ? $0 : nil }
        if news != nil || last != nil {
            VStack(alignment: .leading, spacing: 2) {
                Text("Status")
                Group {
                    if let news { Text(news).foregroundStyle(status.isError ? AnyShapeStyle(.wrong) : AnyShapeStyle(.secondary)) }
                    if let last {
                        let time = status.lastErrorTime.flatMap(Self.time).map { ", \($0)" } ?? ""
                        Text("Last problem\(time): \(last)").foregroundStyle(.secondary)
                    }
                }
                .font(.subheadline)
            }
        }
    }

    /// The day and the time, as this device writes them.
    private static func time(_ stamp: String) -> String? {
        let date = (try? Date(stamp, strategy: .iso8601)) ?? (try? Date(stamp, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true)))
        return date?.formatted(date: .abbreviated, time: .shortened)
    }
}

extension Plugin.Change {
    /// What the plugin's page says once it is over.
    var notice: String {
        switch (kind, step == .failed) {
        case (.install, true): "Install failed."
        case (.update, true): "Update failed."
        case (.uninstall, true): "Uninstall failed."
        case (.install, false): "Installed. Restart Signal K to start using it."
        case (.update, false): "Updated. Restart Signal K to use the new version."
        case (.uninstall, false): "Uninstalled. Restart Signal K to finish."
        }
    }
}

/// The plugin's own icon, or its category's when it has none or it won't load.
struct PluginIcon: View {
    let plugin: Plugin
    @Environment(Session.self) private var session
    @Environment(\.isNight) private var isNight
    @ScaledMetric private var size: Double
    @State private var image: UIImage?

    init(plugin: Plugin, size: Double = 44) {
        self.plugin = plugin
        _size = ScaledMetric(wrappedValue: size, relativeTo: .body)
    }

    var body: some View {
        ZStack {
            if let image {
                // A logo drawn for a white page disappears on a dark one, so the tile is white.
                Color.white
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                Color(.tertiarySystemFill)
                Group {
                    switch Self.categoryIcon(plugin.category) {
                    case .system(let name): Image(systemName: name)
                    case .drawn(let name): Image(name)
                    }
                }
                .font(.system(size: size * 0.45))
                .foregroundStyle(.secondary)
            }
        }
        .frame(width: size, height: size)
        .clipShape(.rect(cornerRadius: size * 0.22, style: .continuous))
        .reddenedAtNight(isNight)
        .accessibilityHidden(true)
        .task(id: "\(plugin.icon ?? "") \(session.link == nil)") {
            image = nil
            guard let icon = plugin.icon, let link = session.link else { return }
            // One that starts with a slash is on the boat. The store's own are anywhere.
            if icon.hasPrefix("/") {
                image = await AppIcons.image(icon, of: session.id, from: link)
            } else if let address = Plugin.webAddress(icon).flatMap(URL.init(string:)) {
                image = await AppIcons.image(at: address)
            }
        }
    }

    /// The system's symbol for each category, in the order of the starter set's headings. It has no anchor.
    static func categoryIcon(_ category: Int?) -> MenuPlace.Icon {
        let icons: [MenuPlace.Icon] = [
            .system("map"), .drawn("DashboardAnchor"), .system("dot.radiowaves.left.and.right"), .system("cloud.sun"), .system("gauge.with.needle"),
            .system("sailboat"), .system("battery.100percent.bolt"), .system("book.pages"), .system("bell.and.waves.left.and.right"),
            .system("cable.connector")
        ]
        return category.flatMap { icons.indices.contains($0) ? icons[$0] : nil } ?? .system("puzzlepiece.extension")
    }
}
