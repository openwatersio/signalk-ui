#if canImport(Darwin)
import Foundation
import SignalKCore

public struct ServerError: Error, Sendable, Equatable {
    /// The HTTP status, or nothing when the server didn't answer.
    public let status: Int?
    public let message: String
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
    func fetch(
        _ path: String, method: String = "GET", body: JSON? = nil, cookie: String? = nil, within limit: TimeInterval? = nil
    ) async throws -> (data: Data, response: HTTPURLResponse) {
        var request = try request(path)
        request.httpMethod = method
        if let limit { request.timeoutInterval = limit }
        if let cookie { request.setValue(cookie, forHTTPHeaderField: "Cookie") }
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
    public func json(
        _ path: String, method: String = "GET", body: JSON? = nil, cookie: String? = nil, within limit: TimeInterval? = nil
    ) async throws -> JSON {
        Self.json(in: try await data(path, method: method, body: body, cookie: cookie, within: limit))
    }

    public func data(
        _ path: String, method: String = "GET", body: JSON? = nil, cookie: String? = nil, within limit: TimeInterval? = nil
    ) async throws -> Data {
        try await accepted { try await fetch(path, method: method, body: body, cookie: cookie, within: limit) }.data
    }

    private static func json(in data: Data) -> JSON { (try? JSON.parse(data)) ?? .string(String(decoding: data, as: UTF8.self)) }

    /// What the server answered when it did what it was asked, or its own words for why it didn't.
    private func accepted(_ ask: () async throws -> (data: Data, response: HTTPURLResponse)) async throws -> (data: Data, response: HTTPURLResponse) {
        let data: Data, response: HTTPURLResponse
        do {
            (data, response) = try await ask()
        } catch let error as ServerError {
            throw error
        } catch {
            if Task.isCancelled { throw CancellationError() }
            throw ServerError(status: nil, message: "Can’t reach the server.")
        }
        guard (200..<300).contains(response.statusCode) else {
            throw ServerError(status: response.statusCode, message: Self.message(in: data, status: response.statusCode))
        }
        return (data, response)
    }

    /// Where files are on their way to or from a server.
    static func kept(in temporary: URL = .temporaryDirectory) -> URL { temporary.appending(path: "Boat files", directoryHint: .isDirectory) }

    /// Removes the files that were on their way when the app was last closed. A backup holds the boat's users and keys. For
    /// when nothing is on its way yet.
    public static func removeLeftovers(in temporary: URL = .temporaryDirectory) {
        try? FileManager.default.removeItem(at: kept(in: temporary))
        // What has come so far of a download is in a file of the system's.
        let names = (try? FileManager.default.contentsOfDirectory(atPath: temporary.path)) ?? []
        for name in names where name.hasPrefix("CFNetworkDownload_") { try? FileManager.default.removeItem(at: temporary.appending(path: name)) }
    }

    /// Sends a file as the one field of a form, and gives the cookies that came with the answer. Nothing of the file is held
    /// in memory, since a backup can be large.
    @concurrent
    func send(file: URL, as field: String, to path: String, within limit: TimeInterval) async throws -> (answer: JSON, cookies: [HTTPCookie]) {
        let boundary = UUID().uuidString
        var request = try request(path)
        request.httpMethod = "POST"
        request.timeoutInterval = limit
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        let form = Self.kept().appending(path: boundary)
        defer { try? FileManager.default.removeItem(at: form) }
        do {
            try FileManager.default.createDirectory(at: Self.kept(), withIntermediateDirectories: true)
            try Self.write(file, as: field, between: boundary, to: form)
        } catch {
            if Task.isCancelled { throw CancellationError() }
            throw ServerError(status: nil, message: error.localizedDescription)
        }
        let (data, response) = try await accepted { [request] in
            let (data, response) = try await session.upload(for: request, fromFile: form)
            guard let response = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
            return (data, response)
        }
        let headers = response.allHeaderFields as? [String: String] ?? [:]
        return (Self.json(in: data), request.url.map { HTTPCookie.cookies(withResponseHeaderFields: headers, for: $0) } ?? [])
    }

    private static func write(_ file: URL, as field: String, between boundary: String, to form: URL) throws {
        // As a browser writes a name that would end the header early.
        let name = file.lastPathComponent.replacing("\"", with: "%22").replacing("\r", with: "%0D").replacing("\n", with: "%0A")
        let from = try FileHandle(forReadingFrom: file)
        defer { try? from.close() }
        try Data().write(to: form)
        let to = try FileHandle(forWritingTo: form)
        defer { try? to.close() }
        let head = "--\(boundary)\r\nContent-Disposition: form-data; name=\"\(field)\"; filename=\"\(name)\"\r\nContent-Type: application/octet-stream\r\n\r\n"
        try to.write(contentsOf: Data(head.utf8))
        while try autoreleasepool(invoking: {
            guard let part = try from.read(upToCount: 1 << 20), !part.isEmpty else { return false }
            try to.write(contentsOf: part)
            return true
        }) { try Task.checkCancellation() }
        try to.write(contentsOf: Data("\r\n--\(boundary)--\r\n".utf8))
    }

    /// Saves a file the server has where the system keeps what is temporary, under the name the server gives it. The caller
    /// moves or removes it. Nothing of it is held in memory, since a data log or a backup can be large.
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
        let folder = Self.kept().appending(path: UUID().uuidString)
        let named = folder.appending(path: response.suggestedFilename ?? saved.lastPathComponent)
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            try FileManager.default.moveItem(at: saved, to: named)
        } catch { throw ServerError(status: nil, message: "Couldn’t save the file") }
        return named
    }

    private static func message(in data: Data, status: Int) -> String {
        let json = try? JSON.parse(data)
        if let message = json?["message"]?.string ?? json?["error"]?.string { return message }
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
