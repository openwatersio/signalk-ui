import SignalKCore
import SignalKServer
import SwiftUI

/// The main menu on a phone: the dashboard that shows is in the middle of a row at the bottom, between a menu of the other
/// places and search. Those open over it, with Back.
struct PhoneView: View {
    let session: Session
    /// The dashboards, in order.
    let dashboards: [MenuPlace]
    @Binding var place: Place
    @Environment(Servers.self) private var servers
    @Environment(\.accessibilityReduceMotion) private var isStill
    @Environment(\.editing) @Binding private var editing: DashboardEditing?
    @State private var path: [Step] = []
    @State private var search = ""
    @State private var isSearching = false
    /// Whether the dashboard came from further on in the list, so it slides in from there.
    @State private var isForward = true

    private var places: [MenuPlace] { [.data] + (session.access?.isAdmin == true ? [.plugins] : []) + [.settings] }

    private var index: Int { editing?.index ?? dashboards.firstIndex { $0.place == place } ?? 0 }
    private var shown: MenuPlace { dashboards[index] }

    var body: some View {
        NavigationStack(path: $path) {
            ZStack {
                DashboardPage(dashboard: shown.dashboard, isFirst: index == 0, path: $path, search: isSearching ? search : nil, dashboards: dashboards) { show($0) }
                    // The first keeps its page while the boat's dashboards are read again, as after a sign-in.
                    .id("\(session.id) \(editing?.shown ?? shown.place.id)")
                    .transition(isStill ? .opacity : .push(from: isForward ? .trailing : .leading))
            }
            .modifier(DashboardTools(dashboard: shown.dashboard, isBesidePlaces: false))
            // The name takes the room of the bell while it is changed.
            .modifier(PhonePage(hasBell: editing == nil))
            // What Back says on the next page.
            .navigationTitle(shown.title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if editing == nil { ToolbarItem(placement: .topBarLeading) { BoatName() }.sharedBackgroundVisibility(.hidden) }
                // The dashboard's name is in the row at the bottom.
                ToolbarItem(placement: .principal) { Color.clear.frame(width: 1, height: 1).accessibilityHidden(true) }
                ToolbarItem(placement: .bottomBar) { OtherPlaces(places: places) { path.go(to: $0) }.tint(.primary).disabled(editing != nil) }
                ToolbarSpacer(.flexible, placement: .bottomBar)
                ToolbarItem(placement: .bottomBar) { Switcher(dashboards: dashboards, index: index, show: show) }
                ToolbarSpacer(.flexible, placement: .bottomBar)
                if editing == nil {
                    DefaultToolbarItem(kind: .search, placement: .bottomBar)
                } else {
                    // The system's own can't be turned off, and goes to the top without a place here.
                    ToolbarItem(placement: .bottomBar) { Button("Search", systemImage: "magnifyingglass") {}.disabled(true) }
                }
            }
            .modifier(Searching(isOn: editing == nil, text: $search, isPresented: $isSearching))
            // It stays put while one dashboard makes way for another.
            .modifier(PhotoBehind(isOn: !isSearching))
            .steps()
        }
        .environment(\.isPhone, true)
        .environment(\.places, places)
        .environment(\.place, Binding { path.lazy.compactMap { if case .place(let place) = $0 { place } else { nil } }.last ?? shown.place } set: { go(to: $0) })
        .onChange(of: session.state) { path.close(for: session.state) }
        .onChange(of: session.access?.isAdmin == false) { _, isNoAdmin in if isNoAdmin { path.removeAll(where: \.isForAdmins) } }
        .onChange(of: Arrival(boat: session.id, destination: servers.destination), initial: true) { before, now in
            if before.boat != now.boat { path.removeAll(where: \.isOfBoat) }
            arrive()
        }
        // An earlier version, or a tablet, can have been left at a place that isn't a dashboard.
        .onAppear {
            guard [.data, .plugins, .notifications, .settings].contains(place) else { return }
            go(to: place)
            place = .home
        }
    }

    /// Where someone was sent, and on which boat. Another boat closes the last one's pages first.
    private struct Arrival: Equatable {
        let boat: UUID
        let destination: Place?
    }

    private func arrive() {
        guard let destination = servers.destination else { return }
        servers.destination = nil
        isSearching = false
        go(to: destination)
        // The one someone touched, wherever they were.
        if destination == .notifications, let touched = servers.touched, touched.boat == session.id {
            path.append(.notification(.alarm(touched.id)))
            servers.touched = nil
        }
    }

    /// A dashboard is under every other place, which opens over it.
    private func go(to destination: Place) {
        switch destination {
        case .home, .dashboard:
            path = []
            place = destination
        case .data, .plugins, .notifications, .settings:
            // Someone else can have signed in since it was left there. Until the boat has said who may do what, the page waits for that.
            if session.access?.isAdmin == false, Step.place(destination).isForAdmins { return }
            path.go(to: destination)
        }
    }

    private func show(_ next: MenuPlace) {
        isForward = (dashboards.firstIndex { $0.id == next.id } ?? 0) >= index
        isSearching = false
        withAnimation(.snappy) {
            if let editing, let dashboard = next.dashboard { editing.shown = dashboard } else { place = next.place }
        }
    }
}

