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
                .modifier(BoatTitle(name: isFirst ? nil : session.home.value?.dashboards(nil).first { $0.id == dashboard }?.name, isNaming: editing != nil))
                .modifier(DashboardTools(dashboard: dashboard))
                // Home can leave apps out, and this is how to reach those.
                .searchable(text: $search, isPresented: $isSearching, prompt: "Find an app")
                .steps()
        }
        .onChange(of: session.state) { path.close(for: session.state) }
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
                    .onLongPressGesture { if editing == nil { withAnimation { editing = DashboardEditing(session, on: dashboard) } } }
            } else {
                // Pulling down reads it again, as on one that has something.
                ScrollView {
                    ContentUnavailableView(
                        isOnlyHome ? "Nothing on Home" : "Nothing on this dashboard", systemImage: "square.grid.2x2",
                        description: Text("Every app is still a search away."))
                        .containerRelativeFrame(.vertical)
                }
                .refreshable { await session.loadHome() }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
        .task(id: readsData) { if readsData { await session.readData() } }
    }

    private var readsData: Bool { session.home.value?.readsData == true }
    private var hasFailed: Bool { if case .failed = session.home { true } else { false } }

    /// What to show, once it is known. A Home that nobody has arranged starts with some of what the boat reports, and showing the
    /// apps before that is known would make them jump.
    private var items: [Home.Item]? {
        guard let home = editing?.home ?? session.home.value else { return nil }
        if case .waiting = session.data, !home.isArranged { return nil }
        let all = home.dashboards(session.data.value)
        return (all.first { $0.id == dashboard } ?? all.first)?.items
    }

    private var isOnlyHome: Bool {
        let all = (editing?.home ?? session.home.value)?.dashboards(nil) ?? []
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
            HomeLayout(columns: columns, rowHeight: rowHeight, spacing: Self.spacing) {
                ForEach(items) { item in
                    tile(item).buttonStyle(.plain).layoutValue(key: HomeLayout.Size.self, value: item.size)
                }
            }
            .onGeometryChange(for: CGFloat.self, of: \.size.width) { width = $0 }
            .padding()
        }
        .refreshable {
            if case .failed = session.data { session.reloadData() }
            await session.loadHome()
        }
    }

    @ViewBuilder private func tile(_ item: Home.Item) -> some View {
        switch item {
        case .app(let app):
            NavigationLink(value: Step.app(app)) {
                VStack(spacing: 4) {
                    AppIcon(app: app)
                    Text(app.name).font(.caption).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.9)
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

/// The boat's name as the title. With several boats, a button beside it switches: a large title can't be a menu, and one
/// drawn by hand is missing from VoiceOver.
private struct BoatTitle: ViewModifier {
    @Environment(Session.self) private var session
    @Environment(Servers.self) private var servers
    @Environment(\.isNight) private var isNight
    @State private var isEditing = false
    /// A dashboard's own name, for every one but the first.
    let name: String?
    /// The name's field is there then, which a title would repeat.
    let isNaming: Bool

    func body(content: Content) -> some View {
        content
            .navigationTitle(isNaming ? "" : name ?? session.server.name)
            .toolbar {
                if servers.sessions.count > 1, !isNaming {
                    ToolbarItem(placement: .primaryAction) {
                        // A menu is drawn outside the Night colors, in white, so at night a sheet of ours does its job.
                        if isNight {
                            Button("Switch boats", systemImage: icon) { isEditing = true }
                        } else {
                            Menu("Switch boats", systemImage: icon) { ServerChoices { isEditing = true } }
                        }
                    }
                }
            }
            .sheet(isPresented: $isEditing) { NavigationStack { ServersView(isSheet: true) }.themed() }
            .onChange(of: servers.timesTouched) { isEditing = false }
    }

    private let icon = "arrow.left.arrow.right"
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
