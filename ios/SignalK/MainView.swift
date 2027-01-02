import SignalKCore
import SignalKServer
import SwiftUI

/// A place in the main menu: one of the dashboards, or one of the places after them.
enum Place: Hashable, RawRepresentable, Identifiable {
    /// The first dashboard, whichever it is: someone can move another above the one they began with.
    case home
    /// Another dashboard, by its id.
    case dashboard(String)
    case data, plugins, notifications, settings

    init?(rawValue: String) {
        switch rawValue {
        case "data": self = .data
        case "plugins": self = .plugins
        case "notifications": self = .notifications
        case "settings": self = .settings
        case let other where other.hasPrefix("dashboard "): self = .dashboard(String(other.dropFirst(10)))
        default: self = .home
        }
    }

    var rawValue: String {
        switch self {
        case .home: "home"
        case .dashboard(let id): "dashboard \(id)"
        case .data: "data"
        case .plugins: "plugins"
        case .notifications: "notifications"
        case .settings: "settings"
        }
    }

    var id: String { rawValue }
}

/// A place as the menu shows it.
struct MenuPlace: Identifiable {
    let place: Place
    let title: String
    let icon: Icon
    /// The dashboard's id, where the place is one.
    var dashboard: String?

    var id: String { place.id }
    /// The same for a dashboard wherever it is moved.
    var key: String { dashboard ?? place.id }

    enum Icon {
        case system(String)
        /// One of ours, where the system has no symbol.
        case drawn(String)

        var image: Image {
            switch self {
            case .system(let name): Image(systemName: name)
            case .drawn(let name): Image(name)
            }
        }
    }

    @ViewBuilder var label: some View {
        switch icon {
        case .system(let name): Label(title, systemImage: name)
        case .drawn(let name): Label(title, image: name)
        }
    }

    static let data = MenuPlace(place: .data, title: "Data", icon: .system("cylinder.split.1x2"))
    static let plugins = MenuPlace(place: .plugins, title: "Plugins", icon: .system("puzzlepiece.extension"))
    static let notifications = MenuPlace(place: .notifications, title: "Notifications", icon: .system("bell"))
    static let settings = MenuPlace(place: .settings, title: "Settings", icon: .system("gearshape"))

    init(place: Place, title: String, icon: Icon) {
        self.place = place
        self.title = title
        self.icon = icon
    }

    init(_ dashboard: Dashboard, isFirst: Bool) {
        self.init(place: isFirst ? .home : .dashboard(dashboard.id), title: dashboard.name, icon: Self.icon(dashboard.icon))
        self.dashboard = dashboard.id
    }

    /// The system's symbol for each icon a dashboard can have on the web, by meaning. It has no anchor.
    static func icon(_ name: String?) -> Icon {
        switch name {
        case "home": .system("house")
        case "sailboat": .system("sailboat")
        case "wind": .system("wind")
        case "compass": .system("location.north.line")
        case "map": .system("map")
        case "anchor": .drawn("DashboardAnchor")
        case "gauge": .system("gauge.with.needle")
        case "battery": .system("battery.50percent")
        case "droplet": .system("drop")
        case "engine": .system("engine.combustion")
        case "thermometer": .system("thermometer.medium")
        case "cloud": .system("cloud")
        case "lightbulb": .system("lightbulb")
        case "fish": .system("fish")
        case "wrench": .system("wrench")
        case "star": .system("star")
        default: .system("square.grid.2x2")
        }
    }

    /// What each icon is called where it is chosen.
    static let iconNames = [
        "home": "House", "sailboat": "Sailboat", "wind": "Wind", "compass": "Compass", "map": "Map", "anchor": "Anchor", "gauge": "Gauge",
        "battery": "Battery", "droplet": "Drop", "engine": "Engine", "thermometer": "Thermometer", "cloud": "Cloud", "lightbulb": "Light",
        "fish": "Fish", "wrench": "Wrench", "star": "Star",
    ]

    /// The menu in order: the dashboards, then Data, Plugins for an admin, Notifications and Settings. Until Home is known
    /// there is one dashboard.
    static func all(_ dashboards: [Dashboard], isAdmin: Bool) -> [MenuPlace] {
        places(dashboards) + [data] + (isAdmin ? [plugins] : []) + [notifications, settings]
    }

    static func places(_ dashboards: [Dashboard]) -> [MenuPlace] {
        dashboards.isEmpty ? [MenuPlace(place: .home, title: "Home", icon: .system("house"))]
            : dashboards.enumerated().map { MenuPlace($1, isFirst: $0 == 0) }
    }

