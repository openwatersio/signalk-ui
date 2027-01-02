#if canImport(Darwin)
import Foundation
import SignalKCore

/// A backup the server has unpacked and looked at. It remembers one for 15 minutes.
public struct CheckedBackup: Sendable {
    public let names: [String]
    /// Tells the server which backup it is, as a browser would.
    fileprivate let cookie: String?
}

extension Session {
    /// A new backup, saved where the system keeps what is temporary. The caller moves or removes it.
    public func backup(includingPlugins: Bool) async throws -> URL { try await reachable().file(Backups.path(includingPlugins: includingPlugins)) }

    /// Has the server unpack a backup and say what is in it.
    public func check(backup file: URL) async throws -> CheckedBackup {
        // Another backup is another restore, and the last one's end must not show as its own.
        restoring.forget()
        // The server answers a wrong name while the file is still on its way, which a large one turns into a lost connection.
        guard Backups.isName(file.lastPathComponent) else { throw ServerError(status: nil, message: Backups.naming) }
        // The server says nothing while it unpacks, which can take minutes for one with plugins on a small computer.
        let (answer, cookies) = try await reachable().send(file: file, as: "file", to: Backups.checkPath, within: 600)
        guard let names = Backups.contents(answer) else { throw ServerError(status: nil, message: "The server answered with something else.") }
        return CheckedBackup(names: names, cookie: cookies.first { $0.name == "restoreSession" }.map { "\($0.name)=\($0.value)" })
    }

    /// The page has shown how the last restore ended. One that is still working stays.
    public func forgetRestore() { if !restoring.isWorking { restoring.forget() } }

    /// Starts to put back what was chosen. `restoring` says how that goes.
    ///
    /// - Parameter limit: How long to wait for the connection that says how it goes, in seconds, which is tried again every
    ///   few seconds while it is down. Also how long to wait for a word there when no answer came.
    public func restore(_ names: [String], from backup: CheckedBackup, within limit: Double = 10) async throws {
        restoring.ask()
        do {
            try await wait(limit) { hearsEvents }
            guard hearsEvents else { throw ServerError(status: nil, message: "Can’t reach the server.") }
            let link = try reachable()
            // What came before the connection was there is not about this one.
            restoring.ask()
            do {
                _ = try await link.json(Backups.restorePath, method: "POST", body: Backups.request(restoring: names), cookie: backup.cookie)
                restoring.accept()
            } catch let error as ServerError where error.status == nil {
                restoring.missAnswer()
                try await wait(limit) { !restoring.isUnanswered }
                if restoring.isUnanswered { restoring.lose() }
            }
        } catch {
            restoring.forget()
            throw error
        }
    }

    private func wait(_ limit: Double, for isThere: () -> Bool) async throws {
        let end = ContinuousClock.now + .seconds(limit)
        while !isThere(), ContinuousClock.now < end { try await Task.sleep(for: .milliseconds(100)) }
    }
}
#endif
