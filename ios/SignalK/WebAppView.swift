import SignalKCore
import SignalKServer
import SwiftUI
import WebKit

/// An app from the boat, with the whole screen but for a bar of ours. The web UI's own pages keep the main menu.
struct WebAppView: View {
    let app: WebApp
    @Environment(Session.self) private var session
    @Environment(Servers.self) private var servers
    @Environment(\.isNight) private var isNight
    @Environment(\.openURL) private var openURL
    @Environment(\.openApps) @Binding private var openApps: Set<UUID>
    @Environment(\.place) @Binding private var place: Place
    @Environment(\.places) private var places
    @Environment(\.isPhone) private var isPhone
    @State private var page: WebAppPage
    @Environment(\.dismiss) private var dismiss
    /// What to do once someone agrees to lose what isn't saved.
    @State private var leaving: (() -> Void)?
    @State private var id = UUID()
    /// What its menu leads to.
    @State private var other: WebApp?

    /// - Parameter tab: a page that another one of the app's opened.
    init(app: WebApp, tab: WebAppPage? = nil) {
        self.app = app
        _page = State(initialValue: tab ?? WebAppPage())
    }

    private var files: WebAppFiles { .of(session.id) }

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
                WebPageView(page: page, onArrival: files.look).ignoresSafeArea(edges: app.isWebUI ? .horizontal : [.horizontal, .bottom]).reddenedAtNight(isNight)
                if page.isLoading { ProgressView() }
            }
        }
        // It stays above the keyboard, which covers the line that other pages have there.
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if let alarm = servers.alarm(isAppOpen: true) {
                let line = AlarmLine(alarm: alarm.first, more: alarm.more)
                if isPhone { line.padding(.horizontal).padding(.vertical, 4) } else { line.padding(.vertical, 4).background(.bar) }
            }
        }
        .navigationTitle(app.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbarVisibility(app.isWebUI ? .automatic : .hidden, for: .tabBar)
        // The system's own way back can't ask first.
        .navigationBarBackButtonHidden(page.isUnsaved)
        .toolbar {
            if page.isUnsaved {
                ToolbarItem(placement: .topBarLeading) {
                    Button("Back", systemImage: "chevron.backward") { leaving = { dismiss() } }
                }
            }
            if files.isDownloading {
                ToolbarItem(placement: .primaryAction) { ProgressView().accessibilityLabel("Downloading") }
            }
            ToolbarItem(placement: .primaryAction) {
                Menu("More", systemImage: "ellipsis") {
                    if !app.isWebUI {
                        // Back leads to the place it was opened from.
                        ForEach(places.filter { $0.place != place }) { other in
                            Button { place = other.place } label: {
                                other.label
                                // A menu shows no badge.
                                if other.place == .notifications, session.waitingCount > 0 {
                                    Text(session.waitingCount == 1 ? "1 needs attention" : "\(session.waitingCount) need attention")
                                }
                            }
                        }
                        Divider()
                    }
                    Button("Reload", systemImage: "arrow.clockwise", action: page.isUnsaved ? { leaving = reload } : reload)
                    if app.isWebUI {
                        Divider()
                        Button("Help", systemImage: "questionmark.circle") { other = .help }
                        if session.access?.isAdmin == true { Button("Standard admin UI", systemImage: "wrench.adjustable") { other = .standardAdmin } }
                    }
                }
                // The same as the bell beside it.
                .tint(isPhone ? .primary : nil)
            }
        }
        .modifier(PhonePage(hasLine: false))
        .onChange(of: session.link.map { [$0.address, session.token] }, initial: true) {
            if session.link != nil { files.belong(to: session.token) }
        }
        .alert("Leave without saving?", isPresented: Binding { leaving != nil } set: { if !$0 { leaving = nil } }, presenting: leaving) { leave in
            Button("Leave", role: .destructive, action: leave)
            Button("Keep editing", role: .cancel) {}
        } message: { _ in Text("Your changes to these settings will be lost.") }
        .navigationDestination(item: $other) { WebAppView(app: $0) }
        .navigationDestination(item: $page.tab) { WebAppView(app: app, tab: $0).id($0) }
        .onAppear {
            page.openElsewhere = { openURL($0) }
            page.keepFollowing(session, app: app)
        }
        // Filling the screen covers the line above, and isn't seen through the Night colors.
        .onChange(of: servers.alarmsNow, initial: true) { before, now in
            page.hasAlarm = !now.isEmpty
            // The same one with less to say, or less urgent, is no news.
            let hasNews = now.contains { key, alarm in before[key].map { alarm.level > $0.level || alarm.isAnother(than: $0) } ?? true }
            if hasNews { makeWay() }
            files.look()
        }
        .onChange(of: isNight, initial: true) { page.canFill = !isNight }
        // Someone touched a notification, which opens another page under it.
        .onChange(of: servers.timesTouched) { makeWay() }
        .onChange(of: servers.destination) { makeWay() }
        .onAppear { openApps.insert(id) }
        .onDisappear {
            openApps.remove(id)
            page.end()
        }
        .task(id: page.attempt) {
            try? await Task.sleep(for: .seconds(20))
            // A boat that is there may only be slow, and WebKit has its own limit for that.
            guard !Task.isCancelled, session.link == nil else { return }
            page.giveUp("Can’t reach \(session.server.name). Check that this device is on the boat’s network.")
        }
    }

    private func makeWay() {
        leaving = nil
        page.makeWay()
    }

    private func reload() {
        if session.link != nil { return page.reload() }
        // Another boat can be at this address by now, so nothing is asked of it before the search has found the right one.
        page.wait()
        session.restart()
    }
}

