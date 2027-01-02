#if canImport(Darwin)
import Foundation
import SignalKCore

/// A plugin that can't start until someone fills in its settings.
public struct NeedsSettings: Error, Sendable, Equatable {}

extension Session {
    private static let pluginsPath = "/skServer/plugins"

    /// Enables or disables a plugin, and leaves the rest of what is saved for it as it is by now.
    ///
    /// - Parameter id: The plugin's own ID, not its package's.
    /// - Throws: `NeedsSettings` when it has never been set up and its defaults aren't enough to start with.
    public func setEnabled(_ isEnabled: Bool, plugin id: String) async throws {
        let link = try reachable()
        // A save replaces everything saved for the plugin, and someone else can have changed it since the list was read.
        let now = try await link.json(Self.pluginsPath).array?.first { $0["id"]?.string == id }
        guard self.link === link else { throw CancellationError() }
        var options = now?["data"]?.object ?? JSON.Object()
        options["enabled"] = .bool(isEnabled)
        if isEnabled, (options["configuration"] ?? .null) == .null {
            // Many plugins crash when started without any settings, so a first start gets the defaults.
            guard let configuration = SchemaForm.startingConfiguration(now?["schema"]) else { throw NeedsSettings() }
            options["configuration"] = configuration
        }
        // Signal K has an address for each plugin, and matches it as written: a hyphen can't be sent as %2D.
        let allowed = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.!~*'()")
        let part = id.addingPercentEncoding(withAllowedCharacters: allowed) ?? id
        _ = try await link.data("\(Self.pluginsPath)/\(part)/config", method: "POST", body: .object(options))
        guard self.link === link else { return }
        // It shows at once, also when a list that was on its way from before the change arrives after it.
        var next = plugins
        next.hear(saved: .object(options), plugin: id)
        plugins = next
        // Turning a plugin on or off changes which web apps the server lists.
        await readLists(link)
    }
}
#endif
