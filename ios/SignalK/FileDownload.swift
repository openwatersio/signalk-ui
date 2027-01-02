import SignalKServer
import SwiftUI

/// A file of the boat's on its way to where someone wants it. The page holds it, since a row of a list comes and goes as
/// the list scrolls.
@MainActor @Observable final class FileDownload {
    /// The one being fetched, by a name the page gives it.
    private(set) var fetching: String?
    /// What was fetched, until the system has put it where it goes.
    fileprivate var fetched: URL?
    fileprivate var problem: String?
    private var underWay: Task<Void, Never>?

    func fetch(_ name: String, _ get: @escaping () async throws -> URL) {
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

extension View {
    /// Saves what a page fetches through the system's own screen for where it goes.
    func saving(_ download: FileDownload) -> some View {
        fileMover(isPresented: Binding { download.fetched != nil } set: { if !$0 { download.discard() } }, file: download.fetched) { moved in
            download.discard()
            guard case .failure(let error) = moved, (error as? CocoaError)?.code != .userCancelled else { return }
            download.problem = "Couldn’t save the file"
        }
        .notice(download.problem ?? "", isPresented: Binding { download.problem != nil } set: { if !$0 { download.problem = nil } }, message: "")
        .onDisappear { download.leave() }
    }
}