private struct WebPageView: UIViewRepresentable {
    /// Knows when it comes on the screen.
    final class Frame: UIView {
        var onArrival: () -> Void = {}
        override func didMoveToWindow() { if window != nil { onArrival() } }
    }

    let page: WebAppPage
    let onArrival: () -> Void

    func makeUIView(context: Context) -> Frame {
        let frame = Frame()
        frame.onArrival = onArrival
        frame.backgroundColor = .systemBackground
        return frame
    }

    func updateUIView(_ frame: Frame, context: Context) {
        // While it fills the screen, WebKit has it in a window of its own and puts it back by itself.
        guard let view = page.view, view.superview !== frame, view.fullscreenState == .notInFullscreen else { return }
        view.frame = frame.bounds
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        frame.addSubview(view)
        onArrival()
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
    /// Whether the view waits for its first page, which needs its sign-in first.
    @ObservationIgnored private var isBlank = false
    /// Who the page was opened as. It holds what that person could see, so it never outlasts them.
    @ObservationIgnored private var token: String?
    /// The page has to be asked for again once the boat is there. It was without its sign-in and may have connected again as
    /// nobody, or someone is waiting for it.
    @ObservationIgnored private var isDue = false

    @ObservationIgnored private var server: UUID?
    @ObservationIgnored private var following: Task<Void, Never>?
    private static let all = NSHashTable<WebAppPage>.weakObjects()

    /// The name the server's own sign-in uses for its cookie.
    private static let cookie = "JAUTHENTICATION"

    /// Tells the web UI that this app has the main menu and the way back, so it leaves out its own. Versions up to 0.3.0
    /// don't know about that, so their menu is hidden for them.
    private static let webUIScript = """
        if (location.pathname.startsWith('\(WebApp.webUI)')) {
          document.documentElement.dataset.inApp = ''
          const style = document.createElement('style')
          style.textContent = 'nav[aria-label="Main"] { display: none !important }'
          document.documentElement.append(style)
          // It marks its page while something there isn't saved.
          new MutationObserver(() => webkit.messageHandlers.unsaved.postMessage('unsaved' in document.documentElement.dataset))
            .observe(document.documentElement, { attributeFilter: ['data-unsaved'] })
        }
        """

    /// Whether a page of the web UI has changes that leaving it would lose.
    private(set) var isUnsaved = false

    /// WebKit keeps what it tells, which would keep the page and its view for good.
    private final class Unsaved: NSObject, WKScriptMessageHandler {
        weak var page: WebAppPage?
        init(_ page: WebAppPage) { self.page = page }
        func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
            // A tab it opened tells this too.
            guard let page, message.webView === page.view else { return }
            page.isUnsaved = message.body as? Bool == true
        }
    }

    /// Gives the page its sign-in only while the right boat is known to be at its address. The page goes on asking the boat on
    /// its own while another tab shows, so this lasts as long as the page and not only while it is on the screen.
    func keepFollowing(_ session: Session, app: WebApp) {
        guard following == nil else { return }
        following = Task { [weak self] in
            var last: [String?]?
            for await now in Observations({ [session.isConfirmed ? "here" : nil, session.link?.address, session.token] }) where now != last {
                last = now
                await self?.follow(session, app: app)
            }
        }
    }

    deinit { following?.cancel() }

