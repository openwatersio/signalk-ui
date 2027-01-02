import SignalKCore
import SignalKServer
import SwiftUI

/// The files that connections and plugins record, and the one being saved. The page holds it, since a row of a list comes
/// and goes as the list scrolls.
@MainActor @Observable final class DataLogList {
    fileprivate var files = Loading<[String]>.waiting
    /// The file being fetched, or "" for all of them.
    fileprivate var fetching: String?
    /// What was fetched, until the system has put it where it goes.
    fileprivate var fetched: URL?
    fileprivate var problem: String?
    private var underWay: Task<Void, Never>?

    fileprivate func load(from session: Session) async {
        do { files = .loaded(try await session.dataLogs()) } catch {
            if !(error is CancellationError) { files = .failed((error as? ServerError)?.message ?? "Can’t reach the server.") }
        }
    }

    fileprivate func fetch(_ name: String, _ get: @escaping () async throws -> URL) {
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

    /// The file has gone where it goes, or someone decided not to keep it. Either way its folder is left over.
    fileprivate func discard() {
        if let fetched { Self.remove(fetched) }
        fetched = nil
    }

    /// The page went, so nobody waits for what is on its way.
    fileprivate func leave() {
        underWay?.cancel()
        discard()
    }

    /// The folder it came in goes with it.
    private static func remove(_ file: URL) { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
}

/// The files, under the settings for how they are kept.
struct DataLogFiles: View {
    let list: DataLogList
    @Environment(Session.self) private var session

    var body: some View {
        Section("Files") {
            switch list.files {
            case .waiting: ProgressView().frame(maxWidth: .infinity)
            case .failed(let why):
                Text("Couldn’t load the data logs. \(why)").foregroundStyle(.wrong)
                Button("Try again") { Task { await list.load(from: session) } }
            case .loaded(let names) where names.isEmpty:
                ContentUnavailableView {
                    MessageLabel("No data logs", systemImage: "doc")
                } description: { Text("Enable “Keep a data log” for a connection or a plugin to record one.") }
            case .loaded(let names):
                Button { list.fetch("") { [session] in try await session.allDataLogs() } } label: {
                    HStack {
                        Text("Download all")
                        Spacer()
                        if list.fetching == "" { ProgressView() }
                    }
                }
                ForEach(names, id: \.self) { name in
                    Button { list.fetch(name) { [session] in try await session.dataLog(named: name) } } label: {
                        HStack {
                            Text(name).foregroundStyle(Color.primary)
                            Spacer()
                            if list.fetching == name { ProgressView() } else { Image(systemName: "square.and.arrow.down") }
                        }
                    }
                    .accessibilityLabel("Download \(name)")
                }
            }
        }
        .disabled(list.fetching != nil)
    }
}

/// Reads the files for the page that shows them, and saves one through the system's own screen for where it goes.
struct DataLogSaving: ViewModifier {
    /// Nothing on a page of other settings.
    let list: DataLogList?
    /// Changes when the settings were saved: the folder may be another one.
    let saves: Int
    @Environment(Session.self) private var session

    func body(content: Content) -> some View {
        if let list {
            @Bindable var list = list
            content
                .task(id: saves) { await list.load(from: session) }
                .fileMover(isPresented: Binding { list.fetched != nil } set: { if !$0 { list.discard() } }, file: list.fetched) { moved in
                    list.discard()
                    guard case .failure(let error) = moved, (error as? CocoaError)?.code != .userCancelled else { return }
                    list.problem = "Couldn’t save the file"
                }
                .notice(list.problem ?? "", isPresented: Binding { list.problem != nil } set: { if !$0 { list.problem = nil } }, message: "")
                .onDisappear { list.leave() }
        } else {
            content
        }
    }
}
