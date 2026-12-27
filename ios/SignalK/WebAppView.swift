import SignalKCore
import SignalKServer
import SwiftUI
import WebKit

/// An app from the boat, with the whole screen but for the way back.
struct WebAppView: View {
    let app: WebApp
    @Environment(Session.self) private var session
    @Environment(Servers.self) private var servers
    @Environment(\.isNight) private var isNight
    @Environment(\.openURL) private var openURL
    @State private var page: WebAppPage

    /// - Parameter tab: a page that another one of the app's opened.
    init(app: WebApp, tab: WebAppPage? = nil) {
        self.app = app
        _page = State(initialValue: tab ?? WebAppPage())
    }

    var body: some View {
        ZStack {
            Color(.systemBackground).ignoresSafeArea()
            if let failure = page.failure {
                ContentUnavailableView {
                    MessageLabel("Couldn’t open \(app.name)", systemImage: "exclamationmark.triangle")
                } description: { Text(failure) } actions: {
                    Button("Try again", action: reload).mainButton()
                }
            } else {
                WebPageView(page: page).ignoresSafeArea(edges: [.horizontal, .bottom]).reddenedAtNight(isNight)
                if page.isLoading { ProgressView() }
            }
        }
        // The menu is hidden here, and with it every other sign of an alarm.
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if let alarm = servers.alarm(isMenuCovered: true) {
                AlarmLine(alarm: alarm.first, more: alarm.more).padding(.vertical, 4).background(.bar)
            }
        }
        .navigationTitle(app.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbarVisibility(.hidden, for: .tabBar)
        .toolbar {
            if page.isDownloading {
                ToolbarItem(placement: .primaryAction) { ProgressView().accessibilityLabel("Downloading") }
            }
            ToolbarItem(placement: .primaryAction) {
                Button("Reload", systemImage: "arrow.clockwise", action: reload)
            }
        }
        .navigationDestination(item: $page.tab) { WebAppView(app: app, tab: $0).id($0) }
        // The sign-in goes to the page only while the right boat is known to be at its address.
        .task(id: "\(session.isConfirmed) \(session.link?.address ?? "") \(session.token ?? "")") {
            page.openElsewhere = { openURL($0) }
            await page.follow(session, app: app)
        }
        // Filling the screen covers the line above, and isn't seen through the Night colors.
        .onChange(of: servers.alarmsNow, initial: true) { before, now in
            page.hasAlarm = !now.isEmpty
            // The same one with less to say, or less urgent, is no news.
            let hasNews = now.contains { key, alarm in before[key].map { alarm.level > $0.level || alarm.isAnother(than: $0) } ?? true }
            if hasNews { page.makeWay() }
        }
        .onChange(of: isNight, initial: true) { page.canFill = !isNight }
        // Someone touched a notification, which opens another page under it.
        .onChange(of: servers.timesTouched) { page.makeWay() }
        .onChange(of: servers.destination) { page.makeWay() }
        .onDisappear { page.end() }
        .task(id: page.attempt) {
            try? await Task.sleep(for: .seconds(20))
            // A boat that is there may only be slow, and WebKit has its own limit for that.
            guard !Task.isCancelled, session.link == nil else { return }
            page.giveUp("Can’t reach \(session.server.name). Check that this device is on the boat’s network.")
        }
    }

    private func reload() {
        if session.link != nil { return page.reload() }
        // Another boat can be at this address by now, so nothing is asked of it before the search has found the right one.
        page.wait()
        session.restart()
    }
}

private struct WebPageView: UIViewRepresentable {
    let page: WebAppPage

    func makeUIView(context: Context) -> UIView {
        let frame = UIView()
        frame.backgroundColor = .systemBackground
        return frame
    }

    func updateUIView(_ frame: UIView, context: Context) {
        // While it fills the screen, WebKit has it in a window of its own and puts it back by itself.
        guard let view = page.view, view.superview !== frame, view.fullscreenState == .notInFullscreen else { return }
        view.frame = frame.bounds
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        frame.addSubview(view)
    }
}