    /// The order the tabs are in where the window is narrow, whose bar shows the first four of more than five and keeps the rest behind More.
    /// Notifications is the fourth there, since an alarm has to be in sight.
    static func inNarrowBar(_ places: [MenuPlace]) -> [MenuPlace] {
        let before = places.filter { $0.place != .notifications && $0.place != .settings }
        let shown = MainMenu.countInBar(before.count)
        guard shown < before.count else { return places }
        return before.prefix(shown) + [notifications] + before.dropFirst(shown) + [settings]
    }
}

/// Under the system's More page a place gets a second bar above its own, with Back to the list. The More tab leads there
/// already, so only the list keeps that bar.
private struct OneBarUnderMore: UIViewControllerRepresentable {
    func makeUIViewController(context: Context) -> Finder { Finder() }
    func updateUIViewController(_ finder: Finder, context: Context) {}

    final class Finder: UIViewController, UINavigationControllerDelegate {
        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            // The tabs are a child of the page this is behind.
            let tabs = sequence(first: parent, next: { $0?.parent }).compactMap { $0 }.flatMap(\.children).compactMap { $0 as? UITabBarController }.first
            guard let more = tabs?.moreNavigationController, more.delegate == nil else { return }
            more.delegate = self
        }

        func navigationController(_ more: UINavigationController, willShow page: UIViewController, animated: Bool) {
            more.setNavigationBarHidden(page !== more.viewControllers.first, animated: animated)
        }
    }
}

/// The main menu: a row at the bottom of a phone, and a bar or a sidebar on a tablet. Until a boat is open there is only one thing
/// to do, so it's the whole screen.
struct MainView: View {
    @Environment(Servers.self) private var servers
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.horizontalSizeClass) private var sizeClass
    @SceneStorage("place") private var place = Place.home
    @State private var joining: Joining?
    /// The boat someone is getting into. An alert can open another, which nobody asked to get into.
    @State private var joiningBoat: UUID?
    /// The web apps on the screen. Each has a line for alarms of its own.
    @State private var openApps: Set<UUID> = []
    @State private var editing: DashboardEditing?
    @State private var editingProblem: EditingProblem?
    /// Where someone was going when they were asked about the changes they would lose.
    @State private var leaving: Place?

    var body: some View {
        if let session = servers.open {
            let joining = Binding {
                joiningBoat == session.id ? joining : nil
            } set: {
                joining = $0
                joiningBoat = session.id
            }
            Group {
                if UIDevice.current.userInterfaceIdiom == .phone {
                    PhoneView(session: session, dashboards: MenuPlace.places(dashboards(session)), place: $place)
                } else {
                    menu(session)
                }
            }
                // The badge counts it on every page. The boat's own connection says when to begin again.
                .task(id: "\(session.id) \(session.state == .open) \(session.link?.address ?? "") \(scenePhase == .background)") {
                    if session.state == .open, scenePhase != .background { await session.keepHousekeeping() }
                }
                // What the boat has decides which dashboards there are until someone arranges them, and the menu is on every page.
                .task(id: "\(session.id) \(session.needsDataForDashboards)") { if session.needsDataForDashboards { await session.readData() } }
                .restartDialogs(session)
                .environment(session)
                .sheet(item: joining, onDismiss: session.forgetRefusal) { way in
                    NavigationStack {
                        if way == .password {
                            SignInView(session: session)
                        } else {
                            JoinView(session: session, asksAtOnce: way == .request) { joining.wrappedValue = nil }
                        }
                    }
                    .id(session.id)
                    .themed()
                }
                .environment(\.joining, joining)
                .environment(\.openApps, $openApps)
                .environment(\.editing, $editing)
                .environment(\.editingProblem, $editingProblem)
                .notice(
                    editingProblem?.title ?? "", isPresented: Binding { editingProblem != nil } set: { if !$0 { editingProblem = nil } },
                    message: editingProblem?.why ?? "")
                // Coming back to the first boat later would open it again, and ask again.
                .onChange(of: session.id) {
                    self.joining = nil
                    (editing, editingProblem) = (nil, nil)
                }
                // What one person was changing isn't the next one's.
                .onChange(of: session.access?.name) { (editing, editingProblem) = (nil, nil) }
                .onChange(of: servers.timesTouched) { self.joining = nil }
        } else {
            AddServerView(isFirst: true)
        }
    }

    /// With the changes, while someone makes any. What is on them doesn't matter to the menu.
    private func dashboards(_ session: Session) -> [Dashboard] { editing?.home?.dashboards(nil) ?? session.dashboards }

    private func menu(_ session: Session) -> some View {
        let places = MenuPlace.all(dashboards(session), isAdmin: session.access?.isAdmin == true)
        // A dashboard that is gone, another boat's, or the first one now, opens the first one.
        let shown = Binding {
            // An alarm can be looked at meanwhile, and the changes are there to come back to.
            if let editing, places.first(where: { $0.place == place })?.dashboard != nil { return places[editing.index].place }
            return places.contains { $0.place == place } ? place : .home
        } set: { next in
            guard let editing else { return place = next }
            // Another dashboard takes the changes along.
            if let dashboard = places.first(where: { $0.place == next })?.dashboard {
                editing.shown = dashboard
                return place = .home
            }
            if editing.isChanged { return leaving = next }
            self.editing = nil
            place = next
        }
        return TabView(selection: shown) {
            // A narrow window has the bar a phone would.
            ForEach(sizeClass == .compact ? MenuPlace.inNarrowBar(places) : places) { each in
                Tab(value: each.place) {
                    switch each.place {
                    case .home, .dashboard:
                        // The first keeps its page while the boat's dashboards are read again, as after a sign-in, with what is open on it.
                        HomeView(dashboard: each.dashboard, isFirst: each.place == .home).id("\(session.id) \(each.place.id)")
                    case .data: DataView().id(session.id)
                    case .plugins: PluginsView().id(session.id)
                    case .notifications: NotificationsView().id(session.id)
                    case .settings: SettingsView()
                    }
                } label: {
                    each.label
                }
                .badge(each.place == .notifications ? session.waitingCount : 0)
            }
        }
        .background(OneBarUnderMore())
        .environment(\.places, places)
        .environment(\.place, shown)
        .tabViewStyle(.sidebarAdaptable)
        .modifier(StatusAccessory(session: session, isAppOpen: !openApps.isEmpty))
        .onChange(of: servers.destination, initial: true) {
            guard let destination = servers.destination else { return }
            place = destination
            servers.destination = nil
        }
        .confirm(
            "Leave without saving?", isPresented: Binding { leaving != nil } set: { if !$0 { leaving = nil } },
            message: "Your changes to the dashboards will be lost.", action: "Leave", cancel: "Keep editing"
        ) {
            editing = nil
            if let leaving { place = leaving }
            leaving = nil
        }
    }
}