    private func follow(_ session: Session, app: WebApp) async {
        // While the same network only drops the connection, the page keeps its sign-in and connects again by itself.
        if session.isConfirmed, session.link == nil { return }
        let asked = session.token
        let store = WKWebsiteDataStore(forIdentifier: session.id)
        // WebKit gives its cookies and its network hardly any time while none of its views is on the screen. On a busy device
        // the cookies then took most of a minute.
        if view == nil, !isTab { showBlank(store, app: app) }
        // What went wrong before is in its place.
        if isBlank, failure != nil, session.link != nil { startWaiting() }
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
        // The boat went away or someone signed out meanwhile, which comes next.
        if Task.isCancelled || !session.isConfirmed || session.link?.address != link.address || session.token != asked { return }
        let hasMoved = self.link?.address != link.address
        // The page that opened it starts again for someone else or at another address, and a tab of its goes.
        if isTab, view == nil || hasMoved || token != session.token { return close() }
        self.link = link
        if view != nil, !isBlank, token != session.token { close() }
        token = session.token
        WebAppFiles.of(session.id).belong(to: token)
        defer { isDue = false }
        if view != nil, !isBlank, !hasMoved {
            // A form that failed says so until someone has read it.
            // What isn't saved stays, and saving it has the sign-in again.
            if isDue || failure != nil, hasArrived || !isForForm, !isUnsaved { reload() }
            // A save that failed meanwhile leaves changes behind, and nothing is on its way then.
            else if isUnsaved { isLoading = false }
            return
        }
        if view == nil { showBlank(store, app: app) }
        isBlank = false
        server = session.id
        Self.all.add(self)
        start = url
        hasArrived = false
        isForForm = false
        reload()
        // The view came on the screen before it was known whose it is, which is when a file that waits looks for one.
        WebAppFiles.of(session.id).look()
    }

    /// A view with nothing in it, for the page that follows once its sign-in is there.
    private func showBlank(_ store: WKWebsiteDataStore, app: WebApp) {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = store
        configuration.allowsInlineMediaPlayback = true
        configuration.preferences.isElementFullscreenEnabled = canFill
        if app.isWebUI {
            configuration.userContentController.addUserScript(
                WKUserScript(source: Self.webUIScript, injectionTime: .atDocumentStart, forMainFrameOnly: true))
            configuration.userContentController.add(Unsaved(self), name: "unsaved")
        }
        isBlank = true
        show(WKWebView(frame: .zero, configuration: configuration))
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
                guard let self, let view = self.view else { return }
                if self.hasAlarm, view.fullscreenState == .inFullscreen { self.leaveFullScreen() }
                // A file that was offered over the full screen goes with it.
                if view.fullscreenState == .notInFullscreen, let server = self.server { WebAppFiles.of(server).look() }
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
        await WKWebsiteDataStore(forIdentifier: server).removeData(ofTypes: types, modifiedSince: .distantPast)
    }

    /// Closes a server's open pages. One left open would write back some of what is being cleared.
    static func close(_ server: UUID) {
        for page in all.allObjects where page.server == server { page.close() }
        WebAppFiles.forget(server)
    }

    /// Where a boat's files can be offered: over one of its web apps on the screen, in the window that asked if that one is.
    static func place(on server: UUID, as token: String?, preferring window: UIWindowScene?) -> UIViewController? {
        let views = all.allObjects.filter { $0.server == server && $0.token == token }.compactMap(\.view)
            .filter { $0.window?.windowScene?.activationState == .foregroundActive }
        guard let view = views.first(where: { $0.window?.windowScene === window }) ?? views.first else { return nil }
        var place = view.window?.rootViewController
        // WebKit presents the full screen.
        while let next = place?.presentedViewController, view.isDescendant(of: next.view) { place = next }
        return place
    }

    /// Removes what is left of servers that are gone.
    static func keepOnly(_ servers: [UUID]) async {
        // WebKit crashes when this is the first thing it is asked, in iOS 27.3. Making a store starts it.
        _ = WKWebsiteDataStore.nonPersistent()
        for id in await WKWebsiteDataStore.allDataStoreIdentifiers where !servers.contains(id) {
            try? await WKWebsiteDataStore.remove(forIdentifier: id)
        }
    }

    private func close() {
        view?.stopLoading()
        // The first time it fills the screen, WebKit only puts it back where it was. A page left there would go on as whoever
        // was signed in.
        clear()
        for _ in 0..<2 { view?.removeFromSuperview() }
        view = nil
        isBlank = false
        isUnsaved = false
        wait()
        leave()
    }

    /// Goes back to waiting for the boat. The page is asked for once it is there.
    func wait() {
        // The form is still there on the page that sent it.
        if isForForm, isTab { return leave() }
        isDue = true
        // Whoever asked for the page again agreed to lose what wasn't saved, and can't add to it until then.
        if isUnsaved {
            isUnsaved = false
            view?.evaluateJavaScript("document.documentElement.inert = true")
        }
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
        if isBlank { return }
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
        if let server { WebAppFiles.of(server).putAway() }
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
        isUnsaved = false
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

    private func keep(_ download: WKDownload) {
        guard let server else { return download.cancel { _ in } }
        WebAppFiles.of(server).keep(download, from: link, as: token, in: (opener ?? self).window?.windowScene)
        // A tab opened for a file has nothing to show.
        if !hasArrived { leave() }
    }

    private func answer(_ id: UUID, _ isYes: Bool) { questions.removeValue(forKey: id)?.1.resume(returning: isYes) }
}

extension URL {
    fileprivate var withoutFragment: URL {
        var parts = URLComponents(url: self, resolvingAgainstBaseURL: true)
        parts?.fragment = nil
        return parts?.url ?? self
    }
}
