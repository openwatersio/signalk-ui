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
    @State private var windowHeight: CGFloat = 0
    @Environment(\.hasPhoto) private var hasPhoto

    var body: some View {
        BoatContent(hasContent: shown != nil || hasFailed) {
            if case .failed(let why) = session.home {
                ContentUnavailableView {
                    MessageLabel("Couldn’t load Home", systemImage: "exclamationmark.triangle")
                } description: { Text(why) } actions: {
                    Button("Try again") { Task { await session.loadHome() } }
                }
            } else if let search {
                found(search.trimmingCharacters(in: .whitespaces))
            } else if width == 0 {
                // What fits isn't known yet.
                Color.clear
            } else if let shown, !placed(shown).isEmpty {
                board(shown)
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
        .onGeometryChange(for: CGSize.self) { page in
            CGSize(width: page.size.width, height: page.size.height + page.safeAreaInsets.top + page.safeAreaInsets.bottom)
        } action: { (width, windowHeight) = ($0.width, $0.height) }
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
    private var shown: Dashboard? {
        guard let home = editing?.home ?? session.home.value else { return nil }
        let all = all
        let shown = all.first { $0.id == dashboard } ?? all.first
        if case .waiting = session.data, !home.isArranged || shown?.isWaiting == true { return nil }
        return shown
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

    /// Four on every phone, where the web has three on a narrow one. The largest text needs wider ones.
    private var columns: Int { textSize.isAccessibilitySize ? max(2, Int(width / (rowHeight * 0.9))) : 4 }

    /// The cells of a whole dashboard, where there is room for one. The largest text has none in them, so there it is a list, as on
    /// a phone.
    private var grid: DashboardGrid? { textSize.isAccessibilitySize ? nil : .fitting(width: width, height: windowHeight) }

    private func placed(_ shown: Dashboard) -> [Dashboard.Placed] { grid.map(shown.placed) ?? shown.listed(columns: columns) }

    private func board(_ shown: Dashboard) -> some View {
        let placed = placed(shown)
        let bottom = placed.map { $0.place.row + $0.place.height }.max() ?? 0
        let (across, down) = (grid?.columns ?? columns, max(grid?.rows ?? 0, bottom))
        let spacing: CGFloat = switch shown.spacing { case .none: 0; case .tight: 8; case .loose: 16 }
        let hasPane = placed.contains { if case .pane = $0.content { true } else { false } }
        // A whole dashboard fills the screen. One too short for rows that can be read scrolls. With a pane they can be shorter,
        // so a chart fits a short screen.
        let least = (hasPane ? 75 : 96) * rowHeight / 124
        let room = height - spacing - (hasPhoto ? PhotoCredit.height : 0)
        let row = grid == nil ? rowHeight + spacing : max(least, room / CGFloat(down))
        // Only what has a surface has lines around it.
        let places = placed.filter(\.hasSurface).map(\.place)
        return ScrollView {
            VStack(spacing: 0) {
                // One for all the tiles, which glass can't do for each by itself without drawing them one after the other.
                GlassEffectContainer(spacing: 0) {
                    Board(columns: across, rows: down, rowHeight: row, spacing: spacing) {
                        ForEach(placed) { each in
                            thing(each.content, isWhole: grid != nil)
                                // An app's icon has room around it even where widgets touch.
                                .padding(spacing == 0 && !each.hasSurface ? 8 : 0)
                                .buttonStyle(.plain).layoutValue(key: Board.Place.self, value: each.place)
                        }
                    }
                    .background {
                        if spacing == 0 {
                            Color.clear.modifier(Surface(shape: Together(places: places, columns: across, rows: down), isOn: hasPhoto))
                        }
                    }
                    .environment(\.isTouching, spacing == 0)
                }
                // Outside the container, whose glass would cover them.
                .overlay {
                    if spacing == 0 { Between(places: places, columns: across, rows: down).stroke(.line, lineWidth: 1).allowsHitTesting(false) }
                }
                .padding(spacing / 2)
                Spacer(minLength: 0)
                PhotoCredit()
            }
            .frame(minHeight: height)
        }
        // At the bottom of a dashboard too short to scroll.
        .onScrollGeometryChange(for: CGFloat.self, of: \.containerSize.height) { height = $1 }
        .refreshable { await refresh() }
    }

    /// How large an icon is at the usual text size, above a name this tall. It grows with the text, as the name does.
    private func iconSize(in height: CGFloat, name: CGFloat, _ sizes: ClosedRange<CGFloat>) -> CGFloat {
        min(max(height * 124 / rowHeight - name, sizes.lowerBound), sizes.upperBound)
    }

    @ViewBuilder private func thing(_ content: Dashboard.Placed.Content, isWhole: Bool) -> some View {
        switch content {
        case .item(let item): tile(item, isWhole: isWhole)
        case .pane(let app?, _):
            NavigationLink(value: Step.app(app)) {
                GeometryReader { room in
                    VStack(spacing: 12) {
                        // Smaller in a short pane, so there is room for two lines of the name. It is a new one when the pane is
                        // given another app, or the picture would stay.
                        AppIcon(app: app, size: iconSize(in: room.size.height - 12, name: 44, 48...96)).id(app)
                        Text(app.name).font(.headline).multilineTextAlignment(.center)
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                .padding()
                .modifier(Tile())
                .contentShape(.rect)
            }
        case .pane(nil, let name):
            ContentUnavailableView("\(name) isn’t here", systemImage: "puzzlepiece.extension", description: Text("It may have been disabled or uninstalled.").foregroundStyle(.quiet))
                .modifier(Tile())
        }
    }

    @ViewBuilder private func tile(_ item: Home.Item, isWhole: Bool) -> some View {
        switch item {
        case .app(let app):
            NavigationLink(value: Step.app(app)) {
                GeometryReader { room in
                    VStack(spacing: 4) {
                        // Smaller in a short cell, so there is room for two lines of the name.
                        AppIcon(app: app, size: iconSize(in: room.size.height - 4, name: 32, 20...60))
                        Text(app.name).font(.caption).multilineTextAlignment(.center).lineLimit(2).minimumScaleFactor(0.9).onPhoto()
                    }
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: isWhole ? .center : .top)
                }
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

private extension Dashboard.Placed {
    /// An app's icon has none, so it sits straight on the page.
    var hasSurface: Bool { if case .item(.app) = content { false } else { true } }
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
