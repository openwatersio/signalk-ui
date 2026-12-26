import SignalKCore
import SignalKServer
import SwiftUI

/// What Signal K itself needs an admin for. Each leads to the web UI's page for it.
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
    @State private var problem: String?

    var body: some View {
        // Until it is known which page has it, there is nothing to open.
        if let page = session.hasWebUI.map({ notice.webPage(hasWebUI: $0) }) {
            NavigationLink(value: page) { label }.swipeActions(allowsFullSwipe: false) { dismiss }
        } else {
            label.swipeActions(allowsFullSwipe: false) { dismiss }
        }
    }

    private var label: some View {
        Label {
            VStack(alignment: .leading, spacing: 2) {
                Text(notice.title)
                if let line = notice.line { Text(line).font(.subheadline).foregroundStyle(.secondary) }
                if let problem { Text("Couldn’t dismiss it. \(problem)").font(.subheadline).foregroundStyle(.wrong) }
            }
        } icon: { Image(systemName: notice.systemImage).foregroundStyle(.tint) }
    }

    @ViewBuilder private var dismiss: some View {
        if notice.canDismiss {
            Button("Dismiss", systemImage: "xmark") {
                problem = nil
                Task {
                    do { try await session.dismiss(notice) } catch {
                        problem = (error as? ServerError)?.message ?? "Can’t reach the server."
                    }
                }
            }
            .tint(.gray)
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

    /// Named as the web's menu names the place it is in.
    fileprivate func webPage(hasWebUI: Bool) -> WebApp {
        .page(page, named: page.hasPrefix("/plugins") ? "Plugins" : "Settings", hasWebUI: hasWebUI)
    }
}

/// One restart finishes any number of changes. It says how that goes, until Signal K is back.
private struct RestartRow: View {
    @Environment(Session.self) private var session
    let names: String
    @State private var isAsking = false

    var body: some View {
        if session.serverRestart?.isUnderWay == true {
            label(session.serverRestart == .asking ? "Asking Signal K to restart…" : "Restarting Signal K…") { ProgressView() }
        } else if session.access?.isOpen == true {
            // Signal K refuses everyone while security is off.
            label("Restart Signal K yourself to finish") { icon }
        } else {
            Button { isAsking = true } label: { label("Restart Signal K to finish") { icon } }
                .confirm(
                    "Restart Signal K?", isPresented: $isAsking,
                    message: "Instruments, alarms and anything else that uses Signal K stop working until it’s back, usually in less than a minute.",
                    action: "Restart", role: nil
                ) { Task { await session.restartServer() } }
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

extension View {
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
