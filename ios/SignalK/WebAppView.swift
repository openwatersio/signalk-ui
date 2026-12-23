import SignalKCore
import SignalKServer
import SwiftUI
import WebKit

/// An app from the boat, with the whole screen but for the way back.
struct WebAppView: View {
    let app: WebApp
    @Environment(Session.self) private var session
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
                    Button("Try again") { page.reload() }.buttonStyle(.borderedProminent)
                }
            } else {
                WebPageView(page: page).ignoresSafeArea(edges: [.horizontal, .bottom]).reddenedAtNight(isNight)
                if page.isLoading { ProgressView() }
            }
        }
        .navigationTitle(app.name)
        .navigationBarTitleDisplayMode(.inline)
        .toolbarVisibility(.hidden, for: .tabBar)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Reload", systemImage: "arrow.clockwise") { page.reload() }
            }
        }
        // The sign-in goes to the page only while the right boat is known to be at its address.
        .task(id: "\(session.link?.address ?? "") \(session.token ?? "")") {
            page.openElsewhere = { openURL($0) }
            await page.follow(session, app: app)
        }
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
    private(set) var isLoading = true
    private(set) var failure: String?
    @ObservationIgnored var openElsewhere: (URL) -> Void = { _ in }
    @ObservationIgnored private var link: Connection?
    @ObservationIgnored private var start: URL?
    /// Who the page was opened as. It holds what that person could see, so it never outlasts them.
    @ObservationIgnored private var token: String?

    /// The name the server's own sign-in uses for its cookie.
    private static let cookie = "JAUTHENTICATION"

    func follow(_ session: Session, app: WebApp) async {
        let store = WKWebsiteDataStore(forIdentifier: session.id)
        for cookie in await store.httpCookieStore.allCookies() where cookie.name == Self.cookie {
            await store.httpCookieStore.deleteCookie(cookie)
        }
        guard let link = session.link, let url = URL(string: link.address + app.open), let host = url.host() else { return }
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
        guard view == nil || hasMoved else { return }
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
        start = url
        view?.load(URLRequest(url: url))
    }

    /// Takes out what the last person's web apps had fetched, and every cookie, since an app can keep a sign-in of its
    /// own. Settings an app saved stay, as in a browser.
    static func forgetSignIn(_ server: UUID) async {
        let store = WKWebsiteDataStore(forIdentifier: server)
        let settings: Set = [WKWebsiteDataTypeLocalStorage, WKWebsiteDataTypeIndexedDBDatabases]
        await store.removeData(ofTypes: WKWebsiteDataStore.allWebsiteDataTypes().subtracting(settings), modifiedSince: .distantPast)
    }

    private func close() {
        view?.stopLoading()
        view?.removeFromSuperview()
        view = nil
        isLoading = true
        failure = nil
    }

    func reload() {
        failure = nil
        isLoading = true
        if let view, view.url != nil { view.reload() } else if let start { view?.load(URLRequest(url: start)) }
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

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { isLoading = false }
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