extension EnvironmentValues {
    /// The way into the boat that is open, while someone is taking it.
    @Entry var joining: Binding<Joining?> = .constant(nil)
    @Entry var openApps: Binding<Set<UUID>> = .constant([])
    @Entry var place: Binding<Place> = .constant(.home)
    /// The main menu, in order.
    @Entry var places: [MenuPlace] = []
}

/// The one line that matters wherever you are, in the system's own place for it: an alarm on another boat, or that this
/// one can't be reached.
private struct StatusAccessory: ViewModifier {
    let session: Session
    let isAppOpen: Bool
    @Environment(Servers.self) private var servers

    func body(content: Content) -> some View {
        TimelineView(.periodic(from: .now, by: 1)) { timeline in
            let isLost = session.isLost(at: timeline.date)
            let elsewhere = servers.alarm(isAppOpen: false)
            content.tabViewBottomAccessory(isEnabled: !isAppOpen && (elsewhere != nil || isLost)) {
                Group {
                    if let elsewhere {
                        AlarmLine(alarm: elsewhere.first, more: elsewhere.more)
                    } else if isLost {
                        StatusLine(text: "Can’t reach Signal K. Trying again…", systemImage: "wifi.exclamationmark", color: .secondary)
                    }
                }
                // The system keeps this as tall as it is, so larger text would be cut off.
                .dynamicTypeSize(...DynamicTypeSize.xxLarge)
            }
        }
    }
}

/// The most urgent alarm in one line, with the boat it's on and how many more there are. Touching it goes there.
struct AlarmLine: View {
    let alarm: Servers.Alarm
    let more: Int
    @Environment(Servers.self) private var servers
    @Environment(\.isPhone) private var isPhone

    var body: some View {
        // A phone has no slot of the system's for it, and there it is red all over.
        if isPhone { line.foregroundStyle(.white).glassEffect(.regular.tint(.red).interactive(), in: .capsule) } else { line }
    }

