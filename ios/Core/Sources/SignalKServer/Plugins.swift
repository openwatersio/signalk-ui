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
        try await change(plugin: id) { options, now in
            options["enabled"] = .bool(isEnabled)
            if isEnabled, (options["configuration"] ?? .null) == .null {
                // Many plugins crash when started without any settings, so a first start gets the defaults.
                guard let configuration = SchemaForm.startingConfiguration(now["schema"]) else { throw NeedsSettings() }
                options["configuration"] = configuration
            }
        }
    }

    /// Saves a plugin's settings, and leaves the rest of what is saved for it as it is by now. One that has never been
    /// set up and isn't enabled is enabled with them, as the web's "Save and enable" does.
    public func save(configuration: JSON, plugin id: String) async throws {
        try await change(plugin: id) { options, _ in
            if (options["configuration"] ?? .null) == .null, options["enabled"]?.bool != true { options["enabled"] = true }
            options["configuration"] = configuration
        }
    }

    private func change(plugin id: String, _ change: (inout JSON.Object, JSON) throws -> Void) async throws {
        let link = try reachable()
        // A save replaces everything saved for the plugin, and someone else can have changed it since the list was read.
        // Something else can answer in the server's place, and a save made from that would leave the plugin without its settings.
        guard let list = try await link.json(Self.pluginsPath).array, let now = list.first(where: { $0["id"]?.string == id }) else {
            throw Self.noAnswer
        }
        guard self.link === link else { throw CancellationError() }
        var options = now["data"]?.object ?? JSON.Object()
        try change(&options, now)
        // Signal K has an address for each plugin, and matches it as written: a hyphen can't be sent as %2D.
        _ = try await link.data("\(Self.pluginsPath)/\(id.asWebPathPart)/config", method: "POST", body: .object(options))
        guard self.link === link else { return }
        // It shows at once, also when a list that was on its way from before the change arrives after it.
        var next = plugins
        next.hear(saved: .object(options), plugin: id)
        plugins = next
        // Turning a plugin on or off changes which web apps the server lists, and Home shows those.
        async let home: Void = loadHome()
        await readLists(link)
        await home
    }
}
#endif
