import SignalKCore
import SignalKServer
import SwiftUI

enum DataStep: Hashable {
    case level(String)
    case value(String)
}

/// The boat's data, one level of its paths at a time: electrical, then batteries, then house, then a value.
struct DataView: View {
    @State private var path: [DataStep] = []

    var body: some View {
        NavigationStack(path: $path) {
            LevelView(path: "").navigationDestination(for: DataStep.self, destination: DataPage.init)
        }
    }
}

struct DataPage: View {
    let step: DataStep

    var body: some View {
        switch step {
        case .level(let path): LevelView(path: path)
        case .value(let path): ValueView(path: path)
        }
    }
}

/// Shows the boat's data once there is any, and keeps it current while it is on screen.
private struct LiveData<Content: View>: View {
    @Environment(Session.self) private var session
    @ViewBuilder let content: (BoatData) -> Content

    var body: some View {
        BoatContent(hasContent: !isWaiting) {
            switch session.data {
            case .waiting: ProgressView()
            case .failed(let why):
                ContentUnavailableView {
                    Label("Couldn’t load the boat’s data", systemImage: "exclamationmark.triangle")
                } description: { Text(why) } actions: { Button("Try again") { session.reloadData() } }
            case .loaded(let data) where data.items.isEmpty:
                ContentUnavailableView(
                    "No data yet", systemImage: "cylinder.split.1x2",
                    description: Text("Data shows up here as connections and add-ons send it."))
            case .loaded(let data): content(data)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
        .task { await session.readData() }
    }

    private var isWaiting: Bool { if case .waiting = session.data { true } else { false } }
}

private struct LevelView: View {
    let path: String

    var body: some View {
        LiveData { data in
            let level = data.level(at: path)
            if level.own == nil, level.values.isEmpty, level.levels.isEmpty { Stopped() } else { list(level) }
        }
        .navigationTitle(path.isEmpty ? "Data" : BoatData.levelName(path))
    }

    private func list(_ level: Level) -> some View {
        List {
            if !level.levels.isEmpty {
                Section {
                    ForEach(level.levels, id: \.self) { below in
                        NavigationLink(value: DataStep.level(below)) {
                            if path.isEmpty {
                                Label(BoatData.levelName(below), systemImage: groupIcon(below))
                            } else {
                                Text(BoatData.levelName(below))
                            }
                        }
                    }
                }
            }
            let values = [level.own].compactMap(\.self) + level.values
            if !values.isEmpty { Section { ForEach(values) { ValueRow(item: $0) } } }
        }
    }
}

private struct ValueRow: View {
    let item: Item

    var body: some View {
        NavigationLink(value: DataStep.value(item.path)) {
            // Beside each other, and one above the other when the text is large.
            LabeledContent {
                Text(item.text).monospacedDigit().lineLimit(3)
            } label: {
                Text(item.leafName)
                if item.reading.isTimedOut { Text("Timed out").foregroundStyle(.red) }
            }
        }
        .contextMenu { CopyButton(item: item) }
    }
}

private struct CopyButton: View {
    let item: Item

    var body: some View {
        Button("Copy", systemImage: "doc.on.doc") { UIPasteboard.general.string = item.text }
    }
}

private struct Stopped: View {
    var body: some View {
        ContentUnavailableView(
            "Nothing is reporting this", systemImage: "questionmark.circle",
            description: Text("It may have stopped, or never started."))
    }
}

private struct ValueView: View {
    let path: String
    @State private var isRawShown = false

    var body: some View {
        Group {
            if !notified.isEmpty, session.data.value?.items[path] == nil {
                // Man overboard is about no value, and a page about it can't wait for one either.
                TimelineView(.periodic(from: .now, by: 1)) { timeline in List { cards(now: timeline.date) } }
                    .task { await session.readData() }
            } else {
                LiveData { data in
                    if let item = data.items[path] {
                        TimelineView(.periodic(from: .now, by: 1)) { details(item, now: $0.date) }
                    } else {
                        Stopped()
                    }
                }
            }
        }
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
    }

    @Environment(Session.self) private var session
    private var title: String { session.data.value?.items[path]?.leafName ?? notified.first?.subjectName ?? pathName(path) }
    /// Several can be about one thing, such as two people overboard.
    private var notified: [BoatNotification] { session.notifications.filter { $0.subject == path } }

    @ViewBuilder private func cards(now: Date) -> some View {
        if !notified.isEmpty { Section { ForEach(notified) { NotificationLabel(notification: $0, now: now) } } }
    }

    private func details(_ item: Item, now: Date) -> some View {
        List {
            cards(now: now)
            Section {
                VStack(alignment: .leading, spacing: 4) {
                    Text(item.text).font(.largeTitle.weight(.semibold)).monospacedDigit().textSelection(.enabled)
                    if item.reading.isTimedOut {
                        Text(timedOut(item.reading, now)).foregroundStyle(.red)
                    }
                    if let description = item.meta?.description { Text(description).foregroundStyle(.secondary) }
                }
            }
            let sources = item.values.sorted { a, b in
                (a.key == item.source ? 0 : 1, a.key) < (b.key == item.source ? 0 : 1, b.key)
            }
            if !sources.isEmpty {
                Section(sources.count == 1 ? "Source" : "Sources") {
                    ForEach(sources, id: \.key) { source, reading in
                        LabeledContent {
                            Text(BoatData.text(reading.value, item.meta)).monospacedDigit()
                        } label: {
                            Text(source)
                            if reading.isTimedOut {
                                Text(timedOut(reading, now)).foregroundStyle(.red)
                            } else {
                                Text((source == item.source && sources.count > 1 ? "In use · " : "") + (ago(reading, now) ?? "a while ago"))
                            }
                        }
                    }
                }
            }
            Section {
                DisclosureGroup("Raw data", isExpanded: $isRawShown) {
                    Text(raw(item)).font(.footnote.monospaced()).textSelection(.enabled)
                }
            }
        }
    }

    private func ago(_ reading: Reading, _ now: Date) -> String? {
        let heard = reading.heardAt ?? reading.timestamp.flatMap(date).map { $0.timeIntervalSince1970 * 1000 }
        return heard.map { BoatData.ago(seconds: now.timeIntervalSince1970 - $0 / 1000) }
    }

    private func timedOut(_ reading: Reading, _ now: Date) -> String {
        ["Timed out", ago(reading, now).map { "last heard \($0)" }].compactMap(\.self).joined(separator: " · ")
    }

    private func raw(_ item: Item) -> String {
        var fields: JSON.Object = ["path": .string(item.path), "value": item.value]
        if let source = item.source { fields["$source"] = .string(source) }
        if let timestamp = item.reading.timestamp { fields["timestamp"] = .string(timestamp) }
        if let meta = item.meta { fields["meta"] = .object(meta.fields) }
        return JSON.object(fields).indented
    }
}

private func groupIcon(_ group: String) -> String {
    switch group {
    case "navigation": "location.north.line"
    case "environment": "cloud.sun"
    case "electrical": "bolt"
    case "propulsion": "engine.combustion"
    case "tanks": "fuelpump"
    case "steering": "steeringwheel"
    case "performance": "gauge.with.needle"
    case "communication": "antenna.radiowaves.left.and.right"
    case "design": "sailboat"
    case "sensors": "sensor"
    case "notifications": "bell"
    case "providers": "cable.connector"
    default: "folder"
    }
}