/// One open web app, with cookies and storage of its server's own.
@Observable
final class WebAppPage: NSObject {
    private(set) var view: WKWebView?
    /// Nothing has arrived yet. What comes after that is up to the web app, and some never finish.
    private(set) var isLoading = true
    /// Counts the times it started waiting, so each gets its own time to answer.
    private(set) var attempt = 0
    private(set) var failure: String?
    /// The files on their way, and where each is kept until someone has chosen what to do with it.
    private var downloads: [WKDownload: URL] = [:]
    var isDownloading: Bool { !downloads.isEmpty }
    /// Whether the page may fill the screen, which is offered or left out as in a browser. A page that loads while it may not
    /// has no way to ask until it loads again.
    @ObservationIgnored var canFill = true {
        didSet {
            view?.configuration.preferences.isElementFullscreenEnabled = canFill
            if !canFill { leaveFullScreen() }
        }
    }
    /// Whether an alarm shows, which nothing may cover. Filling the screen then ends as soon as it has begun. Were it left
    /// out instead, a page that loads during an alarm would go without it afterwards.
    @ObservationIgnored var hasAlarm = false {
        didSet { opener?.hasAlarm = hasAlarm }
    }
    @ObservationIgnored private var filling: NSKeyValueObservation?
    @ObservationIgnored var openElsewhere: (URL) -> Void = { _ in }
    /// The page this one opened in a new tab, which shows over it.
    var tab: WebAppPage?
    @ObservationIgnored private var isTab = false
    @ObservationIgnored private weak var opener: WebAppPage?
    /// The last tab, which is still on the screen for a moment after it was closed.
    @ObservationIgnored private weak var lastTab: WebAppPage?
    /// Whether it is the answer to a form, which can't be asked for again without sending the form again.
    @ObservationIgnored private var isForForm = false
    /// The same of the page on its way.
    @ObservationIgnored private var isNextForForm = false
    /// The same of what WebKit asked about last, which can be a place on the page that shows.
    @ObservationIgnored private var isAskedForForm = false
    /// Where the last form was sent from.
    @ObservationIgnored private var form: URL?
    /// What the page is asking, until someone has answered.
    @ObservationIgnored private var questions: [UUID: (UIAlertController, CheckedContinuation<Bool, Never>)] = [:]
    @ObservationIgnored private var link: Connection?
    @ObservationIgnored private var start: URL?
    /// Whether the view has a page of its own to load again. Until then `reload()` does nothing there.
    @ObservationIgnored private var hasArrived = false
    /// Who the page was opened as. It holds what that person could see, so it never outlasts them.
    @ObservationIgnored private var token: String?
    /// The page has to be asked for again once the boat is there. It was without its sign-in and may have connected again as
    /// nobody, or someone is waiting for it.
    @ObservationIgnored private var isDue = false

    @ObservationIgnored private var server: UUID?
    private static let all = NSHashTable<WebAppPage>.weakObjects()

    /// The name the server's own sign-in uses for its cookie.
    private static let cookie = "JAUTHENTICATION"

    func follow(_ session: Session, app: WebApp) async {
        // While the same network only drops the connection, the page keeps its sign-in and connects again by itself.
        if session.isConfirmed, session.link == nil { return }
        let store = WKWebsiteDataStore(forIdentifier: session.id)
        let signIns = await store.httpCookieStore.allCookies().filter { $0.name == Self.cookie }
        // Another page of the app can be using the right one, and would be nobody in between.
        let address = session.link.flatMap { URL(string: $0.address) }
        let current = signIns.first {
            $0.value == session.token && $0.domain == address?.host() && $0.path == "/" && $0.isSecure == (address?.scheme == "https")
        }
        for cookie in signIns where cookie != current { await store.httpCookieStore.deleteCookie(cookie) }
        guard let link = session.link, let url = URL(string: link.address + app.open), let host = url.host() else {
            if token != nil { isDue = true }
            return
        }
        if current == nil, let token = session.token {
            var properties: [HTTPCookiePropertyKey: Any] = [
                .name: Self.cookie, .value: token, .domain: host, .path: "/", .sameSitePolicy: HTTPCookieStringPolicy.sameSiteStrict,
                HTTPCookiePropertyKey("HttpOnly"): true
            ]
            if url.scheme == "https" { properties[.secure] = true }
            if let cookie = HTTPCookie(properties: properties) { await store.httpCookieStore.setCookie(cookie) }
        }
        if Task.isCancelled { return }
        let hasMoved = self.link?.address != link.address
        // The page that opened it starts again for someone else or at another address, and a tab of its goes.
        if isTab, view == nil || hasMoved || token != session.token { return close() }
        self.link = link
        if view != nil, token != session.token { close() }
        token = session.token
        defer { isDue = false }
        if view != nil, !hasMoved {
            // A form that failed says so until someone has read it.
            if isDue || failure != nil, hasArrived || !isForForm { reload() }
            return
        }
        if view == nil {
            let configuration = WKWebViewConfiguration()
            configuration.websiteDataStore = store
            configuration.allowsInlineMediaPlayback = true
            configuration.preferences.isElementFullscreenEnabled = canFill
            show(WKWebView(frame: .zero, configuration: configuration))
        }
        server = session.id
        Self.all.add(self)
        start = url
        hasArrived = false
        isForForm = false
        reload()
    }

