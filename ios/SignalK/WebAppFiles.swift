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
        /// The window whose page asked for it.
        weak var window: UIWindowScene?
        init(_ folder: URL?, for window: UIWindowScene?) { (self.folder, self.window) = (folder, window) }
    }

    /// One time that a file is offered. An alarm can end it, and the file is then offered again.
    private final class Offer {
        let saved: Saved
        let screen: UIViewController
        let place: UIViewController
        /// Whether the app takes it away, and not the person.
        var isPutAway = false
        /// The share sheet takes a moment to come, and until then nothing says that it will. This is when to stop expecting it.
        let expected = Date(timeIntervalSinceNow: 5)
        var hasCome = false
        /// Whether the file isn't to be offered again.
        var isForgotten = false

        init(_ saved: Saved, _ screen: UIViewController, over place: UIViewController) {
            (self.saved, self.screen, self.place) = (saved, screen, place)
        }

        /// Whether someone can see it. A window behind another keeps its sheet.
        var isInFront: Bool { place.viewIfLoaded?.window?.windowScene?.activationState == .foregroundActive }
        var isThere: Bool { place.viewIfLoaded?.window != nil && screen.presentingViewController != nil }
        /// What shows of it: the sheet, or on an iPad what someone chose there, which takes the sheet's place.
        var top: UIViewController? { place.viewIfLoaded?.window == nil ? nil : place.presentedViewController }
    }

    private struct Download {
        let folder: URL
        let link: Connection?
        weak var window: UIWindowScene?
    }

    /// Whether an alarm shows, which nothing may cover.
    static var hasAlarm: () -> Bool = { false }
    private static var all: [UUID: WebAppFiles] = [:]
    private static let kept = URL.temporaryDirectory.appending(path: "Web apps", directoryHint: .isDirectory)

    private var downloads: [WKDownload: Download] = [:]
    var isDownloading: Bool { !downloads.isEmpty }
    @ObservationIgnored private var waiting: [Saved] = []
    @ObservationIgnored private var offer: Offer?
    @ObservationIgnored private var looking: Task<Void, Never>?
    @ObservationIgnored private let server: UUID
    @ObservationIgnored private let folder: URL
    /// Who the files were fetched as. They hold what that person could see, so nobody else is offered them.
    @ObservationIgnored private var token: String?
    /// Whether that is known. From when a sign-in ends until a web app opens again, no file is taken.
    @ObservationIgnored private var hasOwner = false

    static func of(_ server: UUID) -> WebAppFiles {
        if let files = all[server] { return files }
        let files = WebAppFiles(server)
        all[server] = files
        return files
    }

    private init(_ server: UUID) {
        self.server = server
        folder = Self.kept.appending(path: server.uuidString, directoryHint: .isDirectory)
        super.init()
        // A window that comes to the front can take a file, and one that goes gives its own back.
        for change in [UIScene.didActivateNotification, UIScene.didDisconnectNotification] {
            NotificationCenter.default.addObserver(self, selector: #selector(look), name: change, object: nil)
        }
    }

    /// Removes a server's, as when someone signs out.
    static func forget(_ server: UUID) {
        guard let files = all[server] else { return }
        files.clear()
        (files.token, files.hasOwner) = (nil, false)
    }

    /// Removes what was left when the app last ran.
    static func forgetEarlier() { try? FileManager.default.removeItem(at: kept) }

    /// Forgets what another person's web apps saved, before this one's open.
    func belong(to token: String?) {
        if token != self.token { clear() }
        (self.token, hasOwner) = (token, true)
    }

    private func clear() {
        for download in downloads.keys {
            download.delegate = nil
            download.cancel()
        }
        downloads = [:]
        waiting = []
        offer?.isForgotten = true
        putAway()
        remove(folder)
    }

    /// Takes over a file that a page asked for.
    func keep(_ download: WKDownload, from link: Connection?, as token: String?, in window: UIWindowScene?) {
        guard hasOwner, token == self.token else { return download.cancel { _ in } }
        // A folder for each, so that two can have the same name.
        let folder = folder.appending(path: UUID().uuidString, directoryHint: .isDirectory)
        downloads[download] = Download(folder: folder, link: link, window: window)
        download.delegate = self
    }

    private func add(_ saved: Saved) {
        waiting.append(saved)
        look()
    }

    /// Makes way for something else. The file is offered again once nothing is in the way.
    func putAway() {
        offer?.isPutAway = true
        look()
    }

    /// Offers the next file, or takes one away, if it is time to. This is asked whenever that can have changed.
    @objc func look() {
        guard looking == nil else { return }
        looking = Task {
            // UIKit ignores what is asked while something is still coming or going, and doesn't say when it has gone.
            while !isSettled() { try? await Task.sleep(for: .milliseconds(250)) }
            looking = nil
        }
    }

    /// Does what can be done now, and says whether that was all.
    private func isSettled() -> Bool {
        if let offer {
            let hasMoved = !offer.isInFront && WebAppPage.place(on: server, as: token, preferring: nil) != nil
            if Self.hasAlarm() || hasMoved { offer.isPutAway = true }
            guard let top = offer.top else {
                if !offer.hasCome, offer.place.viewIfLoaded?.window != nil, Date() < offer.expected { return false }
                // Nobody chose anything, or its window went.
                self.offer = nil
                if !offer.isForgotten { waiting.insert(offer.saved, at: 0) }
                return false
            }
            offer.hasCome = true
            guard offer.isPutAway else { return offer.isThere }
            if !top.isBeingPresented, !top.isBeingDismissed { offer.place.dismiss(animated: offer.isInFront) }
            return false
        }
        guard !Self.hasAlarm() else { return true }
        for saved in waiting {
            guard let place = WebAppPage.place(on: server, as: token, preferring: saved.window) else { return true }
            // A question, or something that is on its way out.
            guard place.presentedViewController == nil else { return false }
            waiting.removeAll { $0 === saved }
            show(saved, over: place)
            return false
        }
        return true
    }

    private func show(_ saved: Saved, over place: UIViewController) {
        let files = saved.folder.flatMap { try? FileManager.default.contentsOfDirectory(at: $0, includingPropertiesForKeys: nil) } ?? []
        // The system's own sheet saves it to Files or hands it to another app.
        let sheet = files.isEmpty ? nil : UIActivityViewController(activityItems: files, applicationActivities: nil)
        let screen = sheet ?? UIAlertController(title: nil, message: "Couldn’t save the file", preferredStyle: .alert)
        let offer = Offer(saved, screen, over: place)
        self.offer = offer
        (screen as? UIAlertController)?.addAction(UIAlertAction(title: "OK", style: .default) { [weak self, weak offer] _ in self?.finish(saved, offer) })
        sheet?.completionWithItemsHandler = { [weak self, weak offer] activity, isCompleted, _, _ in
            // Giving up a choice leads back to the sheet, and taking the sheet or its window away isn't someone closing it.
            let isClosed = activity == nil && offer.map { $0 === self?.offer && !$0.isPutAway && $0.isInFront } == true
            if isCompleted || isClosed { self?.finish(saved, offer) } else { self?.look() }
        }
        // An iPad shows it beside what was touched, and a page doesn't say where that was.
        let middle: UIView = place.view
        sheet?.popoverPresentationController?.sourceView = middle
        sheet?.popoverPresentationController?.sourceRect = CGRect(x: middle.bounds.midX, y: middle.bounds.midY, width: 0, height: 0)
        sheet?.popoverPresentationController?.permittedArrowDirections = []
        place.present(screen, animated: true)
    }

    /// Someone is done with a file. Word of that can come after its sheet has gone, when the file already waits or is offered
    /// again.
    private func finish(_ saved: Saved, _ offer: Offer?) {
        waiting.removeAll { $0 === saved }
        if self.offer === offer {
            self.offer = nil
        } else if let again = self.offer, again.saved === saved {
            (again.isForgotten, again.isPutAway) = (true, true)
        }
        if let folder = saved.folder { remove(folder) }
        look()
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
        guard let file = downloads.removeValue(forKey: download) else { return }
        add(Saved(file.folder, for: file.window))
    }

    func download(_ download: WKDownload, didFailWithError error: any Error, resumeData: Data?) {
        guard let file = downloads.removeValue(forKey: download) else { return }
        remove(file.folder)
        add(Saved(nil, for: file.window))
    }
}
