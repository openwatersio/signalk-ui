#if canImport(Darwin)
import Foundation
import SignalKCore

/// Which source Signal K prefers when several report the same thing. Nothing is kept here: a page reads it, and reads it again
/// after a change.
extension Session {
    private static let prioritiesPath = "/skServer/priorities"
    private static let coursePath = "/signalk/v2/api/vessels/self/navigation/course/_config/apiOnly"
    private static let other = ServerError(status: nil, message: "The server answered with something else.")

    private func reachedNow() throws -> Connection {
        guard let link else { throw ServerError(status: nil, message: "Can’t reach the server.") }
        return link
    }

    /// The order as the server keeps it, whole, since saving replaces all of it.
    public func priorities() async throws -> JSON {
        let saved = try await reachedNow().json(Self.prioritiesPath)
        guard saved.object != nil else { throw Self.other }
        return saved
    }

    /// The sources that report the same values now, with the saved order of those that have one.
    public func sourceGroups() async throws -> [SourceGroup] {
        guard let groups = SourceGroup.all(try await reachedNow().json("/skServer/reconciledGroups")) else { throw Self.other }
        return groups
    }

    /// The names people gave sources, by source. A boat without any has none to show, so a failure reads as none.
    public func sourceNames() async -> [String: String] {
        guard let names = try? await reachedNow().json("/skServer/sourceAliases").object else { return [:] }
        return Dictionary(uniqueKeysWithValues: names.entries.compactMap { name in name.value.string.map { (name.key, $0) } })
    }

    /// Takes effect right away.
    public func save(priorities: JSON) async throws { _ = try await reachedNow().data(Self.prioritiesPath, method: "PUT", body: priorities) }

    /// Whether only apps can set the course, and not a chart plotter. Nothing from a server that has no such setting.
    public func ignoresInstrumentCourses() async throws -> Bool? {
        guard let course = try await reachedNow().json("/skServer/settings")["courseApi"]?.object else { return nil }
        return course["apiOnly"]?.bool == true
    }

    /// Ignoring them clears a course that an instrument set, right away.
    public func ignoreInstrumentCourses(_ ignores: Bool) async throws {
        _ = try await reachedNow().data(Self.coursePath, method: ignores ? "POST" : "DELETE")
    }
}
#endif
