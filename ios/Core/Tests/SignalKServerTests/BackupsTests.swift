#if canImport(Darwin)
import Foundation
import Network
import Synchronization
import Testing

@testable import SignalKCore
@testable import SignalKServer

@Suite(.timeLimit(.minutes(1))) struct BackupsTests {
    private func file(named name: String, _ bytes: Data) throws -> URL {
        let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appending(path: name)
        try bytes.write(to: file)
        return file
    }

    @Test func sendsAFileAsAFormAndKeepsTheCookie() async throws {
        let server = try await Fake("HTTP/1.1 200 OK\r\nContent-Type: text/plain\r\nSet-Cookie: restoreSession=17_ab; Path=/; HttpOnly; SameSite=Strict\r\n", #"["settings.json"]"#)
        // More than is copied at a time, with bytes that are no text.
        let bytes = Data((0..<3_000_000).map { UInt8(truncatingIfNeeded: $0 &* 31) })
        let file = try file(named: "signalk-\"Jan\".backup", bytes)
        defer { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
        let link = Connection(address: server.address, token: "secret")
        let (answer, cookies) = try await link.send(file: file, as: "file", to: Backups.checkPath, within: 30)
        #expect(Backups.contents(answer) == ["settings.json"])
        #expect(cookies.map { "\($0.name)=\($0.value)" } == ["restoreSession=17_ab"])

        let asked = try #require(server.asked.first)
        #expect(asked.head.hasPrefix("POST /skServer/validateBackup HTTP/1.1\r\n"))
        #expect(asked.head.contains("Authorization: Bearer secret\r\n"))
        let boundary = try #require(asked.head.firstMatch(of: /multipart\/form-data; boundary=([^\r]+)/)).1
        let start = "--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"signalk-%22Jan%22.backup\"\r\nContent-Type: application/octet-stream\r\n\r\n"
        #expect(asked.body == Data(start.utf8) + bytes + Data("\r\n--\(boundary)--\r\n".utf8))
        #expect(!FileManager.default.fileExists(atPath: Connection.kept().appending(path: String(boundary)).path))
    }

    @Test func removesWhatWasOnItsWayWhenTheAppWasClosed() async throws {
        let server = try await Fake("HTTP/1.1 200 OK\r\nContent-Disposition: attachment; filename=\"signalk-1.backup\"\r\n", "zip")
        let saved = try await Connection(address: server.address).file("/skServer/backup")
        defer { try? FileManager.default.removeItem(at: saved.deletingLastPathComponent()) }
        #expect(saved.deletingLastPathComponent().deletingLastPathComponent().path == Connection.kept().path)

        // In a folder of its own, since other tests have files on their way.
        let files = FileManager.default, temporary = files.temporaryDirectory.appending(path: UUID().uuidString)
        defer { try? files.removeItem(at: temporary) }
        let left = Connection.kept(in: temporary).appending(path: "1")
        try files.createDirectory(at: left, withIntermediateDirectories: true)
        for file in [left.appending(path: "signalk-1.backup"), temporary.appending(path: "CFNetworkDownload_a.tmp"), temporary.appending(path: "other")] {
            try Data("zip".utf8).write(to: file)
        }
        Connection.removeLeftovers(in: temporary)
        #expect(try files.contentsOfDirectory(atPath: temporary.path) == ["other"])
    }

    @Test func sendsTheCookieWithARequest() async throws {
        let server = try await Fake("HTTP/1.1 202 Accepted\r\n", "")
        let link = Connection(address: server.address)
        _ = try await link.json(Backups.restorePath, method: "POST", body: Backups.request(restoring: ["resources/"]), cookie: "restoreSession=17_ab")
        let asked = try #require(server.asked.first)
        #expect(asked.head.contains("Cookie: restoreSession=17_ab\r\n"))
        #expect(String(decoding: asked.body, as: UTF8.self) == #"{"resources/":true}"#)
    }

    @MainActor private func session() -> Session {
        Session(SavedServer(name: "Boat", arrival: Arrival(address: "http://127.0.0.1:9", vessel: "vessels.a")), secrets: NoSecrets())
    }

    /// An earlier restore's end is among what the server repeats first.
    @MainActor @Test func hearsEventsOnceTheServerHasRepeatedItsLast() throws {
        let session = session(), link = Connection(address: "http://127.0.0.1:9")
        let socket = try link.stream()
        defer { socket.cancel() }
        for kind in ["VESSEL_INFO", "RESTORESTATUS"] {
            session.noteOpening(of: socket, by: .object(["type": .string(kind)]))
            #expect(!session.hearsEvents)
        }
        session.noteOpening(of: socket, by: .object(["type": "DEBUG_SETTINGS"]))
        #expect(session.hearsEvents)
    }

    @MainActor @Test func forgetsARestoreOnlyOnceItIsOver() throws {
        let session = session()
        session.restoring.ask()
        session.restoring.accept()
        session.forgetRestore()
        #expect(session.restoring.isWorking)
        session.restoring.lose()
        #expect(session.restoring.problem != nil)
        session.forgetRestore()
        #expect(session.restoring.problem == nil)
    }

    /// Without a boat to ask, so nothing was sent.
    @MainActor @Test func refusesAFileOfAnotherNameBeforeSendingIt() async throws {
        let session = session()
        await #expect(throws: ServerError(status: nil, message: "A backup’s name starts with “signalk-” and ends with “.backup”.")) {
            _ = try await session.check(backup: URL(filePath: "/tmp/photos.zip"))
        }
    }

    @Test func givesTheServersWordsForAFileItRefuses() async throws {
        let words = "the backup file does not start with signalk-"
        let server = try await Fake("HTTP/1.1 400 Bad Request\r\nContent-Type: text/html\r\n", words)
        let file = try file(named: "other.backup", Data("zip".utf8))
        defer { try? FileManager.default.removeItem(at: file.deletingLastPathComponent()) }
        let link = Connection(address: server.address)
        await #expect(throws: ServerError(status: 400, message: words)) { try await link.send(file: file, as: "file", to: Backups.checkPath, within: 30) }
    }
}

private struct NoSecrets: Secrets {
    func token(for server: UUID, at address: String) -> String? { nil }
    func setToken(_ token: String?, for server: UUID, at address: String) {}
    func forget(_ server: UUID) {}
}

/// A server that gives every request the same answer, and remembers what it was asked.
private final class Fake: Sendable {
    private let listener: NWListener
    private let requests = Mutex<[(head: String, body: Data)]>([])
    var asked: [(head: String, body: Data)] { requests.withLock { $0 } }
    var address: String { "http://127.0.0.1:\(listener.port!.rawValue)" }

    init(_ head: String, _ body: String) async throws {
        let listener = try NWListener(using: .tcp)
        self.listener = listener
        let answer = Data("\(head)Content-Length: \(body.utf8.count)\r\nConnection: close\r\n\r\n\(body)".utf8)
        let queue = DispatchQueue(label: "fake")
        listener.newConnectionHandler = { [weak self] connection in
            connection.start(queue: queue)
            self?.read(connection, Data(), answer)
        }
        let states = AsyncStream<NWListener.State> { states in listener.stateUpdateHandler = { states.yield($0) } }
        listener.start(queue: queue)
        for await state in states {
            switch state {
            case .ready: return
            case .failed(let error), .waiting(let error): throw error
            default: continue
            }
        }
    }

    deinit { listener.cancel() }

    private func read(_ connection: NWConnection, _ before: Data, _ answer: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 1 << 20) { [weak self] data, _, _, _ in
            guard let self, let data else { return connection.cancel() }
            let all = before + data
            guard let end = all.firstRange(of: Data("\r\n\r\n".utf8)) else { return read(connection, all, answer) }
            let head = String(decoding: all[..<end.upperBound], as: UTF8.self)
            let length = head.firstMatch(of: /Content-Length: (\d+)/).flatMap { Int($0.1) } ?? 0
            guard all.count - end.upperBound >= length else { return read(connection, all, answer) }
            requests.withLock { $0.append((head, Data(all[end.upperBound...]))) }
            connection.send(content: answer, contentContext: .finalMessage, isComplete: true, completion: .idempotent)
        }
    }
}
#endif