    private func show(_ view: WKWebView) {
        // The page draws its own background, and until then white would flash at night.
        view.isOpaque = false
        view.backgroundColor = .clear
        view.navigationDelegate = self
        view.uiDelegate = self
        view.scrollView.contentInsetAdjustmentBehavior = .never
        self.view = view
        filling = view.observe(\.fullscreenState) { [weak self] _, _ in
            MainActor.assumeIsolated {
                guard let self, self.hasAlarm, self.view?.fullscreenState == .inFullscreen else { return }
                self.leaveFullScreen()
            }
        }
    }

    /// A page of the boat's in a tab of its own. WebKit loads it, and lets the two talk to each other.
    private func open(_ url: URL, isForForm: Bool, with configuration: WKWebViewConfiguration) -> WKWebView {
        let page = WebAppPage()
        page.isTab = true
        page.isForForm = isForForm
        page.isAskedForForm = isForForm
        page.opener = self
        (page.link, page.token, page.server, page.start) = (link, token, server, url)
        (page.canFill, page.hasAlarm, page.openElsewhere) = (canFill, hasAlarm, openElsewhere)
        let view = WKWebView(frame: .zero, configuration: configuration)
        page.show(view)
        Self.all.add(page)
        tab = page
        lastTab = page
        return view
    }

    /// Closes a tab's page once it has gone from the screen. SwiftUI keeps it, and the page that opened it would go on
    /// using it unseen.
    func end() { if isTab, opener?.tab !== self { close() } }

    /// Closes a tab.
    private func leave() { if opener?.tab === self { opener?.tab = nil } }

    /// Takes out what the last person's web apps had fetched, and every cookie.
    ///
    /// - Parameter andSettings: Whether what an app saved for itself goes too. Some keep a sign-in of their own there, so it
    ///   does when someone signs out. A sign-in that ran out leaves it, as a browser would.
    static func forgetSignIn(_ server: UUID, andSettings: Bool) async {
        let settings: Set = [WKWebsiteDataTypeLocalStorage, WKWebsiteDataTypeIndexedDBDatabases]
        var types = WKWebsiteDataStore.allWebsiteDataTypes()
        if !andSettings { types.subtract(settings) }
        try? FileManager.default.removeItem(at: files(of: server))
        await WKWebsiteDataStore(forIdentifier: server).removeData(ofTypes: types, modifiedSince: .distantPast)
    }

    /// Where a server's downloads are kept until someone has chosen what to do with them.
    private static func files(of server: UUID) -> URL {
        kept.appending(path: server.uuidString, directoryHint: .isDirectory)
    }
    private static let kept = URL.temporaryDirectory.appending(path: "Web apps", directoryHint: .isDirectory)

    /// Closes a server's open pages. One left open would write back some of what is being cleared.
    static func close(_ server: UUID) {
        for page in all.allObjects where page.server == server { page.close() }
    }

    /// Removes what is left of servers that are gone.
    static func keepOnly(_ servers: [UUID]) async {
        // WebKit crashes when this is the first thing it is asked, in iOS 27.3. Making a store starts it.
        _ = WKWebsiteDataStore.nonPersistent()
        // Only what was cut short is still here when the app starts.
        try? FileManager.default.removeItem(at: kept)
        for id in await WKWebsiteDataStore.allDataStoreIdentifiers where !servers.contains(id) {
            try? await WKWebsiteDataStore.remove(forIdentifier: id)
        }
    }

    private func close() {
        for (download, folder) in downloads {
            download.delegate = nil
            download.cancel()
            remove(folder)
        }
        downloads = [:]
        view?.stopLoading()
        // The first time it fills the screen, WebKit only puts it back where it was. A page left there would go on as whoever
        // was signed in.
        clear()
        for _ in 0..<2 { view?.removeFromSuperview() }
        view = nil
        wait()
        leave()
    }

    /// Goes back to waiting for the boat. The page is asked for once it is there.
    func wait() {
        // The form is still there on the page that sent it.
        if isForForm, isTab { return leave() }
        isDue = true
        startWaiting()
    }

    private func startWaiting() {
        failure = nil
        isLoading = true
        attempt += 1
    }

