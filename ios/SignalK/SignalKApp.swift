import SignalKCore
import SignalKServer
import SwiftUI

@main
struct SignalKApp: App {
    @State private var servers = Servers()
    @State private var alerts = Alerts()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            if let way = UserDefaults.standard.string(forKey: "tabTrial") { TabTrial(way: way) } else { MainView()
                .themed()
                .modifier(Alerting())
                .environment(servers)
                .environment(alerts) }
        }
        .onChange(of: phase, initial: true) {
            switch phase {
            case .active: BackgroundTime.end { servers.start() }
            // An alarm in the seconds after the phone is locked is still heard, and a quick look elsewhere doesn't
            // cost the connection.
            case .background: BackgroundTime.begin { servers.stop() }
            default: break
            }
        }
    }
}

/// The half minute the system gives an app that leaves the screen.
enum BackgroundTime {
    private static var task = UIBackgroundTaskIdentifier.invalid
    private static var ending: (() -> Void)?

    static func begin(_ atEnd: @escaping () -> Void) {
        #if DEBUG
        // The system doesn't end it while a UI test runs the app.
        if CommandLine.arguments.contains("-noBackgroundTime") { return atEnd() }
        #endif
        guard task == .invalid else { return }
        ending = atEnd
        task = UIApplication.shared.beginBackgroundTask { finish() }
        if task == .invalid { finish() }
    }

    static func end(_ then: () -> Void) {
        ending = nil
        finish()
        then()
    }

    private static func finish() {
        ending?()
        ending = nil
        if task != .invalid { UIApplication.shared.endBackgroundTask(task) }
        task = .invalid
    }
}