    @ViewBuilder private var line: some View {
        let text = "\(alarm.session.server.name): \(alarm.session.title(of: alarm.notification))"
        HStack(spacing: 0) {
            Button { servers.open(alarm.session, showing: alarm.notification.id) } label: {
                StatusLine(text: text, more: more, systemImage: alarm.notification.level.systemImage, color: isPhone ? .white : .red)
                    .frame(minHeight: isPhone ? 44 : nil)
            }
            .accessibilityLabel(more > 0 ? "\(text), and \(more) more" : text)
            .accessibilityShowsLargeContentViewer { Label(text, systemImage: alarm.notification.level.systemImage) }
            // One at a time, so an alarm that hasn't been read isn't closed with the one that has.
            Button { alarm.session.close(alarm.notification) } label: {
                Image(systemName: "xmark").foregroundStyle(isPhone ? .primary : .secondary).frame(minWidth: 44, minHeight: 44).contentShape(.rect)
            }
            .accessibilityLabel("Close")
        }
        .buttonStyle(.plain)
    }
}

struct StatusLine: View {
    let text: String
    var more = 0
    let systemImage: String
    let color: Color
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        Label {
            let layout = size.isAccessibilitySize ? AnyLayout(VStackLayout(alignment: .leading)) : AnyLayout(HStackLayout())
            layout {
                Text(text).lineLimit(2).minimumScaleFactor(0.8)
                if more > 0 { Text("and \(more) more").foregroundStyle(.secondary).fixedSize() }
            }
        } icon: { Image(systemName: systemImage).foregroundStyle(color) }
            .font(.subheadline.weight(.medium))
            .padding(.horizontal)
            .frame(maxWidth: .infinity, alignment: .leading)
            .contentShape(.rect)
    }
}

/// What a page shows in place of the boat's own content, until there is some.
struct BoatContent<Content: View>: View {
    @Environment(Session.self) private var session
    @Environment(\.joining) @Binding private var joining
    let hasContent: Bool
    @ViewBuilder let content: Content

    var body: some View {
        switch session.state {
        case .needsSignIn:
            ContentUnavailableView {
                MessageLabel(session.isSignedOut ? "Your access ended" : "Connect to \(session.server.name)", systemImage: "person.badge.key")
            } description: {
                if session.server.asked != nil {
                    Text("Waiting for approval")
                } else if let refusal = session.refusal {
                    Text(refusal.text)
                }
            } actions: {
                if session.server.asked != nil {
                    Button("See the request") { joining = .status }.mainButton()
                } else if session.access?.canAsk == true {
                    VStack(spacing: 12) {
                        Button { joining = .request } label: { WideLabel("Request access") }
                        Button { joining = .password } label: { WideLabel("Sign in with a password") }
                    }
                    .mainButton()
                    .controlSize(.large)
                } else {
                    Button("Sign in with a password") { joining = .password }.mainButton()
                }
            }
        case .otherBoat:
            ContentUnavailableView {
                MessageLabel("This isn’t \(session.server.name)", systemImage: "sailboat")
            } description: { Text("Another boat answered at this address, so your sign-in wasn’t sent.") }
        case .certificate(let certificate, let address, let isChanged):
            CertificateView(certificate: certificate, isChanged: isChanged) { session.trust(certificate, at: address) }
        default:
            if hasContent {
                content
            } else {
                TimelineView(.periodic(from: .now, by: 1)) { timeline in
                    if session.isLost(at: timeline.date) {
                        ContentUnavailableView {
                            MessageLabel("Can’t reach \(session.server.name)", systemImage: "wifi.exclamationmark")
                        } description: { Text("Check that this device is on the boat’s network.") }
                    } else {
                        ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
                    }
                }
            }
        }
    }
}

struct CertificateView: View {
    let certificate: Certificate
    let isChanged: Bool
    let trust: () -> Void

    var body: some View {
        ContentUnavailableView {
            MessageLabel(isChanged ? "The certificate changed" : "Is this your boat?", systemImage: "lock.trianglebadge.exclamationmark")
        } description: {
            Text(
                isChanged
                    ? "It may have been renewed, or this may be another server. Your sign-in wasn’t sent, and if you trust this one you sign in to it again."
                    : "This server made its own certificate, so nobody else vouches for it. If you trust this network, the app remembers the certificate and refuses any other.")
            Text(certificate.name)
            Text(certificate.readable).font(.caption.monospaced())
        } actions: {
            Button("Trust certificate", action: trust).buttonStyle(.bordered)
        }
    }
}

extension UrgentLevel {
    /// Each level has its own shape as well as a color, so they can be told apart at night and without color.
    var systemImage: String {
        switch self {
        case .alert: "info.circle"
        case .warn: "exclamationmark.triangle"
        case .alarm: "exclamationmark.octagon"
        case .emergency: "light.beacon.max"
        }
    }

    var color: Color {
        switch self {
        case .alert: .accentColor
        case .warn: .orange
        case .alarm, .emergency: .red
        }
    }
}
