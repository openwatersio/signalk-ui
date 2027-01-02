import SignalKCore
import SignalKServer
import SwiftUI

/// What Signal K itself needs an admin for. Each leads to the page for it: the app's own for plugins, and the web UI's
/// for the rest.
struct HousekeepingRows: View {
    @Environment(Session.self) private var session

    var body: some View {
        if let names = session.housekeeping.waitingForRestart { RestartRow(names: names) }
        ForEach(session.housekeeping.notices) { NoticeRow(notice: $0) }
    }
}

private struct NoticeRow: View {
    @Environment(Session.self) private var session
    let notice: Housekeeping.Notice

    var body: some View {
        if notice.canDismiss {
            NavigationLink(value: NotificationStep.notice(notice)) { label }
                .swipeActions(allowsFullSwipe: false) {
                    Button("Dismiss", systemImage: "xmark") { Task { try? await session.dismiss(notice) } }.tint(.gray)
                }
        } else if let step = notice.pluginStep {
            NavigationLink(value: step) { label }
        } else if let hasWebUI = session.hasWebUI {
            NavigationLink(value: notice.webPage(hasWebUI: hasWebUI)) { label }
        } else {
            // Until it is known which page has it, there is nothing to open.
            label
        }
    }

    private var label: some View {
        Label {
            VStack(alignment: .leading, spacing: 2) {
                Text(notice.title)
                if let line = notice.line { Text(line).font(.subheadline).foregroundStyle(.secondary) }
                if let problem = session.undismissed[notice.id] {
                    Text("Couldn’t dismiss it. \(problem)").font(.subheadline).foregroundStyle(.wrong)
                }
            }
        } icon: { Image(systemName: notice.systemImage).foregroundStyle(.tint) }
    }
}

/// A notice that can be dismissed, as an alarm has a page with its answers. It closes once the problem is gone, here or
/// anywhere. While the page it leads to is open, where the problem may be put right, it waits until someone is back.
struct NoticePage: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    let notice: Housekeeping.Notice
    @State private var isBusy = false
    /// Whether this is the page on screen, and not under the one it leads to.
    @State private var isShown = false

    var body: some View {
        // What it says can change while someone reads it.
        let now = current ?? notice
        CenteredPage {
            Image(systemName: now.systemImage).font(.system(size: 64)).foregroundStyle(.tint).accessibilityHidden(true)
            VStack(spacing: 8) {
                PageTitle(now.title)
                if let line = now.line { Text(line).foregroundStyle(.secondary) }
            }
            if let step = now.pluginStep {
                NavigationLink(value: step) { way("Plugins") }
            } else if let hasWebUI = session.hasWebUI {
                let page = now.webPage(hasWebUI: hasWebUI)
                NavigationLink(value: page) { way(page.name) }
            }
        }
        .safeAreaInset(edge: .bottom) {
            VStack(spacing: 12) {
                if !isBusy, let problem = session.undismissed[notice.id] {
                    Text("Couldn’t dismiss it. \(problem)").foregroundStyle(.wrong).multilineTextAlignment(.center)
                }
                Button {
                    isBusy = true
                    Task {
                        try? await session.dismiss(notice)
                        isBusy = false
                    }
                } label: { WideLabel("Dismiss", isBusy: isBusy) }.mainButton()
            }
            .controlSize(.large)
            .disabled(isBusy)
            .frame(maxWidth: 400)
            .padding(24)
        }
        // Its row is gone while the server is asked, and comes back when that fails.
        .onChange(of: !isBusy && current == nil, initial: true) { _, isOver in if isOver, isShown { dismiss() } }
        .onAppear {
            isShown = true
            if !isBusy, current == nil { dismiss() }
        }
        .onDisappear { isShown = false }
    }

    private var current: Housekeeping.Notice? { session.housekeeping.notices.first { $0.id == notice.id } }

    /// Named as the web's menu names the place it is in.
    private func way(_ name: String) -> some View {
        HStack(spacing: 6) {
            Text(name)
            Image(systemName: "chevron.right").imageScale(.small)
        }
    }
}

extension Housekeeping.Notice {
    fileprivate var systemImage: String {
        switch kind {
        case .installs, .failing: "puzzlepiece.extension"
        case .updates: "arrow.up.circle"
        case .history: "clock.arrow.circlepath"
        }
    }

    /// The app's own page for a notice about plugins.
    fileprivate var pluginStep: PluginStep? {
        switch plugins {
        case .updates: .updates
        case .plugin(let package): .plugin(package)
        case nil: nil
        }
    }

    /// Named as the web's menu names the place it is in.
    fileprivate func webPage(hasWebUI: Bool) -> WebApp {
        .page(page, named: page.hasPrefix("/plugins") ? "Plugins" : "Settings", hasWebUI: hasWebUI)
    }
}

/// One restart finishes any number of changes. It says how that goes, until Signal K is back.
struct RestartRow: View {
    @Environment(Session.self) private var session
    let names: String
    @State private var isAsking = false

    var body: some View {
        if let restart = session.serverRestart, restart.isUnderWay {
            label(restart.progress) { ProgressView() }
        } else if session.access?.isOpen == true {
            // Signal K refuses everyone while security is off.
            label("Restart Signal K yourself to finish") { icon }
        } else {
            Button { isAsking = true } label: { label("Restart Signal K to finish") { icon } }
                .disabled(!session.installsAsked.isEmpty)
                .askingToRestart($isAsking, session)
        }
    }

    private var icon: some View { Image(systemName: "arrow.clockwise").foregroundStyle(.tint) }

    private func label(_ title: String, icon: () -> some View) -> some View {
        Label {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).foregroundStyle(Color.primary)
                Text(names).font(.subheadline).foregroundStyle(Color.secondary)
            }
        } icon: { icon() }
    }
}

/// Restarts Signal K at any time, unless that would cut off something being installed.
struct RestartButton: View {
    @Environment(Session.self) private var session
    @State private var isAsking = false

    var body: some View {
        if let restart = session.serverRestart, restart.isUnderWay {
            HStack {
                Text(restart.progress)
                Spacer()
                ProgressView()
            }
        } else {
            Button("Restart Signal K") { isAsking = true }
                .disabled(session.link == nil || session.isInstalling)
                .askingToRestart($isAsking, session)
        }
    }
}

extension Restart {
    fileprivate var progress: String { self == .asking ? "Asking Signal K to restart…" : "Restarting Signal K…" }
}

extension View {
    fileprivate func askingToRestart(_ isAsking: Binding<Bool>, _ session: Session) -> some View {
        confirm(
            "Restart Signal K?", isPresented: isAsking,
            message: "Instruments, alarms and anything else that uses Signal K stop working until it’s back, usually in less than a minute.",
            action: "Restart", role: nil
        ) { Task { await session.restartServer() } }
    }

    /// What someone has to know when a restart doesn't go by itself.
    func restartDialogs(_ session: Session) -> some View {
        let said: (title: String, text: String)? =
            switch session.serverRestart {
            case .slow:
                (
                    "Restarting Signal K…",
                    "This is taking longer than usual. If nothing on your boat starts Signal K automatically, start it by hand."
                )
            case .refused:
                (
                    "Restart Signal K yourself",
                    "Signal K only restarts itself when security is enabled. Restart it the way you normally do."
                )
            case .failed(let why): ("Couldn’t restart Signal K", why)
            case .asking, .waiting, nil: nil
            }
        return notice(
            said?.title ?? "", isPresented: Binding { said != nil } set: { if !$0 { session.forgetRestart() } }, message: said?.text ?? "")
    }
}