/// Search on a dashboard, which makes way while it is edited, since what it finds leads away from the changes.
struct Searching: ViewModifier {
    let isOn: Bool
    var prompt: String?
    @Binding var text: String
    @Binding var isPresented: Bool

    func body(content: Content) -> some View {
        if isOn { content.searchable(text: $text, isPresented: $isPresented, prompt: prompt.map { Text($0) }).searchToolbarBehavior(.minimize) } else { content }
    }
}

extension EnvironmentValues {
    /// Whether the main menu is a phone's.
    @Entry var isPhone = false
}

/// What every page of a phone has: the bell in the corner, and a line for an alarm or a boat that can't be reached.
struct PhonePage: ViewModifier {
    var hasBell = true
    /// Whether the page lists what the open boat raises, so only another boat's has a line there.
    var hasOwn = false
    /// The alarm the page is about, by its id.
    var alarm: String?
    /// An open app keeps its line above the keyboard by itself.
    var hasLine = true
    @Environment(Session.self) private var session
    @Environment(Servers.self) private var servers
    @Environment(\.isPhone) private var isPhone
    @Environment(\.place) @Binding private var place: Place

    func body(content: Content) -> some View {
        if isPhone {
            content
                .toolbar {
                    if hasBell {
                        ToolbarSpacer(.fixed, placement: .primaryAction)
                        ToolbarItem(placement: .primaryAction) {
                            Button("Notifications", systemImage: "bell") { place = .notifications }.badge(session.waitingCount).tint(.primary)
                        }
                    }
                }
                .safeAreaInset(edge: .bottom, spacing: 0) { if hasLine { line } }
        } else {
            content
        }
    }

    private var line: some View {
        TimelineView(.periodic(from: .now, by: 1)) { timeline in
            if let alarm = servers.alarm(isAppOpen: !hasOwn, besides: alarm) {
                AlarmLine(alarm: alarm.first, more: alarm.more).padding(.horizontal).padding(.bottom, 8)
            } else if session.isLost(at: timeline.date) {
                StatusLine(text: "Can’t reach Signal K. Trying again…", systemImage: "wifi.exclamationmark", color: .secondary)
                    .frame(minHeight: 44).glassEffect(.regular, in: .capsule).padding(.horizontal).padding(.bottom, 8)
            }
        }
    }
}

/// The boat's name, over what it is doing. With several boats, touching it switches.
private struct BoatName: View {
    @Environment(Session.self) private var session
    @Environment(Servers.self) private var servers
    @Environment(\.isNight) private var isNight
    @State private var isEditing = false

    var body: some View {
        Group {
            if servers.sessions.count < 2 {
                name(canSwitch: false)
            } else if isNight {
                // A menu is drawn outside the Night colors, in white, so at night a sheet of ours does its job.
                Button { isEditing = true } label: { name(canSwitch: true) }
            } else {
                Menu { ServerChoices { isEditing = true } } label: { name(canSwitch: true) }
            }
        }
        .tint(.primary)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .sheet(isPresented: $isEditing) { NavigationStack { ServersView(isSheet: true) }.themed() }
        .onChange(of: servers.timesTouched) { isEditing = false }
        // The boat someone chose or added there shows.
        .onChange(of: session.id) { isEditing = false }
    }

    private func name(canSwitch: Bool) -> some View {
        let doing = session.doing
        return VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 4) {
                Text(session.server.name).font(.headline).lineLimit(1)
                if canSwitch { Image(systemName: "chevron.down").font(.caption2.weight(.bold)).foregroundStyle(.quiet) }
            }
            if let doing { Text(doing).font(.caption.monospacedDigit()).foregroundStyle(.quiet).lineLimit(1) }
        }
        .onPhoto()
        .frame(minHeight: 44)
        .contentShape(.rect)
        .accessibilityElement()
        .accessibilityLabel(session.server.name)
        .accessibilityValue(doing ?? "")
        .accessibilityHint(canSwitch ? "Switch boats" : "")
        .accessibilityIdentifier(canSwitch ? "Switch boats" : "Boat")
    }
}

/// The places that aren't dashboards.
private struct OtherPlaces: View {
    let places: [MenuPlace]
    let go: (Place) -> Void
    @Environment(Servers.self) private var servers
    @Environment(\.isNight) private var isNight
    @State private var isOpen = false

    var body: some View {
        if isNight {
            Button("Menu", systemImage: icon) { isOpen = true }
                .onChange(of: servers.timesTouched) { isOpen = false }
                .popover(isPresented: $isOpen) {
                    PlaceList(places: places) { place in
                        isOpen = false
                        go(place.place)
                    }
                }
        } else {
            Menu("Menu", systemImage: icon) {
                ForEach(places) { place in Button { go(place.place) } label: { place.label } }
            }
            .menuOrder(.fixed)
        }
    }

    private let icon = "line.3.horizontal"
}