    func reload() {
        if isForForm, isTab { return leave() }
        startWaiting()
        if hasArrived, !isForForm {
            view?.reload()
            return
        }
        guard var page = isForForm ? form ?? start : start else { return }
        // WebKit loads nothing when only the part after # differs, as when a form's answer has the address of the form.
        if isForForm, page.withoutFragment == view?.url?.withoutFragment { page = page.withoutFragment }
        view?.load(URLRequest(url: page))
    }

    /// Says why nothing is there. A boat that comes back still opens the page.
    func giveUp(_ why: String) {
        guard isLoading else { return }
        view?.stopLoading()
        isLoading = false
        failure = why
    }

    private func isOurs(_ url: URL) -> Bool {
        guard let start else { return false }
        return url.scheme == start.scheme && url.host() == start.host() && url.port == start.port
    }

    func leaveFullScreen() { view?.closeAllMediaPresentations {} }

    /// Takes away whatever covers the rest of the app. A question that was open counts as canceled.
    func makeWay() {
        opener?.makeWay()
        clear()
    }

    private func clear() {
        leaveFullScreen()
        for (id, question) in questions {
            question.0.presentingViewController?.dismiss(animated: true)
            answer(id, false)
        }
    }

    /// Whether the page made it, or it is on the boat.
    private func isFromHere(_ url: URL) -> Bool { isOurs(url) || ["blob", "data"].contains(url.scheme) }

    private func fail(_ error: any Error) {
        // Going somewhere else before a page has loaded isn't a failure.
        guard (error as NSError).code != NSURLErrorCancelled, (error as NSError).domain == NSURLErrorDomain else { return }
        isLoading = false
        failure = error.localizedDescription
    }
}

extension WebAppPage: WKNavigationDelegate, WKUIDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        if action.shouldPerformDownload, let url = action.request.url, isFromHere(url) { return .download }
        guard let url = action.request.url, action.targetFrame?.isMainFrame != false else { return .allow }
        if isOurs(url) || url.scheme == "about" || url.scheme == "blob" {
            isAskedForForm = action.request.httpMethod != "GET"
            if isAskedForForm, !isForForm { form = webView.url }
            return .allow
        }
        // Only something someone touched may leave the app. A page can't send them away on its own.
        if action.navigationType == .linkActivated, ["http", "https", "mailto", "tel"].contains(url.scheme) { openElsewhere(url) }
        // A tab that only led there has nothing to show.
        if !hasArrived { leave() }
        return .cancel
    }

    /// What the server sends as a file, or no page can show, is saved.
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse) async -> WKNavigationResponsePolicy {
        guard let url = response.response.url, isFromHere(url) else { return .allow }
        let disposition = (response.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")
        return disposition?.lowercased().hasPrefix("attachment") == true || !response.canShowMIMEType ? .download : .allow
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { keep(download) }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { keep(download) }

    /// A new tab opens over the page, which is still there on the way back, or in the browser when it leads elsewhere.
    func webView(
        _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = action.request.url {
            if isOurs(url) { return open(url, isForForm: action.request.httpMethod != "GET", with: configuration) }
            if ["http", "https", "mailto", "tel"].contains(url.scheme) { openElsewhere(url) }
        }
        return nil
    }

    func webViewDidClose(_ webView: WKWebView) { leave() }

    func webView(
        _ webView: WKWebView, respondTo challenge: URLAuthenticationChallenge
    ) async -> (URLSession.AuthChallengeDisposition, URLCredential?) {
        guard let link, challenge.protectionSpace.host == start?.host() else { return (.performDefaultHandling, nil) }
        return link.trust.answer(challenge)
    }

    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) { isNextForForm = isAskedForForm }
    func webView(_ webView: WKWebView, didReceiveServerRedirectForProvisionalNavigation navigation: WKNavigation!) {
        isNextForForm = isAskedForForm
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        isForForm = isNextForForm
        hasArrived = true
        isLoading = false
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error) { fail(error) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error) { fail(error) }

    /// The system stops a page that uses too much memory, which leaves it blank.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { reload() }

    /// A page can be given a picture or a video that someone takes for it, and can't watch or listen by itself.
    func webView(
        _ webView: WKWebView, decideMediaCapturePermissionsFor origin: WKSecurityOrigin, initiatedBy frame: WKFrameInfo, type: WKMediaCaptureType
    ) async -> WKPermissionDecision { .deny }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async {
        _ = await ask(message, choices: [("OK", true)])
    }

    func webView(
        _ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo
    ) async -> Bool { await ask(message, choices: [("Cancel", false), ("OK", true)]) }

    func webView(
        _ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo
    ) async -> String? {
        var field: UITextField?
        let isGiven = await ask(prompt, choices: [("Cancel", false), ("OK", true)]) { alert in
            alert.addTextField {
                $0.text = defaultText
                field = $0
            }
        }
        return isGiven ? field?.text ?? "" : nil
    }

    /// Where the page is, or the tab that covers it. A page that is out of sight altogether has none.
    private var window: UIWindow? { view?.window ?? lastTab?.window }

    /// Whether an alarm shows, or a tab that a question would seem to come from.
    private var isCovered: Bool { view != nil && (hasAlarm || tab != nil) }

    private var presenter: UIViewController? {
        var presenter = window?.rootViewController
        while let next = presenter?.presentedViewController { presenter = next }
        return presenter
    }

    private func ask(_ message: String, choices: [(String, Bool)], with prepare: (UIAlertController) -> Void = { _ in }) async -> Bool {
        // It would cover the alarm, and a page can ask again as often as it likes.
        guard !isCovered, let presenter else { return false }
        return await withCheckedContinuation { answered in
            let (id, alert) = (UUID(), UIAlertController(title: nil, message: message, preferredStyle: .alert))
            for (title, isYes) in choices {
                alert.addAction(UIAlertAction(title: title, style: isYes ? .default : .cancel) { _ in self.answer(id, isYes) })
            }
            prepare(alert)
            questions[id] = (alert, answered)
            presenter.present(alert, animated: true)
        }
    }

    private func answer(_ id: UUID, _ isYes: Bool) { questions.removeValue(forKey: id)?.1.resume(returning: isYes) }
}

