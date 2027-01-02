#if canImport(Darwin)
import Foundation
import SignalKCore

public struct ServerError: Error, Sendable, Equatable {
    /// The HTTP status, or nothing when the server didn't answer.
    public let status: Int?
    public let message: String
    /// The answer, when it was JSON. Each of Signal K's routes has its own shape for turning a request away, which a
    /// page or plain text from something in between doesn't have.
    public var answer: JSON?

    public init(status: Int?, message: String) { (self.status, self.message) = (status, message) }

    public static func == (one: ServerError, other: ServerError) -> Bool { one.status == other.status && one.message == other.message }
}

/// Requests to one server at one address.
public final class Connection: Sendable {
    /// Such as http://signalk.local:3000.
    public let address: String
    public let trust: Trust
    private let token: String?
    private let session: URLSession

    static let patience: TimeInterval = 5

    /// - Parameters:
    ///   - token: Only for an address where the right boat has answered.
    ///   - certificate: The fingerprint remembered for this address.
    public init(address: String, token: String? = nil, certificate: String? = nil) {
        self.address = address
        self.token = token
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
            var error = ServerError(status: response.statusCode, message: Self.message(in: data, status: response.statusCode))
            error.answer = try? JSON.parse(data)
            throw error
        }
        return data
    }

    /// What an answer in JSON says went wrong. Signal K says it in a field, or as nothing but the words.
    private static func words(in json: JSON?) -> String? {
        json?["message"]?.string ?? json?["error"]?.string ?? json?.string.flatMap { $0.isEmpty || $0.hasPrefix("<") ? nil : $0 }
    }

    /// Saves a file the server has where the system keeps what is temporary, under the name the server gives it. The caller
    /// moves or removes it. Nothing of it is held in memory, since a data log can be large.
    public func file(_ path: String) async throws -> URL {
        let saved: URL, answer: URLResponse
        do {
            (saved, answer) = try await session.download(for: try request(path))
        } catch let error as ServerError {
            throw error
        } catch {
            if Task.isCancelled { throw CancellationError() }
            throw ServerError(status: nil, message: "Can’t reach the server.")
        }
        guard let response = answer as? HTTPURLResponse, (200..<300).contains(response.statusCode) else {
            let status = (answer as? HTTPURLResponse)?.statusCode ?? 0
            let words = (try? Data(contentsOf: saved)) ?? Data()
            try? FileManager.default.removeItem(at: saved)
            throw ServerError(status: status, message: Self.message(in: words, status: status))
        }
        // In a folder of its own, so two files of one name don't meet.
        let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        let named = folder.appending(path: response.suggestedFilename ?? saved.lastPathComponent)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try FileManager.default.moveItem(at: saved, to: named)
        } catch { throw ServerError(status: nil, message: "Couldn’t save the file") }
        return named
    }

    private static func message(in data: Data, status: Int) -> String {
        let json = try? JSON.parse(data)
        if let message = words(in: json) { return message }
        let text = String(decoding: data.prefix(200), as: UTF8.self)
        return json == nil && !text.isEmpty && !text.hasPrefix("<") ? text : HTTPURLResponse.localizedString(forStatusCode: status)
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