/// The dashboard that shows. A swipe goes to the next one, and a touch lists them all.
private struct Switcher: View {
    let dashboards: [MenuPlace]
    let index: Int
    let show: (MenuPlace) -> Void
    @Environment(Servers.self) private var servers
    @Environment(\.editing) @Binding private var editing: DashboardEditing?
    @State private var isListed = false
    /// How far it has been pulled. It falls back by itself when the system takes the touch away.
    @GestureState private var pull = CGFloat.zero

    var body: some View {
        // While editing, the list is where another is added.
        let shown = dashboards[index], isAlone = dashboards.count == 1 && editing == nil
        let isOn = !isAlone && editing?.isSaving != true
        HStack(spacing: 8) {
            shown.label.labelStyle(.titleAndIcon).lineLimit(1)
            if !isAlone { Image(systemName: "chevron.up.chevron.down").font(.caption2).foregroundStyle(.secondary) }
        }
        .font(.body.weight(.semibold))
        .offset(x: pull)
        .frame(width: 200, height: 44)
        .clipShape(.capsule)
        .contentShape(.capsule)
        .animation(.snappy, value: pull == 0)
        // One gesture for both, so a touch never waits to see whether it becomes a swipe.
        .gesture(
            DragGesture(minimumDistance: 0)
                .updating($pull) { drag, pull, _ in
                    guard Self.isSwipe(drag) else { return }
                    // At either end it gives a little, which says there is no more.
                    pull = drag.translation.width * (next(drag.translation.width) == nil ? 0.2 : 0.8)
                }
                .onEnded { drag in
                    if !Self.isSwipe(drag) {
                        isListed = true
                    } else if abs(drag.predictedEndTranslation.width) > 60, let next = next(drag.translation.width) {
                        show(next)
                    }
                },
            isEnabled: isOn
        )
        .accessibilityElement(children: .ignore)
        .accessibilityAddTraits(isAlone ? [] : .isButton)
        .accessibilityAction { if isOn { isListed = true } }
        // The system keeps the row as tall as it is, so larger text would be cut off.
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .accessibilityShowsLargeContentViewer { shown.label }
        .onChange(of: servers.timesTouched) { isListed = false }
        .onChange(of: editing == nil) { isListed = false }
        .accessibilityLabel(shown.title)
        .accessibilityIdentifier("Dashboard")
        .accessibilityAdjustableAction { way in if isOn, let next = next(way == .increment ? -1 : 1) { show(next) } }
        .sensoryFeedback(.selection, trigger: shown.id)
        .popover(isPresented: $isListed) {
            PlaceList(places: dashboards, shown: shown, editing: editing) { place in
                isListed = editing != nil
                show(place)
            } add: {
                isListed = false
                withAnimation(.snappy) { editing?.add() }
            }
        }
    }

    private static func isSwipe(_ drag: DragGesture.Value) -> Bool { max(abs(drag.translation.width), abs(drag.translation.height)) > 12 }

    /// The one that a swipe this way leads to.
    private func next(_ way: CGFloat) -> MenuPlace? {
        let next = index + (way < 0 ? 1 : -1)
        return dashboards.indices.contains(next) ? dashboards[next] : nil
    }
}

private struct PlaceList: View {
    let places: [MenuPlace]
    var shown: MenuPlace?
    /// The dashboards while they are changed, when each has a handle and another can be added.
    var editing: DashboardEditing?
    let choose: (MenuPlace) -> Void
    var add: () -> Void = {}
    @ScaledMetric private var rowHeight = 48

    var body: some View {
        ScrollViewReader { scroll in
            List {
                // The first one's place is its own whichever it is, so what moves is known by its id.
                ForEach(places, id: \.key) { place in
                    Button { choose(place) } label: {
                        HStack {
                            place.label
                            Spacer()
                            if place.id == shown?.id { Image(systemName: "checkmark").fontWeight(.semibold) }
                        }
                        .contentShape(.rect)
                    }
                    .accessibilityAddTraits(place.id == shown?.id ? .isSelected : [])
                    .deleteDisabled(true)
                    .listRowBackground(Color.clear)
                    .listRowSeparator(place.id == places.last?.id && editing == nil ? .hidden : .automatic, edges: .bottom)
                }
                .onMove(perform: editing.map { editing in { from, to in if let from = from.first { editing.move(from: from, before: to) } } })
                if editing != nil {
                    Button("Add a dashboard", systemImage: "plus", action: add)
                        .listRowBackground(Color.clear)
                        .listRowSeparator(.hidden, edges: .bottom)
                }
            }
            .environment(\.editMode, .constant(editing == nil ? .inactive : .active))
            .onAppear { if let shown { scroll.scrollTo(shown.key) } }
        }
        .tint(.primary)
        .listStyle(.plain)
        .scrollContentBackground(.hidden)
        .scrollBounceBehavior(.basedOnSize)
        .environment(\.defaultMinListRowHeight, rowHeight)
        .frame(width: 290, height: min(CGFloat(places.count + (editing == nil ? 0 : 1)) * (rowHeight + 4) + 8, 480))
        .themed()
        .presentationCompactAdaptation(.popover)
    }
}
