import SignalKCore
import SignalKServer
import SwiftUI

/// A page that opens over another one, wherever a link to it is.
enum Step: Hashable {
    /// A place of the main menu, which on a phone opens over the dashboard.
    case place(Place)
    case app(WebApp)
    case data(DataStep)
    case plugins(PluginStep)
    case notification(NotificationStep)
    case settings(SettingsStep)

    /// Whether it shows the boat that is open, and nothing of the next one. A place shows whichever is open.
    var isOfBoat: Bool {
        switch self {
        case .app, .data, .plugins, .notification: true
        case .settings(let step): step.isOfBoat
        case .place: false
        }
    }

    /// The alarm it is about, by its id.
    var alarm: String? { if case .notification(.alarm(let id)) = self { id } else { nil } }

    /// Whether it closes for someone who is no admin.
    var isForAdmins: Bool {
        switch self {
        case .plugins, .place(.plugins): true
        case .settings(let step): step.isForAdmins
        default: false
        }
    }

    /// Whether it talks to the boat's address, or shows what only someone let in can see.
    private var needsBoat: Bool {
        switch self {
        case .app, .data, .plugins, .notification: true
        case .settings(let step): step.isForAdmins
        case .place: false
        }
    }

    /// Whether its changes are only on that page until they are saved.
    fileprivate var canHoldChanges: Bool {
        switch self {
        case .app(let app), .settings(.web(let app)), .plugins(.web(let app)): app.isWebUI
        case .settings(.form), .plugins(.form): true
        default: false
        }
    }

    fileprivate static func close(_ path: inout [Step], for state: Session.State) {
        switch state {
        // An open page would go on talking to whoever is at the address now.
        case .needsSignIn, .otherBoat, .certificate: path.removeAll(where: \.needsBoat)
        default: break
        }
    }
}

extension [Step] {
    /// Closes what can't stay open while the boat doesn't let anyone in, or may be another one.
    mutating func close(for state: Session.State) { Step.close(&self, for: state) }

    /// Goes to a place of the main menu. What is over it closes, unless that can hold changes nobody has saved. Then the place
    /// opens over it once more.
    mutating func go(to place: Place) {
        if let index = lastIndex(of: .place(place)), !self[(index + 1)...].contains(where: \.canHoldChanges) {
            removeSubrange((index + 1)...)
        } else {
            append(.place(place))
        }
    }
}

extension View {
    /// Lets every link on this page, and on the pages it leads to, open its page.
    func steps() -> some View { navigationDestination(for: Step.self, destination: StepPage.init) }
}

private struct StepPage: View {
    let step: Step
    @Environment(Session.self) private var session

    var body: some View {
        switch step {
        case .place(let place): PlacePage(place: place).id(session.id)
        case .app(let app): WebAppView(app: app)
        case .data(let step): DataPage(step: step).modifier(PhonePage())
        case .plugins(.plugin(let id)): PluginPage(id: id).modifier(PhonePage())
        case .plugins(.form(let name)): if let file = SettingsFile.all[name] { SettingsFormPage(file: file).modifier(PhonePage()) }
        case .plugins(.web(let app)): WebAppView(app: app)
        case .notification(let step):
            switch step {
            case .alarm(let id): AlarmPage(id: id).modifier(PhonePage(alarm: id))
            case .request(let request): RequestPage(request: request).modifier(PhonePage())
            case .notice(let notice): NoticePage(notice: notice).modifier(PhonePage())
            }
        case .settings(.web(let app)): WebAppView(app: app)
        case .settings(let step): step.page.modifier(PhonePage())
        }
    }
}

/// A place of the main menu that isn't a dashboard, as a phone opens it.
private struct PlacePage: View {
    let place: Place

    var body: some View {
        switch place {
        case .data: DataPage(step: .level("")).modifier(PhonePage())
        case .plugins: PluginsPage().navigationBarTitleDisplayMode(.inline).modifier(PhonePage())
        case .notifications: NotificationsPage().navigationBarTitleDisplayMode(.inline).modifier(PhonePage(hasBell: false, listsOwn: true))
        case .settings: SettingsPage().modifier(PhonePage())
        case .home, .dashboard: EmptyView()
        }
    }
}
