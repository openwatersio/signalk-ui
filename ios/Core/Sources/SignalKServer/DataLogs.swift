#if canImport(Darwin)
import Foundation
import SignalKCore

/// The files that connections and plugins record. Nothing is kept here: a page reads the list, and saves a file when asked.
extension Session {
    public func dataLogs() async throws -> [String] {
        guard let names = DataLogs.listed(try await reachable().json(DataLogs.listPath)) else {
            throw ServerError(status: nil, message: "The server answered with something else.")
        }
        return names
    }

    /// One file, saved where the system keeps what is temporary. The caller moves or removes it.
    public func dataLog(named name: String) async throws -> URL { try await reachable().file(DataLogs.path(of: name)) }

    /// Every file in one, as the server packs them.
    public func allDataLogs() async throws -> URL { try await reachable().file(DataLogs.allPath) }
}
#endif
