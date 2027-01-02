import SignalKCore
import SignalKServer
import SwiftUI

/// A page about one plugin, or that nothing is called that.
struct PluginFinder<Content: View>: View {
    @Environment(Session.self) private var session
    let id: String
    @ViewBuilder let content: (Plugin) -> Content

    var body: some View {
        Group {
            if let plugin = session.plugins.all.first(where: { $0.id == id }) {
                content(plugin)
            } else if session.plugins.isPending {
                ProgressView()
            } else {
                ContentUnavailableView { MessageLabel("Not found", systemImage: "questionmark.circle") }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
        .navigationBarTitleDisplayMode(.inline)
    }
}

/// A fact about a plugin: what it is at the leading end, and what it says at the trailing end.
private struct Fact<Value: View>: View {
    let label: String
    @ViewBuilder let value: Value

    var body: some View { LabeledContent { value.multilineTextAlignment(.trailing) } label: { Text(label) } }
}

extension Fact where Value == Text {
    init(_ label: String, _ words: String) { self.init(label: label) { Text(words) } }
}

/// The server answered from what it had saved, because it couldn't reach the store.
private struct SavedNotice: View {
    let saved: PluginDetail.Saved

    var body: some View {
        let when =
            switch saved {
            case .earlier: "earlier"
            case .on(let date): "on \(date.formatted(date: .long, time: .omitted))"
            }
        Section { Text("The plugin store can’t be reached. These details were saved \(when) and may be out of date.").foregroundStyle(.secondary) }
    }
}

/// The author's description of a plugin and the facts about it, as the web's About has them.
struct PluginAboutPage: View {
    @Environment(Session.self) private var session
    let id: String
    /// What the store says. Nothing while it is asked, and when it can't say.
    @State private var detail: PluginDetail?
    @State private var isAsking = true

    var body: some View {
        PluginFinder(id: id) { plugin in
            List {
                if plugin.installed == nil { PluginOffer(plugin: plugin, required: detail.map { $0.requires ?? plugin.requires }, isAsking: isAsking) }
                if let saved = detail?.saved { SavedNotice(saved: saved) }
                Section("About") {
                    let words = Text(plugin.about.isEmpty ? "No description" : plugin.about)
                    // The author's own page about it is a web page, with pictures and links this can't draw.
                    if detail?.readme != nil, let page = session.pluginsPage(plugin.address("about")) {
                        NavigationLink(value: page) { words }
                    } else if isAsking {
                        ProgressView()
                    } else {
                        words
                    }
                }
                Section("Details") { facts(plugin) }
                // An installed one has this on its own page. Not while the server is busy with it.
                if plugin.installed == nil, plugin.isListed, plugin.change?.step != .working {
                    Section { NavigationLink("Versions", value: PluginStep.versions(plugin.id)) }
                }
                let showsChecks = detail?.hasChecks == true
                if showsChecks || detail?.hasChanges == true {
                    Section {
                        if showsChecks {
                            NavigationLink(value: PluginStep.checks(plugin.id)) {
                                // Details that hold only the server's own reading say nothing about how the tests went.
                                if let starts = plugin.starts, let detail, detail.isTested || detail.tests != nil {
                                    Fact(label: "Checks") { tests(starts) }
                                } else {
                                    Text("Checks")
                                }
                            }
                        }
                        if detail?.hasChanges == true, let changes = session.pluginsPage(plugin.address("changes")) {
                            NavigationLink("What’s new", value: changes)
                        }
                    }
                }
                others("Required plugins", plugin.requires)
                others("Recommended plugins", plugin.recommends)
            }
            .navigationTitle(plugin.name)
        }
        .task(id: id) {
            isAsking = true
            detail = try? await session.pluginDetail(id)
            isAsking = false
        }
    }

    private func tests(_ starts: Bool) -> Text {
        starts ? Text("Installs and starts") : Text("Problems found").foregroundStyle(.wrong)
    }

    @ViewBuilder private func facts(_ plugin: Plugin) -> some View {
        // The list still knows how the registry's tests went when the details can't be loaded.
        if let starts = plugin.starts, detail?.hasChecks != true, !isAsking { Fact(label: "Checks") { tests(starts) } }
        if !plugin.author.isEmpty { Fact("Author", plugin.author) }
        if let updated = plugin.updated.flatMap({ date($0) ?? (try? Date($0, strategy: .iso8601)) }) {
            Fact("Updated", updated.formatted(date: .long, time: .omitted))
        }
        Fact("Version", plugin.installed?.version ?? plugin.version)
        if let newest = plugin.installed?.blockedUpdate { Fact("Newest version", "\(newest), but updates are disabled on this server") }
        if let kind = plugin.kind {
            let words = switch kind {
            case .plugin: "Plugin"
            case .app: "App"
            case .both: "Plugin with an app"
            }
            Fact("Type", words + (plugin.isWasm ? ", built as WebAssembly" : ""))
        }
        if !plugin.categories.isEmpty { Fact("Categories", plugin.categories.joined(separator: ", ")) }
        if let npm = plugin.npm.flatMap(URL.init) {
            Link(destination: npm) { LabeledContent { Text(plugin.id).multilineTextAlignment(.trailing).foregroundStyle(.tint) } label: { Text("Package").foregroundStyle(Color.primary) } }
        } else {
            Fact("Package", plugin.id)
        }
        if let website = (detail?.website ?? plugin.website).flatMap(URL.init), let host = website.host() {
            Link(destination: website) {
                LabeledContent { Text(host.replacingOccurrences(of: "www.", with: "")).foregroundStyle(.tint) } label: { Text("Website").foregroundStyle(Color.primary) }
            }
        }
    }

    /// Other plugins this one names. One the store doesn't know is only a name.
    @ViewBuilder private func others(_ title: String, _ ids: [String]) -> some View {
        if !ids.isEmpty {
            Section(title) {
                ForEach(ids, id: \.self) { id in
                    if let other = session.plugins.all.first(where: { $0.id == id }) {
                        let label = HStack(spacing: 12) {
                            PluginIcon(plugin: other)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(other.name)
                                if !other.line.isEmpty { Text(other.line).font(.subheadline).foregroundStyle(.secondary) }
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            if other.hasProblem { ProblemMark(plugin: other) }
                            if other.installed != nil { Text("Installed").foregroundStyle(.secondary) }
                        }
                        NavigationLink(value: PluginStep.plugin(other.id)) { label }
                    } else {
                        Text(id)
                    }
                }
            }
        }
    }
}

/// What automatic tests found out about a plugin.
struct PluginChecksPage: View {
    @Environment(Session.self) private var session
    let id: String
    @State private var detail: PluginDetail?
    @State private var problem: String?
    /// Counts each time someone asks again.
    @State private var asked = 0

    var body: some View {
        PluginFinder(id: id) { plugin in
            Group {
                if let detail {
                    if detail.hasChecks {
                        List {
                            if let saved = detail.saved { SavedNotice(saved: saved) }
                            if !detail.checks.isEmpty {
                                Section { ForEach(detail.checks) { check in CheckRow(result: check.result, title: check.title, line: check.line) } }
                            }
                            if let tests = detail.tests { AuthorsTests(tests: tests) }
                            if !detail.numbers.isEmpty {
                                Section("Statistics") {
                                    let numbers = detail.numbers
                                    if let count = numbers.downloadsPerWeek { Fact("Weekly downloads", count.formatted(.number.precision(.fractionLength(0)))) }
                                    if let count = numbers.stars { Fact("GitHub stars", count.formatted(.number.precision(.fractionLength(0)))) }
                                    if let count = numbers.contributors { Fact("Contributors", count.formatted(.number.precision(.fractionLength(0)))) }
                                    if let count = numbers.openIssues { Fact("Open issues", count.formatted(.number.precision(.fractionLength(0)))) }
                                }
                            }
                        }
                    } else {
                        ContentUnavailableView {
                            MessageLabel("No checks", systemImage: "checkmark.circle")
                        } description: {
                            Text("Nothing has tested \(plugin.name) automatically.")
                        }
                    }
                } else if let problem {
                    ContentUnavailableView {
                        MessageLabel("Couldn’t load the details", systemImage: "exclamationmark.triangle")
                    } description: {
                        Text(problem)
                    } actions: {
                        Button("Try again") { asked += 1 }
                    }
                } else {
                    ProgressView()
                }
            }
            .navigationTitle("Checks")
        }
        .task(id: "\(id) \(asked)") {
            (problem, detail) = (nil, nil)
            do { detail = try await session.pluginDetail(id) } catch { problem = (error as? ServerError)?.message ?? "Can’t reach the server." }
        }
    }
}

/// How a check or a test went, as a mark that says it to a screen reader too.
private struct Mark: View {
    let result: PluginDetail.Result

    var body: some View {
        let name =
            switch result {
            case .passed: "checkmark.circle"
            case .warning: "exclamationmark.circle"
            case .failed: "xmark.circle"
            case .unknown: "questionmark.circle"
            }
        Image(systemName: name)
            .foregroundStyle(result == .failed ? AnyShapeStyle(.wrong) : result == .passed ? AnyShapeStyle(.primary) : AnyShapeStyle(.secondary))
            .accessibilityLabel(result.rawValue)
    }
}

private struct CheckRow: View {
    let result: PluginDetail.Result
    let title: String
    let line: String

    var body: some View {
        HStack(spacing: 12) {
            Mark(result: result).font(.title3)
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                if !line.isEmpty { Text(line).font(.subheadline).foregroundStyle(.secondary) }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// The author's own tests, on each kind of computer Signal K runs on.
private struct AuthorsTests: View {
    let tests: PluginDetail.Tests

    var body: some View {
        Section("The author’s tests") {
            switch tests {
            case .running(let address):
                Text(words([("The tests", address.flatMap(URL.init)), (" of this version are still running.", nil)])).foregroundStyle(.secondary)
            case .none:
                Text("There are no results for this version from tests on different kinds of computer.").foregroundStyle(.secondary)
                if let address = URL(string: "https://demo.signalk.org/documentation/develop/plugins/publishing.html#ci-test-results-in-the-app-store") {
                    Link("How authors add them", destination: address)
                }
            case .ran(let run, let code, let at, let platforms):
                if platforms.isEmpty {
                    Text("The tests ran, but none of them reported a result.").foregroundStyle(.secondary)
                } else {
                    ForEach(platforms, id: \.name) { platform in
                        VStack(alignment: .leading, spacing: 6) {
                            Text(platform.name)
                            ForEach(Array(platform.jobs.enumerated()), id: \.offset) { _, job in
                                let label = HStack(spacing: 6) {
                                    Mark(result: job.result)
                                    Text(job.label + (job.result == .unknown ? ", \(job.outcome)" : ""))
                                }
                                .font(.subheadline)
                                if let address = job.address.flatMap(URL.init) { Link(destination: address) { label }.buttonStyle(.borderless) } else { label }
                            }
                        }
                    }
                }
                let on = at.map { " on \($0.formatted(date: .long, time: .omitted))" } ?? ""
                Text(words([("Run", run.flatMap(URL.init)), ("\(on), against ", nil), ("this code", code.flatMap(URL.init)), (".", nil)]))
                    .font(.subheadline).foregroundStyle(.secondary)
            }
        }
    }
}

/// Words of which some lead somewhere, when there is an address a browser opens.
private func words(_ parts: [(String, URL?)]) -> AttributedString {
    parts.reduce(into: AttributedString()) { all, part in
        var next = AttributedString(part.0)
        next.link = part.1
        all += next
    }
}

/// What the server logs about a plugin, as it happens, and what the plugin records.
struct PluginLogPage: View {
    @Environment(Session.self) private var session
    let id: String
    @State private var showsEverything = false
    /// Names this page to the session, which another window's log page shares.
    @State private var page = UUID()
    /// Whether the server's settings let plugins keep data logs. Nothing until it says, and a switch waits for that.
    @State private var allowsDataLogs: Bool?
    @Environment(\.scenePhase) private var scenePhase
    /// What is being changed.
    @State private var isSaving = false
    @State private var problem: String?

    var body: some View {
        PluginFinder(id: id) { plugin in
            let lines = showsEverything ? session.log : LogLine.about(plugin, in: session.log)
            List {
                Section {
                    Toggle("Show the whole server log", isOn: $showsEverything)
                    if let running = plugin.installed?.plugin {
                        Toggle(isOn: Binding { running.json["data"]?["enableDebug"] == true } set: { record(.debug($0), running) }) {
                            Text("Debug logging")
                            Text("Useful when reporting a problem")
                        }
                        .disabled(isSaving)
                        Toggle(isOn: Binding { allowsDataLogs != false && running.json["data"]?["enableLogging"] == true } set: { record(.dataLog($0), running) }) {
                            Text("Keep a data log")
                            Text(allowsDataLogs != false ? "Hourly files that can fill the disk" : "Disabled in Settings › Data logs")
                        }
                        .disabled(isSaving || allowsDataLogs != true)
                    }
                }
                Section {
                    if let refusal = session.logRefusal {
                        Text(refusal).foregroundStyle(.secondary)
                    } else if lines.isEmpty {
                        ContentUnavailableView {
                            Text("Nothing logged lately")
                        } description: {
                            Text("New messages appear here as they happen.")
                        }
                    } else {
                        LogLines(lines: lines)
                    }
                }
            }
            .navigationTitle("\(plugin.name) log")
            .notice("Couldn’t save", isPresented: Binding { problem != nil } set: { if !$0 { problem = nil } }, message: problem ?? "")
        }
        // The boat's own connection says when to begin again, as it does for the rest of what an admin sees.
        .task(id: "\(session.id) \(session.state == .open) \(session.link?.address ?? "") \(scenePhase == .background)") {
            guard session.state == .open, scenePhase != .background else { return }
            async let allowed = try? session.allowsDataLogs()
            async let reading: Void = session.keepLog(for: page)
            allowsDataLogs = await allowed
            await reading
        }
        .onDisappear { session.forgetLog(for: page) }
    }

    private func record(_ recording: Session.Recording, _ running: Plugin.Running) {
        isSaving = true
        Task {
            do { try await session.record(recording, plugin: running.id) } catch { problem = (error as? ServerError)?.message ?? "Can’t reach the server." }
            isSaving = false
        }
    }
}

/// Lines from the server log, following the newest unless someone has scrolled up to read.
private struct LogLines: View {
    let lines: [LogLine]
    @ScaledMetric private var height = 360.0

    var body: some View {
        ScrollView {
            LazyVStack(alignment: .leading, spacing: 4) {
                ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                    (Text(line.time + "  ").foregroundStyle(.secondary) + Text(line.text).foregroundStyle(line.isError ? AnyShapeStyle(.wrong) : AnyShapeStyle(.primary)))
                        .font(.caption.monospaced())
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .textSelection(.enabled)
                }
            }
        }
        .defaultScrollAnchor(.bottom)
        .frame(height: height)
    }
}
