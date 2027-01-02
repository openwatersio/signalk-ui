#if canImport(Darwin)
import Foundation
import SignalKCore

public struct ServerError: Error, Sendable, Equatable {
    /// The HTTP status, or nothing when the server didn't answer.
    public let status: Int?
    public let message: String

    /// The server's words for turning a request away are for programs, and one of them is part of a web page. Only a 401
    /// is about who is signed in: Signal K says "Unauthorized" with a 403 to someone who is signed in, too.
    public static func plainly(_ message: String, status: Int?) -> String {
        guard status == 401 else { return message }
        if message == "Unauthorized" || message == "bad auth token" { return "You’re signed out." }
        // The second is what it says to whoever asks for JSON alone, as this app does.
        if message.hasPrefix("You do not have permission") || message == "Permission Denied" { return "You don’t have permission." }
        return message
    }
}

/// Requests to one server at one address.
public final class Connection: Sendable {
    /// Such as http://signalk.local:3000.
    public let address: String
    public let trust: Trust
    private let token: String?
    private let session: URLSession
    /// Hears that the server turned away a request that had a token, which it does once it no longer knows the token.
    private let onRefusal: (@Sendable () -> Void)?

    static let patience: TimeInterval = 5
    /// Where the server says who is signed in.
    static let whoPath = "/skServer/loginStatus"

    /// - Parameters:
    ///   - token: Only for an address where the right boat has answered.
    ///   - certificate: The fingerprint remembered for this address.
    public init(address: String, token: String? = nil, certificate: String? = nil, onRefusal: (@Sendable () -> Void)? = nil) {
        self.address = address
        self.token = token
        self.onRefusal = onRefusal
        trust = Trust(remembered: certificate)
        let configuration = URLSessionConfiguration.ephemeral
        configuration.httpCookieStorage = nil
        configuration.httpShouldSetCookies = false
        configuration.urlCredentialStorage = nil
        configuration.timeoutIntervalForRequest = 30
        session = URLSession(configuration: configuration, delegate: trust, delegateQueue: nil)
    }

    deinit { session.finishTasksAndInvalidate() }

    private func request(_ path: String) throws -> URLRequest {
        guard let url = URL(string: address + path) else { throw ServerError(status: nil, message: "That address can’t be used.") }
        var request = URLRequest(url: url)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        return request
    }

    /// The answer as it came, whatever its status.
    func fetch(_ path: String, method: String = "GET", body: JSON? = nil, within limit: TimeInterval? = nil) async throws
        -> (data: Data, response: HTTPURLResponse) {
        var request = try request(path)
        request.httpMethod = method
        if let limit { request.timeoutInterval = limit }
        if let body {
            request.httpBody = Data(body.text.utf8)
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let (data, response) = try await session.data(for: request)
        guard let response = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        return (data, response)
    }

    /// The server's answer as JSON, or its own words for what went wrong.
    @concurrent
    public func json(_ path: String, method: String = "GET", body: JSON? = nil, within limit: TimeInterval? = nil) async throws -> JSON {
        let data = try await data(path, method: method, body: body, within: limit)
        return (try? JSON.parse(data)) ?? .string(String(decoding: data, as: UTF8.self))
    }

    public func data(_ path: String, method: String = "GET", body: JSON? = nil, within limit: TimeInterval? = nil) async throws -> Data {
        let data: Data, response: HTTPURLResponse
        do {
            (data, response) = try await fetch(path, method: method, body: body, within: limit)
        } catch let error as ServerError {
            throw error
        } catch {
            if Task.isCancelled { throw CancellationError() }
            throw ServerError(status: nil, message: "Can’t reach the server.")
        }
        guard (200..<300).contains(response.statusCode) else {
            // Asking who is signed in is what hearing of a refusal leads to.
            if response.statusCode == 401, token != nil, !path.hasPrefix(Self.whoPath) { onRefusal?() }
            throw ServerError(status: response.statusCode, message: Self.message(in: data, status: response.statusCode))
        }
        return data
    }

    private static func message(in data: Data, status: Int) -> String {
        let json = try? JSON.parse(data)
        if let message = json?["message"]?.string ?? json?["error"]?.string { return ServerError.plainly(message, status: status) }
        let text = String(decoding: data.prefix(200), as: UTF8.self)
        return ServerError.plainly(
            json == nil && !text.isEmpty && !text.hasPrefix("<") ? text : HTTPURLResponse.localizedString(forStatusCode: status), status: status)
    }

    /// The live connection for the boat's data. The caller resumes and closes it.
    func stream(_ query: String = "sendMeta=all&displayUnitsOverride=true") throws -> URLSessionWebSocketTask {
        var request = try request("/signalk/v1/stream?subscribe=none&\(query)")
        request.url = request.url.flatMap { URL(string: "ws" + $0.absoluteString.dropFirst(4)) }
        let socket = session.webSocketTask(with: request)
        // A boat with many sources sends its first update in one message.
        socket.maximumMessageSize = 16 << 20
        return socket
    }
}

extension URLSessionWebSocketTask {
    /// The next message, or nothing when it isn't JSON: the server also sends warnings as plain text.
    @concurrent
    func next() async throws -> JSON? {
        switch try await receive() {
        case .string(let text): try? JSON.parse(text)
        case .data(let data): try? JSON.parse(data)
        @unknown default: nil
        }
    }

    /// Whether the server answers a ping. Cancel the task to stop waiting.
    ///
    /// The system can say what became of a ping more than once: it says it failed when the connection drops, and again when
    /// the socket is closed before that has been cleaned up. That happens on iOS 27.0 and 27.3 and macOS 27.2. On macOS it can
    /// also say nothing at all, when the server closes the connection during a check. So only the first word counts.
    func answers() async -> Bool {
        let words = AsyncStream<Bool> { words in
            sendPing {
                words.yield($0 == nil)
                words.finish()
            }
        }
        return await words.first { _ in true } ?? false
    }
}
#endif
