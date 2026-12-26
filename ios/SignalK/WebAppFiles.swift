import SignalKServer
import SwiftUI
import WebKit

/// The files a boat's web apps save, until someone has chosen what to do with each. A page or a tab can close before that,
/// so they aren't kept by the page.
@Observable
final class WebAppFiles: NSObject {
    /// One file, or word of one that couldn't be saved.
    private final class Saved {
        /// The folder the file is in.
        let folder: URL?
        /// Whether something more important took it away, and not the person.
        var isPutAway = false
        init(_ folder: URL?) { self.folder = folder }
    }

    /// Whether an alarm shows, which nothing may cover.
    static var hasAlarm: () -> Bool = { false }
    private static var all: [UUID: WebAppFiles] = [:]
    private static let kept = URL.temporaryDirectory.appending(path: "Web apps", directoryHint: .isDirectory)

    /// The files on their way, with the folder for each and how to know the boat they come from.
    private var downloads: [WKDownload: (folder: URL, link: Connection?)] = [:]
    var isDownloading: Bool { !downloads.isEmpty }
    @ObservationIgnored private var waiting: [Saved] = []
    @ObservationIgnored private var shown: (saved: Saved, over: UIViewController)?
    @ObservationIgnored private var turns: Task<Void, Never>?
    private let folder: URL
    /// Who the files were fetched as. They hold what that person could see, so nobody else is offered them.
    @ObservationIgnored private(set) var token: String?

    static func of(_ server: UUID) -> WebAppFiles {
        if let files = all[server] { return files }
        let files = WebAppFiles(kept.appending(path: server.uuidString, directoryHint: .isDirectory))
        all[server] = files
        return files
    }

    private init(_ folder: URL) { self.folder = folder }

    /// Removes a server's, as when someone signs out.
    static func forget(_ server: UUID) { all[server]?.clear() }

    /// Forgets what another person's web apps saved, before this one's open.
    func belong(to token: String?) {
        if token != self.token { clear() }
        self.token = token
    }

    private func clear() {
        for download in downloads.keys {
            download.delegate = nil
            download.cancel()
        }
        downloads = [:]
        waiting = []
        turns?.cancel()
        turns = nil
        if let shown {
            shown.saved.isPutAway = true
            shown.over.dismiss(animated: true)
        }
        shown = nil
        remove(folder)
    }

    /// Removes what was cut short when the app last ran.
    static func forgetEarlier() { try? FileManager.default.removeItem(at: kept) }

    func keep(_ download: WKDownload, from link: Connection?) {
        // A folder for each, so that two can have the same name.
        downloads[download] = (folder.appending(path: UUID().uuidString, directoryHint: .isDirectory), link)
        download.delegate = self
    }

    /// Makes way for something else. It comes back once nothing is in the way.
    func putAway() { shown?.saved.isPutAway = true }

    private func add(_ saved: Saved) {
        waiting.append(saved)
        guard turns == nil else { return }
        turns = Task {
            while !waiting.isEmpty || shown != nil {
                takeTurn()
                // UIKit ignores what is asked while something is still coming or going, so this looks again.
                try? await Task.sleep(for: .milliseconds(250))
                if Task.isCancelled { return }
            }
            turns = nil
        }
    }

    private func takeTurn() {
        if let (saved, over) = shown {
            if Self.hasAlarm() { saved.isPutAway = true }
            if let top = over.presentedViewController {
                if saved.isPutAway, !top.isBeingPresented, !top.isBeingDismissed { over.dismiss(animated: true) }
            } else {
                shown = nil
                saved.isPutAway = false
                waiting.insert(saved, at: 0)
            }
        } else if !Self.hasAlarm(), let saved = waiting.first, let place = WebAppPage.place(of: self), place.presentedViewController == nil {
            waiting.removeFirst()
            shown = (saved, place)
            place.present(sheet(for: saved, over: place.view), animated: true)
        }
    }

    private func sheet(for saved: Saved, over place: UIView) -> UIViewController {
        let files = saved.folder.flatMap { try? FileManager.default.contentsOfDirectory(at: $0, includingPropertiesForKeys: nil) } ?? []
        if files.isEmpty {
            let alert = UIAlertController(title: nil, message: "Couldn’t save the file", preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in self.finish(saved) })
            return alert
        }
        // The system's own sheet saves it to Files or hands it to another app.
        let sheet = UIActivityViewController(activityItems: files, applicationActivities: nil)
        sheet.completionWithItemsHandler = { activity, isCompleted, _, _ in
            // Giving up a choice leads back to the sheet, and taking the sheet away isn't someone closing it.
            if isCompleted || (activity == nil && !saved.isPutAway) { self.finish(saved) }
        }
        // An iPad shows it beside what was touched, and a page doesn't say where that was.
        sheet.popoverPresentationController?.sourceView = place
        sheet.popoverPresentationController?.sourceRect = CGRect(x: place.bounds.midX, y: place.bounds.midY, width: 0, height: 0)
        sheet.popoverPresentationController?.permittedArrowDirections = []
        return sheet
    }

    private func finish(_ saved: Saved) {
        if shown?.saved === saved { shown = nil }
        waiting.removeAll { $0 === saved }
        if let folder = saved.folder { remove(folder) }
    }

    private func remove(_ folder: URL) { try? FileManager.default.removeItem(at: folder) }
}

extension WebAppFiles: WKDownloadDelegate {
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
        // A file that isn't there comes with a page that says so, which isn't what anyone asked to save.
        if let status = (response as? HTTPURLResponse)?.statusCode, !(200..<300).contains(status) { return nil }
        guard let folder = downloads[download]?.folder else { return nil }
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appending(path: suggestedFilename)
    }

    func download(
        _ download: WKDownload, respondTo challenge: URLAuthenticationChallenge
    ) async -> (URLSession.AuthChallengeDisposition, URLCredential?) {
        guard let link = downloads[download]?.link, challenge.protectionSpace.host == URL(string: link.address)?.host() else {
            return (.performDefaultHandling, nil)
        }
        return link.trust.answer(challenge)
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let folder = downloads.removeValue(forKey: download)?.folder else { return }
        add(Saved(folder))
    }

    func download(_ download: WKDownload, didFailWithError error: any Error, resumeData: Data?) {
        guard let folder = downloads.removeValue(forKey: download)?.folder else { return }
        remove(folder)
        add(Saved(nil))
    }
}
