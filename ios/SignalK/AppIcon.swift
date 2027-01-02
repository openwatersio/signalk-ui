import SignalKCore
import SignalKServer
import SwiftUI
import WebKit

/// An app's own icon, or a plain one when it has none or it won't load.
struct AppIcon: View {
    let app: WebApp
    @Environment(Session.self) private var session
    @Environment(\.isNight) private var isNight
    @ScaledMetric private var size: Double
    @State private var image: UIImage?

    init(app: WebApp, size: Double = 60) {
        self.app = app
        _size = ScaledMetric(wrappedValue: size, relativeTo: .caption)
    }

    var body: some View {
        ZStack {
            if let image {
                // A logo drawn for a white page disappears on a dark one, so the tile is white.
                Color.white
                Image(uiImage: image).resizable().scaledToFill()
            } else {
                Color(.tertiarySystemFill)
                Image(systemName: "puzzlepiece.extension").font(.system(size: size * 0.4)).foregroundStyle(.secondary)
            }
        }
        .frame(width: size, height: size)
        .clipShape(.rect(cornerRadius: size * 0.22, style: .continuous))
        .reddenedAtNight(isNight)
        .accessibilityHidden(true)
        .task(id: "\(app.icon ?? "") \(session.link == nil)") {
            guard image == nil, let icon = app.icon, let link = session.link else { return }
            image = await AppIcons.image(icon, of: session.id, from: link)
        }
    }
}

/// Icons already drawn, so moving around doesn't fetch them again.
enum AppIcons {
    private static let drawn = NSCache<NSString, UIImage>()

    static func image(_ path: String, of server: UUID, from link: Connection) async -> UIImage? {
        // Two boats can have one address, on networks of their own.
        let key = "\(server) \(path)" as NSString
        if let image = drawn.object(forKey: key) { return image }
        // The server's own address for a plugin's picture ends in a question, which stays one.
        let parts = path.split(separator: "?", maxSplits: 1, omittingEmptySubsequences: false)
        guard let file = String(parts[0]).addingPercentEncoding(withAllowedCharacters: .urlPathAllowed) else { return nil }
        let asked = parts.count > 1 ? String(parts[1]).addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) : nil
        guard let data = try? await link.data(asked.map { "\(file)?\($0)" } ?? file) else { return nil }
        var image = await UIImage(data: data)?.byPreparingThumbnail(ofSize: CGSize(width: 180, height: 180))
        if image == nil, file.lowercased().hasSuffix(".svg") { image = await VectorDrawing.draw(data) }
        if let image { drawn.setObject(image, forKey: key) }
        return image
    }

    /// One that isn't on the boat, such as a picture the plugin store names. Nothing of the boat's sign-in goes with the request.
    static func image(at address: URL) async -> UIImage? {
        let key = address.absoluteString as NSString
        if let image = drawn.object(forKey: key) { return image }
        guard let data = await read(address) else { return nil }
        var image = await UIImage(data: data)?.byPreparingThumbnail(ofSize: CGSize(width: 180, height: 180))
        if image == nil, address.path.lowercased().hasSuffix(".svg") { image = await VectorDrawing.draw(data) }
        if let image { drawn.setObject(image, forKey: key) }
        return image
    }

    /// Keeps no cookies and signs in nowhere, so a site that serves pictures learns nothing from one request to the next.
    private static let elsewhere: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.urlCredentialStorage = nil
        configuration.urlCache = nil
        configuration.timeoutIntervalForRequest = 15
        configuration.timeoutIntervalForResource = 30
        return URLSession(configuration: configuration)
    }()

    /// More than any icon needs, in bytes.
    private static let largest = 2_000_000

    /// What is at an address, unless it is larger than an icon. It stops listening once it is.
    private static func read(_ address: URL) async -> Data? {
        guard let (bytes, answer) = try? await elsewhere.bytes(from: address), answer.expectedContentLength <= largest else { return nil }
        var data = Data()
        do {
            for try await byte in bytes {
                guard data.count < largest else { return nil }
                data.append(byte)
            }
        } catch { return nil }
        return data
    }
}

/// Draws an SVG, which only a web view can do. As a picture inside a page it can't run scripts or fetch anything.
private final class VectorDrawing: NSObject, WKNavigationDelegate {
    private var finished: CheckedContinuation<Void, Never>?

    static func draw(_ data: Data) async -> UIImage? {
        let side = 180.0
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.defaultWebpagePreferences.allowsContentJavaScript = false
        let view = WKWebView(frame: CGRect(x: 0, y: 0, width: side, height: side), configuration: configuration)
        view.isOpaque = false
        view.backgroundColor = .clear
        let drawing = VectorDrawing()
        view.navigationDelegate = drawing
        await withCheckedContinuation { finished in
            drawing.finished = finished
            view.loadHTMLString(
                """
                <meta name="viewport" content="width=\(Int(side))"><style>*{margin:0}body{background:transparent}</style>\
                <img style="width:100vw;height:100vh;object-fit:cover" src="data:image/svg+xml;base64,\(data.base64EncodedString())">
                """, baseURL: nil)
        }
        // The view doesn't keep its delegate.
        withExtendedLifetime(drawing) {}
        return try? await view.takeSnapshot(configuration: nil)
    }

    private func finish() {
        finished?.resume()
        finished = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { finish() }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: any Error) { finish() }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: any Error) { finish() }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { finish() }
}
