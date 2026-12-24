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
    @State private var page = WebAppPage()

    var body: some View {
        ZStack {
            Color(.systemBackground).ignoresSafeArea()
            if let failure = page.failure {
                ContentUnavailableView {
                    Label("Couldn’t open \(app.name)", systemImage: "exclamationmark.triangle")
                } description: { Text(failure) } actions: {
                    Button("Try again", action: reload).buttonStyle(.borderedProminent)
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
            ToolbarItem(placement: .primaryAction) {
                Button("Reload", systemImage: "arrow.clockwise", action: reload)
            }
        }
        // The sign-in goes to the page only while the right boat is known to be at its address.
        .task(id: "\(session.isConfirmed) \(session.link?.address ?? "") \(session.token ?? "")") {
            page.openElsewhere = { openURL($0) }
            await page.follow(session, app: app)
        }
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
        guard let view = page.view, view.superview !== frame else { return }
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
    @ObservationIgnored var openElsewhere: (URL) -> Void = { _ in }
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
        for cookie in await store.httpCookieStore.allCookies() where cookie.name == Self.cookie {
            await store.httpCookieStore.deleteCookie(cookie)
        }
        guard let link = session.link, let url = URL(string: link.address + app.open), let host = url.host() else {
            if token != nil { isDue = true }
            return
        }
        if let token = session.token {
            var properties: [HTTPCookiePropertyKey: Any] = [
                .name: Self.cookie, .value: token, .domain: host, .path: "/", .sameSitePolicy: HTTPCookieStringPolicy.sameSiteStrict,
                HTTPCookiePropertyKey("HttpOnly"): true
            ]
            if url.scheme == "https" { properties[.secure] = true }
            if let cookie = HTTPCookie(properties: properties) { await store.httpCookieStore.setCookie(cookie) }
        }
        if Task.isCancelled { return }
        let hasMoved = self.link?.address != link.address
        self.link = link
        if view != nil, token != session.token { close() }
        token = session.token
        defer { isDue = false }
        if view != nil, !hasMoved {
            if isDue || failure != nil { reload() }
            return
        }
        if view == nil {
            let configuration = WKWebViewConfiguration()
            configuration.websiteDataStore = store
            configuration.allowsInlineMediaPlayback = true
            let view = WKWebView(frame: .zero, configuration: configuration)
            // The page draws its own background, and until then white would flash at night.
            view.isOpaque = false
            view.backgroundColor = .clear
            view.navigationDelegate = self
            view.uiDelegate = self
            view.scrollView.contentInsetAdjustmentBehavior = .never
            self.view = view
        }
        server = session.id
        Self.all.add(self)
        start = url
        hasArrived = false
        reload()
    }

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
        view?.removeFromSuperview()
        view = nil
        wait()
    }

    /// Goes back to waiting for the boat. The page is asked for once it is there.
    func wait() {
        isDue = true
        startWaiting()
    }

    private func startWaiting() {
        failure = nil
        isLoading = true
        attempt += 1
    }

    func reload() {
        startWaiting()
        if hasArrived { view?.reload() } else if let start { view?.load(URLRequest(url: start)) }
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

    private func fail(_ error: any Error) {
        // Going somewhere else before a page has loaded isn't a failure.
        guard (error as NSError).code != NSURLErrorCancelled, (error as NSError).domain == NSURLErrorDomain else { return }
        isLoading = false
        failure = error.localizedDescription
    }
}

extension WebAppPage: WKNavigationDelegate, WKUIDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = action.request.url, action.targetFrame?.isMainFrame != false else { return .allow }
        if isOurs(url) || url.scheme == "about" || url.scheme == "blob" { return .allow }
        // Only something someone touched may leave the app. A page can't send them away on its own.
        if action.navigationType == .linkActivated, ["http", "https", "mailto", "tel"].contains(url.scheme) { openElsewhere(url) }
        return .cancel
    }

    /// A link made for a new tab opens here, or in the browser when it leads elsewhere.
    func webView(
        _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if let url = action.request.url {
            if isOurs(url) { webView.load(action.request) } else if ["http", "https"].contains(url.scheme) { openElsewhere(url) }
        }
        return nil
    }

    func webView(
        _ webView: WKWebView, respondTo challenge: URLAuthenticationChallenge
    ) async -> (URLSession.AuthChallengeDisposition, URLCredential?) {
        guard let link, challenge.protectionSpace.host == start?.host() else { return (.performDefaultHandling, nil) }
        return link.trust.answer(challenge)
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        hasArrived = true
        isLoading = false
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error) { fail(error) }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error) { fail(error) }

    /// The system stops a page that uses too much memory, which leaves it blank.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { reload() }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async {
        _ = await ask(message, choices: [("OK", true)])
    }

    func webView(
        _ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo
    ) async -> Bool { await ask(message, choices: [("Cancel", false), ("OK", true)]) }

    private func ask(_ message: String, choices: [(String, Bool)]) async -> Bool {
        guard var presenter = view?.window?.rootViewController else { return false }
        while let next = presenter.presentedViewController { presenter = next }
        return await withCheckedContinuation { answered in
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            for (title, answer) in choices {
                alert.addAction(UIAlertAction(title: title, style: answer ? .default : .cancel) { _ in answered.resume(returning: answer) })
            }
            presenter.present(alert, animated: true)
        }
    }
}