extension WebAppPage: WKDownloadDelegate {
    private func keep(_ download: WKDownload) {
        // A tab opened for a file has nothing to show, and the page under it sees to the file.
        if let opener, !hasArrived {
            opener.keep(download)
            return leave()
        }
        guard let server else { return download.cancel { _ in } }
        // A folder for each, so that two can have the same name.
        downloads[download] = Self.files(of: server).appending(path: UUID().uuidString, directoryHint: .isDirectory)
        download.delegate = self
    }

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String) async -> URL? {
        // A file that isn't there comes with a page that says so, which isn't what anyone asked to save.
        if let status = (response as? HTTPURLResponse)?.statusCode, !(200..<300).contains(status) { return nil }
        guard let folder = downloads[download] else { return nil }
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return folder.appending(path: suggestedFilename)
    }

    func download(
        _ download: WKDownload, respondTo challenge: URLAuthenticationChallenge
    ) async -> (URLSession.AuthChallengeDisposition, URLCredential?) {
        guard let link, challenge.protectionSpace.host == start?.host() else { return (.performDefaultHandling, nil) }
        return link.trust.answer(challenge)
    }

    /// The system's own sheet saves it to Files or hands it to another app.
    func downloadDidFinish(_ download: WKDownload) {
        guard let folder = downloads.removeValue(forKey: download) else { return }
        let files = (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
        guard view != nil, let presenter, !files.isEmpty else { return remove(folder) }
        let sheet = UIActivityViewController(activityItems: files, applicationActivities: nil)
        sheet.completionWithItemsHandler = { [self, weak sheet] activity, _, _, _ in
            // It also says so when only the choice on the sheet was given up, and the sheet is still there.
            if activity == nil || sheet?.presentingViewController == nil { remove(folder) }
        }
        // An iPad shows it beside what was touched, and a page doesn't say where that was.
        let place: UIView = presenter.view
        sheet.popoverPresentationController?.sourceView = place
        sheet.popoverPresentationController?.sourceRect = CGRect(x: place.bounds.midX, y: place.bounds.midY, width: 0, height: 0)
        sheet.popoverPresentationController?.permittedArrowDirections = []
        presenter.present(sheet, animated: true)
    }

    func download(_ download: WKDownload, didFailWithError error: any Error, resumeData: Data?) {
        guard let folder = downloads.removeValue(forKey: download) else { return }
        remove(folder)
        // Someone can leave the web app meanwhile, and its page goes then.
        Task { [weak self] in
            while self?.isCovered == true { try? await Task.sleep(for: .seconds(1)) }
            _ = await self?.ask("Couldn’t save the file", choices: [("OK", true)])
        }
    }

    private func remove(_ folder: URL) { try? FileManager.default.removeItem(at: folder) }
}

extension URL {
    fileprivate var withoutFragment: URL {
        var parts = URLComponents(url: self, resolvingAgainstBaseURL: true)
        parts?.fragment = nil
        return parts?.url ?? self
    }
}
