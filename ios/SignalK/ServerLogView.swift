import SignalKCore
import SignalKServer
import SwiftUI

/// The server's words for what went wrong, or that it couldn't be asked.
private func reason(_ error: Error) -> String { (error as? ServerError)?.message ?? "Can’t reach the server." }

/// How long to wait before listening again once the server stops talking.
private let retry = Duration.seconds(2)

/// Something that went wrong, said over the page.
private struct Failure {
    let title: String
    var why = ""
}

/// What Signal K logs, as it happens. The log is the page, and what the web has above it is in the menu.
struct ServerLogView: View {
    @Environment(Session.self) private var session
    /// Each with a number, since two lines can be the same.
    @State private var lines: [(id: Int, line: ServerLog.Line)] = []
    @State private var count = 0
    /// Whether the server has said anything yet, so a log that is only on its way doesn't read as an empty one.
    @State private var hasHeard = false
    @State private var debug: ServerLog.Debug?
    /// Nothing until the server has said.
    @State private var logsRequests: Bool?
    @State private var isChanging = false
    @State private var isDebugOpen = false
    @State private var failure: Failure?

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 4) {
                ForEach(lines, id: \.id) { LogRow(line: $0.line) }
            }
            .padding(.horizontal)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        // Follows the newest, unless someone has scrolled up to read.
        .defaultScrollAnchor(.bottom)
        .overlay {
            if lines.isEmpty, hasHeard {
                ContentUnavailableView {
                    MessageLabel("Nothing logged lately", systemImage: "text.alignleft")
                } description: { Text("New messages appear here as they happen.") }
            }
        }
        .navigationTitle("Server log")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button { isDebugOpen = true } label: {
                        Text("Debug logging")
                        Text((debug ?? ServerLog.Debug(enabled: [], isRemembered: false)).line)
                    }
                    Toggle(isOn: Binding { logsRequests ?? true } set: { logRequests($0) }) {
                        Text("Log each request")
                        Text("From every page and app")
                    }
                    .disabled(logsRequests == nil || isChanging)
                    Button("Clear the log", systemImage: "trash", action: clear)
                } label: { Label("More", systemImage: "ellipsis") }
            }
        }
        .navigationDestination(isPresented: $isDebugOpen) { DebugLoggingView() }
        .notice(failure?.title ?? "", isPresented: Binding { failure != nil } set: { if !$0 { failure = nil } }, message: failure?.why ?? "")
        .task(id: session.link?.address) { await hear() }
        .task(id: session.link?.address) { logsRequests = try? await session.logsRequests() }
    }

    /// The server sends the lines it still has each time it is asked, so they start again with each connection. Until then
    /// the ones from before stay, to read while Signal K is away.
    private func hear() async {
        while !Task.isCancelled {
            try? await session.hearServerLog(lines: true) { event in
                switch event {
                case .line(let line):
                    count += 1
                    lines.append((count, line))
                    if lines.count > ServerLog.limit { lines.removeFirst(lines.count - ServerLog.limit) }
                case .cleared:
                    lines = []
                    hasHeard = true
                case .debug(let debug): self.debug = debug
                }
            }
            // Someone else may change what logs more while nothing is heard.
            debug = nil
            try? await Task.sleep(for: retry)
        }
    }

    private func logRequests(_ logs: Bool) {
        isChanging = true
        Task {
            do {
                try await session.logRequests(logs)
                logsRequests = logs
            } catch { failure = Failure(title: "Couldn’t change it", why: reason(error)) }
            isChanging = false
        }
    }

    private func clear() {
        Task {
            do { try await session.clearServerLog() } catch { failure = Failure(title: reason(error)) }
        }
    }
}

/// One line, after the time it was logged as the server wrote it.
private struct LogRow: View {
    let line: ServerLog.Line

    var body: some View {
        (Text(line.time).foregroundStyle(.secondary) + Text(line.time.isEmpty ? "" : " ") + Text(line.text))
            .font(.footnote.monospaced())
            .foregroundStyle(line.isError ? AnyShapeStyle(.wrong) : AnyShapeStyle(.primary))
            .textSelection(.enabled)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Which parts of Signal K log more, named the way the server names them.
struct DebugLoggingView: View {
    @Environment(Session.self) private var session
    @State private var known = Loading<[String]>.waiting
    @State private var debug: ServerLog.Debug?
    /// Counts what the server said, and each time it stopped being heard.
    @State private var heard = 0
    @State private var find = ""
    @State private var isChanging = false
    @State private var failure: Failure?

    var body: some View {
        List {
            // Someone searching is looking for a part.
            if find.isEmpty {
                Section { Toggle("Keep logging after a restart", isOn: Binding { debug?.isRemembered == true } set: { remember($0) }) }
            }
            if let known = known.value {
                Section {
                    ForEach((debug ?? ServerLog.Debug(enabled: [], isRemembered: false)).parts(known: known, matching: find), id: \.self) { part in
                        Toggle(isOn: Binding { debug?.enabled.contains(part) == true } set: { set(part, $0) }) {
                            Text(part).font(.subheadline.monospaced())
                        }
                    }
                }
            }
        }
        .disabled(debug == nil || isChanging)
        // Always there, as on the web: the list is long.
        .searchable(text: $find, placement: .navigationBarDrawer(displayMode: .always))
        .textInputAutocapitalization(.never)
        .autocorrectionDisabled()
        .overlay {
            switch known {
            case .waiting: ProgressView()
            case .failed(let why):
                ContentUnavailableView {
                    MessageLabel("Couldn’t load the parts of Signal K", systemImage: "exclamationmark.triangle")
                } description: { Text(why) } actions: { Button("Try again") { Task { await load() } } }
            case .loaded: EmptyView()
            }
        }
        .navigationTitle("Debug logging")
        .navigationBarTitleDisplayMode(.inline)
        .notice(failure?.title ?? "", isPresented: Binding { failure != nil } set: { if !$0 { failure = nil } }, message: failure?.why ?? "")
        .task(id: session.link?.address) { await load() }
        .task(id: session.link?.address) {
            while !Task.isCancelled {
                try? await session.hearServerLog(lines: false) {
                    guard case .debug(let debug) = $0 else { return }
                    self.debug = debug
                    heard += 1
                }
                // A change from a list that someone else has changed since would undo theirs.
                debug = nil
                heard += 1
                try? await Task.sleep(for: retry)
            }
        }
    }

    private func load() async {
        if known.value == nil { known = .waiting }
        do { known = .loaded(try await session.debugParts()) } catch {
            if !(error is CancellationError), known.value == nil { known = .failed(reason(error)) }
        }
    }

    /// Shows the change at once. The server's answer comes on its stream.
    private func change(to next: ServerLog.Debug, _ send: @escaping () async throws -> Void) {
        let before = debug
        let heardBefore = heard
        debug = next
        isChanging = true
        Task {
            do { try await send() } catch {
                // What the server said since is newer than what was here before, also when it is the same.
                if heard == heardBefore { debug = before }
                failure = Failure(title: "Couldn’t change it", why: reason(error))
            }
            isChanging = false
        }
    }

    private func remember(_ remembers: Bool) {
        guard var next = debug else { return }
        next.isRemembered = remembers
        change(to: next) { try await session.rememberDebug(remembers) }
    }

    private func set(_ part: String, _ isEnabled: Bool) {
        guard let debug else { return }
        let body = debug.body(setting: part, isEnabled)
        var next = debug
        next.enabled = isEnabled ? debug.enabled + [part] : debug.enabled.filter { $0 != part }
        change(to: next) { try await session.setDebug(body) }
    }
}
