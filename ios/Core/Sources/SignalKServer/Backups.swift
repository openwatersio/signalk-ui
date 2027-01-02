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
        // The server says nothing while it unpacks, which can take minutes for one with plugins on a small computer.
        let (answer, cookies) = try await reachable().send(file: file, as: "file", to: Backups.checkPath, within: 600)
        guard let names = Backups.contents(answer) else { throw ServerError(status: nil, message: "The server answered with something else.") }
        return CheckedBackup(names: names, cookie: cookies.first { $0.name == "restoreSession" }.map { "\($0.name)=\($0.value)" })
    }

    /// Starts to put back what was chosen. `restoreStatus` says how that goes.
    public func restore(_ names: [String], from backup: CheckedBackup) async throws {
        let link = try reachable()
        // The server keeps the last restore's, and sends it to every page that connects.
        forgetRestoreStatus()
        _ = try await link.json(Backups.restorePath, method: "POST", body: Backups.request(restoring: names), cookie: backup.cookie)
    }
}
#endif
