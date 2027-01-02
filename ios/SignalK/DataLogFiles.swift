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
                Button { fetch("") { try await session.allDataLogs() } } label: {
                    HStack {
                        Text("Download all")
                        Spacer()
                        if fetching == "" { ProgressView() }
                    }
                }
            }
        }
        .disabled(fetching != nil)
        .task(id: saves) { await load() }
        .fileMover(isPresented: Binding { fetched != nil } set: { if !$0 { discard() } }, file: fetched) { moved in
            // Moved, it is no longer ours to remove.
            if case .success = moved { fetched = nil }
            guard case .failure(let error) = moved, (error as? CocoaError)?.code != .userCancelled else { return }
            problem = "Couldn’t save the file"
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
        Task {
            do { fetched = try await get() } catch {
                if !(error is CancellationError) { problem = (error as? ServerError)?.message ?? "Can’t reach the server." }
            }
            fetching = nil
        }
    }

    /// Someone decided not to keep it.
    private func discard() {
        if let fetched { try? FileManager.default.removeItem(at: fetched.deletingLastPathComponent()) }
        fetched = nil
    }
}
