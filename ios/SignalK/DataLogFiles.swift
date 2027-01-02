import SignalKCore
import SignalKServer
import SwiftUI

/// The files that connections and plugins record, and the one being saved. The page holds it, since a row of a list comes
/// and goes as the list scrolls.
@MainActor @Observable final class DataLogList {
    fileprivate var files = Loading<[String]>.waiting
    /// Fetches a file by its name, or all of them by "".
    fileprivate let download = FileDownload()

    fileprivate func load(from session: Session) async {
        do { files = .loaded(try await session.dataLogs()) } catch {
            if !(error is CancellationError) { files = .failed((error as? ServerError)?.message ?? "Can’t reach the server.") }
        }
    }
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
                Button { list.download.fetch("") { [session] in try await session.allDataLogs() } } label: {
                    HStack {
                        Text("Download all")
                        Spacer()
                        if list.download.fetching == "" { ProgressView() }
                    }
                }
                ForEach(names, id: \.self) { name in
                    Button { list.download.fetch(name) { [session] in try await session.dataLog(named: name) } } label: {
                        HStack {
                            Text(name).foregroundStyle(Color.primary)
                            Spacer()
                            if list.download.fetching == name { ProgressView() } else { Image(systemName: "square.and.arrow.down") }
                        }
                    }
                    .accessibilityLabel("Download \(name)")
                }
            }
        }
        .disabled(list.download.fetching != nil)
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
            content
                .task(id: saves) { await list.load(from: session) }
                .saving(list.download)
        } else {
            content
        }
    }
}
