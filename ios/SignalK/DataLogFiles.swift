import SignalKCore
import SignalKServer
import SwiftUI

/// The files that connections and plugins record, under the settings for how they are kept. Each is saved through the
/// system's own screen for where it goes.
struct DataLogFiles: View {
    /// Changes when the settings above were saved: the folder may be another one.
    let saves: Int
    @Environment(Session.self) private var session
    @State private var files = Loading<[String]>.waiting
    /// The file being fetched, or "" for all of them.
    @State private var fetching: String?
    /// What was fetched, until the system has put it where it goes.
    @State private var fetched: URL?
    /// The fetch under way, which ends when the page goes.
    @State private var underWay: Task<Void, Never>?
    @State private var problem: String?

    var body: some View {
        Section("Files") {
            switch files {
            case .waiting: ProgressView().frame(maxWidth: .infinity)
            case .failed(let why):
                Text("Couldn’t load the data logs. \(why)").foregroundStyle(.wrong)
                Button("Try again") { Task { await load() } }
            case .loaded(let names) where names.isEmpty:
                ContentUnavailableView {
                    MessageLabel("No data logs", systemImage: "doc")
                } description: { Text("Enable “Keep a data log” for a connection or a plugin to record one.") }
            case .loaded(let names):
                Button { fetch("") { try await session.allDataLogs() } } label: {
                    HStack {
                        Text("Download all")
                        Spacer()
                        if fetching == "" { ProgressView() }
                    }
                }
                ForEach(names, id: \.self) { name in
                    Button { fetch(name) { try await session.dataLog(named: name) } } label: {
                        HStack {
                            Text(name).foregroundStyle(Color.primary)
                            Spacer()
                            if fetching == name { ProgressView() } else { Image(systemName: "square.and.arrow.down") }
                        }
                    }
                    .accessibilityLabel("Download \(name)")
                }
            }
        }
        .disabled(fetching != nil)
        .task(id: saves) { await load() }
        .fileMover(isPresented: Binding { fetched != nil } set: { if !$0 { discard() } }, file: fetched) { moved in
            discard()
            guard case .failure(let error) = moved, (error as? CocoaError)?.code != .userCancelled else { return }
            problem = "Couldn’t save the file"
        }
        .onDisappear {
            underWay?.cancel()
            discard()
        }
        .notice(problem ?? "", isPresented: Binding { problem != nil } set: { if !$0 { problem = nil } }, message: "")
    }

    private func load() async {
        do { files = .loaded(try await session.dataLogs()) } catch {
            if !(error is CancellationError) { files = .failed((error as? ServerError)?.message ?? "Can’t reach the server.") }
        }
    }

    private func fetch(_ name: String, _ get: @escaping () async throws -> URL) {
        fetching = name
        underWay = Task {
            do {
                let file = try await get()
                // Nobody is left to be asked where it goes.
                if Task.isCancelled { Self.remove(file) } else { fetched = file }
            } catch {
                if !(error is CancellationError) { problem = (error as? ServerError)?.message ?? "Can’t reach the server." }
            }
            fetching = nil
        }
    }

    /// The folder it came in goes with it.
    private static func remove(_ file: URL) { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }

    /// The file has gone where it goes, or someone decided not to keep it. Either way its folder is left over.
    private func discard() {
        if let fetched { Self.remove(fetched) }
        fetched = nil
    }
}
