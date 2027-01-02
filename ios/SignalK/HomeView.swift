import SignalKCore
import SignalKServer
import SwiftUI

/// A dashboard as a place in a tablet's main menu. The first is titled with the boat's name, and every other one with its own.
struct HomeView: View {
    /// Which dashboard, by its id. Until the boat's are known there is only the first.
    let dashboard: String?
    let isFirst: Bool
    @Environment(Session.self) private var session
    @Environment(\.editing) @Binding private var editing: DashboardEditing?
    @State private var path: [Step] = []
    @State private var search = ""
    @State private var isSearching = false

    var body: some View {
        NavigationStack(path: $path) {
            DashboardPage(dashboard: dashboard, isFirst: isFirst, path: $path, search: isSearching ? search : nil)
                .navigationTitle(title)
                .modifier(Doing(isOn: isFirst && editing == nil))
                .modifier(DashboardTools(dashboard: dashboard))
                // Home can leave apps out, and this is how to reach those.
                .modifier(Searching(isOn: editing == nil, prompt: "Find an app", text: $search, isPresented: $isSearching))
                .modifier(PhotoBehind(isOn: !isSearching))
                .steps()
        }
        .onChange(of: session.state) { path.close(for: session.state) }
    }

    private var title: String {
        // The name's field is there then, which a title would repeat.
        if editing != nil { return "" }
        let own = isFirst ? nil : session.dashboards.first { $0.id == dashboard }?.name
        return own ?? session.server.name
    }
}

/// One of the dashboards someone arranged for the boat, its numbers among its apps.
struct DashboardPage: View {
    let dashboard: String?
    let isFirst: Bool
    @Binding var path: [Step]
    /// What someone is searching for. None while they aren't.
    let search: String?
    /// The dashboards that searching finds too.
    var dashboards: [MenuPlace] = []
    var open: (MenuPlace) -> Void = { _ in }
    @Environment(Session.self) private var session
    @Environment(\.editing) @Binding private var editing: DashboardEditing?
    @Environment(\.dynamicTypeSize) private var textSize
    @ScaledMetric(relativeTo: .caption) private var rowHeight = 124
    @State private var width: CGFloat = 0
    @State private var height: CGFloat = 0

