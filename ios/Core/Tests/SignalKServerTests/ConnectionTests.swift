#if canImport(Darwin)
import CryptoKit
import Foundation
import Synchronization
import Testing

@testable import SignalKServer

@Suite(.timeLimit(.minutes(1))) struct ConnectionTests {
    /// The system says so again when the connection is closed on hearing it, which is what the app does.
    @Test func hearsThatAConnectionDroppedDuringACheck() async throws {
        let server = try Silent()
        defer { server.stop() }
        // Only a closing that comes before the system has cleaned up counts, so this closes many at once, as quickly as the app.
        try await withThrowingTaskGroup(of: Bool.self) { checks in
            for _ in 0..<60 {
                checks.addTask(priority: .high) {
                    let link = Connection(address: server.address)
                    defer { withExtendedLifetime(link) {} }
                    let socket = try link.stream()
                    socket.resume()
                    _ = try await socket.next()
                    let answers = await socket.answers()
                    socket.cancel()
                    try await Task.sleep(for: .milliseconds(300))
                    return answers
                }
            }
            await server.expect(60)
            // Time for the last ping to leave.
            try await Task.sleep(for: .milliseconds(200))
            #expect(server.stop() == 60)
            for try await answers in checks { #expect(!answers) }
        }
        try await Task.sleep(for: .milliseconds(200))
    }

    /// The system may never say what became of a ping.
    @Test func stopsWaitingWhenToldTo() async throws {
        let server = try Silent()
        defer { server.stop() }
        let link = Connection(address: server.address)
        let socket = try link.stream()
        socket.resume()
        _ = try await socket.next()
        let isOver = Mutex(false)
        let check = Task {
            defer { isOver.withLock { $0 = true } }
            return await socket.answers()
        }
        try await Task.sleep(for: .milliseconds(200))
        #expect(!isOver.withLock { $0 })
        check.cancel()
        #expect(await !check.value)
        socket.cancel()
    }
}

/// A server that opens live connections and never answers on them. It uses plain sockets, because only those can be reset, as
/// when a boat's server dies.
private final class Silent: Sendable {
    private let listener: Int32
    /// None once it has stopped.
    private let connections = Mutex<[Int32]?>([])
    let address: String

    init() throws {
        let listener = socket(AF_INET, SOCK_STREAM, 0)
        var place = sockaddr_in()
        place.sin_family = sa_family_t(AF_INET)
        place.sin_addr.s_addr = inet_addr("127.0.0.1")
        var size = socklen_t(MemoryLayout<sockaddr_in>.size)
        let isListening = withUnsafeMutablePointer(to: &place) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) {
                bind(listener, $0, size) == 0 && listen(listener, 128) == 0 && getsockname(listener, $0, &size) == 0
            }
        }
        self.listener = listener
        guard isListening else { throw POSIXError(.EADDRNOTAVAIL) }
        address = "http://127.0.0.1:\(UInt16(bigEndian: place.sin_port))"
        Thread.detachNewThread { [self] in
            while case let connection = accept(listener, nil, nil), connection >= 0 { open(connection) }
        }
    }

    private func open(_ connection: Int32) {
        var request = ""
        var buffer = [UInt8](repeating: 0, count: 4096)
        while !request.contains("\r\n\r\n") {
            let count = recv(connection, &buffer, buffer.count, 0)
            guard count > 0 else { return reset(connection) }
            request += String(decoding: buffer.prefix(count), as: UTF8.self)
        }
        let lines = request.split(separator: "\r\n")
        let name = "sec-websocket-key: "
        let key = lines.first { $0.lowercased().hasPrefix(name) }?.dropFirst(name.count) ?? ""
        let accept = Data(Insecure.SHA1.hash(data: Data("\(key)258EAFA5-E914-47DA-95CA-C5AB0DC85B11".utf8))).base64EncodedString()
        let answer = "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: \(accept)\r\n\r\n"
        let message: [UInt8] = Array(answer.utf8) + [0x81, 2] + Array("{}".utf8)
        send(connection, message, message.count, 0)
        let isKept = connections.withLock { all in
            all?.append(connection)
            return all != nil
        }
        if !isKept { reset(connection) }
    }

    private func reset(_ connection: Int32) {
        var now = linger(l_onoff: 1, l_linger: 0)
        setsockopt(connection, SOL_SOCKET, SO_LINGER, &now, socklen_t(MemoryLayout<linger>.size))
        close(connection)
    }

    /// Waits until this many have connected, though not for long.
    func expect(_ count: Int) async {
        let end = Date.now + 20
        while connections.withLock({ $0?.count ?? 0 }) < count, Date.now < end { try? await Task.sleep(for: .milliseconds(20)) }
    }

    /// Resets every connection, and says how many there were.
    @discardableResult func stop() -> Int {
        let all = connections.withLock { all in
            defer { all = nil }
            return all
        }
        guard let all else { return 0 }
        all.forEach(reset)
        close(listener)
        return all.count
    }
}
#endif