    var body: some View {
        BoatContent(hasContent: items != nil || hasFailed) {
            if case .failed(let why) = session.home {
                ContentUnavailableView {
                    MessageLabel("Couldn’t load Home", systemImage: "exclamationmark.triangle")
                } description: { Text(why) } actions: {
                    Button("Try again") { Task { await session.loadHome() } }
                }
            } else if let search {
                found(search.trimmingCharacters(in: .whitespaces))
            } else if let items, !items.isEmpty {
                grid(items)
                    // Nothing opens while the dashboards are changed.
                    .allowsHitTesting(editing == nil)
            } else {
                // Pulling down reads it again, as on one that has something.
                ScrollView {
                    ContentUnavailableView(
                        isOnlyHome ? "Nothing on Home" : "Nothing on this dashboard", systemImage: "square.grid.2x2",
                        description: editing == nil ? Text("Every app is still a search away.") : nil)
                        .onPhoto()
                        .containerRelativeFrame(.vertical)
                        .overlay(alignment: .bottomTrailing) { PhotoCredit() }
                }
                .refreshable { await refresh() }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .task { await session.readDoing() }
        .task(id: readsData) { if readsData { await session.readData() } }
    }

    /// What the boat has decides which dashboards there are, so a failed read of it is tried again too.
    private func refresh() async {
        if case .failed = session.data { session.reloadData() }
        await session.loadHome()
    }

    /// The boat sends all its data only while something reads it, and a Home of apps alone doesn't.
    private var readsData: Bool { (editing?.home ?? session.home.value)?.readsData == true }

    private var hasFailed: Bool { if case .failed = session.home { true } else { false } }

    /// Every dashboard, with the changes while someone makes any.
    private var all: [Dashboard] { editing.map { $0.home?.dashboards(session.data.value) ?? [] } ?? session.dashboards }

    /// What to show, once it is known. A Home that nobody has arranged starts with some of what the boat reports, and showing the
    /// apps before that is known would make them jump. So would what was added to a template.
    private var items: [Home.Item]? {
        guard let home = editing?.home ?? session.home.value else { return nil }
        let all = all
        let shown = all.first { $0.id == dashboard } ?? all.first
        if case .waiting = session.data, !home.isArranged || shown?.isWaiting == true { return nil }
        return shown?.items
    }

    private var isOnlyHome: Bool {
        let all = all
        return all.count < 2 && all.first?.name ?? "Home" == "Home"
    }

    @ViewBuilder private func found(_ words: String) -> some View {
        let apps = (session.home.value?.installed ?? []).filter { words.isEmpty || $0.name.localizedStandardContains(words) }
        let places = dashboards.filter { words.isEmpty || $0.title.localizedStandardContains(words) }
        if apps.isEmpty, places.isEmpty {
            ContentUnavailableView.search(text: words)
        } else {
            List {
                if !places.isEmpty {
                    Section("Dashboards") { ForEach(places) { place in Button { open(place) } label: { place.label }.tint(.primary) } }
                }
                if !apps.isEmpty {
                    Section {
                        ForEach(apps) { app in
                            NavigationLink(value: Step.app(app)) {
                                HStack(spacing: 12) {
                                    AppIcon(app: app, size: 36)
                                    Text(app.name)
                                }
                            }
                        }
                    } header: { if !dashboards.isEmpty { Text("Apps") } }
                }
            }
        }
    }

    /// Four on every phone, where the web has three on a narrow one. The largest text needs wider ones, and a tablet has room for more.
    private var columns: Int {
        if textSize.isAccessibilitySize { return 2 }
        return max(4, width < 640 ? 4 : Int((width + Self.spacing) / (112 + Self.spacing)))
    }

    private static let spacing: CGFloat = 12

    private func grid(_ items: [Home.Item]) -> some View {
        ScrollView {
            VStack(spacing: 0) {
                // One for all the tiles, which glass can't do for each by itself without drawing them one after the other.
                GlassEffectContainer(spacing: 0) {
                    HomeLayout(columns: columns, rowHeight: rowHeight, spacing: Self.spacing) {
                        ForEach(items) { item in
                            tile(item).buttonStyle(.plain).layoutValue(key: HomeLayout.Size.self, value: item.size)
                        }
                    }
                }
                .onGeometryChange(for: CGFloat.self, of: \.size.width) { width = $0 }
                .padding()
                Spacer(minLength: 0)
                PhotoCredit()
            }
            .frame(minHeight: height)
        }
        // At the bottom of a dashboard too short to scroll.
        .onScrollGeometryChange(for: CGFloat.self, of: \.containerSize.height) { height = $1 }
        .refreshable { await refresh() }
    }

    @ViewBuilder private func tile(_ item: Home.Item) -> some View {
        switch item {
        case .app(let app):
            NavigationLink(value: Step.app(app)) {
                VStack(spacing: 4) {
                    AppIcon(app: app)
                    Text(app.name).font(.caption).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.9).onPhoto()
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                .contentShape(.rect)
            }
        case .widget(let widget):
            let drawing = (session.data.value ?? BoatData()).draw(widget, definitions: session.unitDefinitions)
            let view = WidgetView(drawing: drawing, size: widget.size)
            if drawing.hasControl, let opens = drawing.opens {
                // A link would take the touches meant for the switch in it.
                view.onTapGesture { path.append(.data(.value(opens))) }
                    .accessibilityElement(children: .contain)
                    .environment(\.openTile) { path.append(.data(.value(opens))) }
            } else {
                let said = view.accessibilityElement().accessibilityLabel(drawing.title).accessibilityValue(drawing.note ?? drawing.spoken)
                if let opens = drawing.opens { NavigationLink(value: Step.data(.value(opens))) { said } } else { said }
            }
        }
    }
}

struct ServerChoices: View {
    @Environment(Servers.self) private var servers
    let edit: () -> Void

    var body: some View {
        Picker("Boat", selection: Binding { servers.openID } set: { id in
            if let chosen = servers.sessions.first(where: { $0.id == id }) { servers.open(chosen) }
        }) {
            ForEach(servers.sessions) { session in
                Text([session.server.name, servers.tellingAddress(of: session)].compactMap(\.self).joined(separator: ", ")).tag(Optional(session.id))
            }
        }
        .pickerStyle(.inline)
        .labelsHidden()
        Button("Boats", action: edit)
    }
}
