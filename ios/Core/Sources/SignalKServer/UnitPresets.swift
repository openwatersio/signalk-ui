#if canImport(Darwin)
import Foundation
import Observation
import SignalKCore

/// One preset and what its page needs with it.
public struct UnitPresetRead: Sendable, Equatable {
    /// Nothing when the boat has no such preset.
    public let preset: JSON.Object?
    /// Every preset, as the server lists them.
    public let list: JSON
    /// The server's units, when they could be read.
    public let definitions: JSON?
    /// The default, when it could be read.
    public let boat: String?

    public init(preset: JSON.Object?, list: JSON, definitions: JSON?, boat: String?) {
        self.preset = preset
        self.list = list
        self.definitions = definitions
        self.boat = boat
    }
}

/// The presets an admin makes, changes and deletes. Only what a change left undone is kept: a page reads the rest.
@MainActor @Observable
public final class UnitPresetChanges {
    /// One request to the boat: its path, how, and what goes with it.
    public typealias Ask = @MainActor (_ path: String, _ method: String, _ body: JSON?) async throws -> JSON

    /// What the last change to a preset left undone, until a later one puts it right.
    public private(set) var unfinished: String?
    /// Said while the boat's setting may still name a deleted preset. Only finding that it doesn't ends it.
    private var mayNameDeleted: String?

    private static let api = "/signalk/v1/unitpreferences"
    /// Shown when a preset was saved or deleted, but open pages weren't told.
    private static let notResent = "Pages already open may show the old units until they reload."
    private static let stillNamed = "If it was the default, choose another in Settings › Units."

    public init() {}

    /// Changing the default sends everyone their units, and there is a default again.
    public func defaultChanged() {
        mayNameDeleted = nil
        unfinished = nil
    }

    public static func read(_ id: String, ask: Ask) async throws -> UnitPresetRead {
        var preset: JSON.Object?
        do {
            guard let found = try await ask("\(api)/presets/\(id.asPathPart)", "GET", nil).object else {
                throw ServerError(status: nil, message: "The server answered with something else.")
            }
            preset = found
        } catch let error as ServerError where error.status == 404 {
            preset = nil
        }
        let list = try await presets(ask)
        let definitions = try? await ask("\(api)/definitions", "GET", nil)
        let config = try? await ask("\(api)/config", "GET", nil)
        return UnitPresetRead(preset: preset, list: list, definitions: definitions, boat: config?["activePreset"]?.string)
    }

    /// Every preset, as the server lists them. A page from a proxy is no list, and would make every ID and name look free.
    /// So would a list without the boat's own presets, which the server sends even when there are none.
    public static func presets(_ ask: Ask) async throws -> JSON {
        let list = try await ask("\(api)/presets", "GET", nil)
        guard list["builtIn"]?.array != nil, list["custom"]?.array != nil else { throw ServerError(status: nil, message: "The server answered with something else.") }
        return list
    }

    /// The default as the boat has it now, for a question about what deleting a preset does.
    public static func defaultNow(ask: Ask) async throws -> String? {
        // A page from a proxy is no answer, and would read as a boat with no default.
        guard let config = try await ask("\(api)/config", "GET", nil).object else { throw ServerError(status: nil, message: "The server answered with something else.") }
        return config["activePreset"]?.string
    }

    /// Saves a preset as a new one, under an ID nothing has now. The list is read right before, since another admin may have
    /// made a preset since the form opened, and saving under its ID would replace it. The server has no way to save only what
    /// isn't there yet (see docs/server-issues.md), so one made in the moment between is still replaced.
    public func saveNew(_ preset: JSON.Object, ask: Ask) async throws {
        let name = preset["name"]?.string ?? ""
        let list = try await Self.presets(ask)
        if UnitPresets.isTaken(name, by: nil, in: list) { throw ServerError(status: 409, message: UnitPresets.nameTaken) }
        try await save(UnitPresets.id(for: name, taken: UnitPresets.ids(in: list)), preset, ask: ask)
    }

    /// Saves a change to a custom preset. The list is read right before, since another admin may have deleted it or given
    /// another preset its new name since the form opened. Saving then would make it again, or leave two with one name. As
    /// with a new one, the server can't be told to save only if nothing changed, so the moment between is not covered.
    public func saveChanged(_ id: String, _ preset: JSON.Object, ask: Ask) async throws {
        let list = try await Self.presets(ask)
        guard UnitPresets.isCustom(id, in: list) else { throw ServerError(status: 404, message: "There’s no such preset") }
        if UnitPresets.isTaken(preset["name"]?.string ?? "", by: id, in: list) { throw ServerError(status: 409, message: UnitPresets.nameTaken) }
        try await save(id, preset, ask: ask)
    }

    /// Saves a custom preset, new or changed.
    public func save(_ id: String, _ preset: JSON.Object, ask: Ask) async throws {
        _ = try await ask("\(Self.api)/presets/custom/\(id.asPathPart)", "PUT", .object(preset))
        unfinished = await resend(ask)
    }

    /// Deletes a custom preset. Anyone who chose it goes back to the boat's. If the boat used it, the boat goes back to the
    /// server's own default, rather than keep naming a preset that's gone.
    public func delete(_ id: String, ask: Ask) async throws {
        do {
            _ = try await ask("\(Self.api)/presets/custom/\(id.asPathPart)", "DELETE", nil)
        } catch let error as ServerError where error.status == 404 {
            // Already gone, as asked.
        }
        unfinished = await afterDeleting(id, ask)
    }

    private func afterDeleting(_ id: String, _ ask: Ask) async -> String? {
        func stillNamed(_ problem: String) -> String {
            let named = "\(problem) \(Self.stillNamed)"
            mayNameDeleted = named
            return "\(named) \(Self.notResent)"
        }
        guard var config = try? await ask("\(Self.api)/config", "GET", nil).object else { return stillNamed("Couldn’t check the default units.") }
        guard config["activePreset"]?.string == id else { return await resend(ask) }
        // Changing the boat's setting sends everyone their units, as resending would.
        config["activePreset"] = .string(UnitPresets.standard)
        do {
            _ = try await ask("\(Self.api)/config", "PUT", .object(config))
            mayNameDeleted = nil
            return nil
        } catch {
            return stillNamed("Couldn’t change the default units.")
        }
    }

    /// Saving or deleting a preset doesn't tell open pages, which keep the units they were sent (see docs/server-issues.md).
    /// Saving the boat's setting again makes the server send every page its units afresh, as the web UI does. The change is made
    /// either way, so a failure here only means a warning.
    private func resend(_ ask: Ask) async -> String? {
        var wasSent = false
        do {
            guard let config = try await ask("\(Self.api)/config", "GET", nil).object else { throw ServerError(status: nil, message: "") }
            _ = try await ask("\(Self.api)/config", "PUT", .object(config))
            wasSent = true
            if let named = mayNameDeleted, let active = config["activePreset"]?.string, !active.isEmpty {
                let list = try await ask("\(Self.api)/presets", "GET", nil)
                if !UnitPresets.ids(in: list).contains(active) { return named }
            }
            mayNameDeleted = nil
            return nil
        } catch {
            let said = [mayNameDeleted, wasSent ? nil : Self.notResent].compactMap { $0 }.joined(separator: " ")
            return said.isEmpty ? nil : said
        }
    }
}

extension Session {
    /// What changes to each boat's presets left undone. It stays while the boat does, whichever page asks.
    private static let noted = NSMapTable<Session, UnitPresetChanges>.weakToStrongObjects()

    public var unitPresetChanges: UnitPresetChanges {
        if let changes = Self.noted.object(forKey: self) { return changes }
        let changes = UnitPresetChanges()
        Self.noted.setObject(changes, forKey: self)
        return changes
    }

    /// Asks the boat that is open now. A connection that dropped or went to another boat in the meantime takes nothing meant
    /// for this one.
    private func asking() throws -> UnitPresetChanges.Ask {
        guard let link else { throw ServerError(status: nil, message: "Can’t reach the server.") }
        return { [weak self] path, method, body in
            guard self?.link === link else { throw ServerError(status: nil, message: "Can’t reach the server.") }
            return try await link.json(path, method: method, body: body)
        }
    }

    public func unitPreset(_ id: String) async throws -> UnitPresetRead { try await UnitPresetChanges.read(id, ask: asking()) }

    /// Every preset as the boat has them now, for a file that may take the place of one.
    public func unitPresetList() async throws -> JSON { try await UnitPresetChanges.presets(asking()) }

    public func defaultUnits() async throws -> String? { try await UnitPresetChanges.defaultNow(ask: asking()) }

    /// Even a failed save may have been stored, so the presets are read again either way.
    ///
    /// - Parameter id: The preset to save over, or nothing for a new one.
    public func save(unitPreset id: String?, _ preset: JSON.Object) async throws {
        let ask = try asking()
        defer { Task { await loadUnits(); await loadUnitSamples() } }
        if let id { try await unitPresetChanges.save(id, preset, ask: ask) } else { try await unitPresetChanges.saveNew(preset, ask: ask) }
    }

    /// Saves a change to one of the boat's presets, which must still be there.
    public func save(changedUnitPreset id: String, _ preset: JSON.Object) async throws {
        let ask = try asking()
        defer { Task { await loadUnits(); await loadUnitSamples() } }
        try await unitPresetChanges.saveChanged(id, preset, ask: ask)
    }

    public func delete(unitPreset id: String) async throws {
        let ask = try asking()
        defer { Task { await loadUnits(); await loadUnitSamples() } }
        try await unitPresetChanges.delete(id, ask: ask)
    }

    /// Sets the preset for everyone who hasn't chosen their own.
    public func setDefaultUnits(_ id: String) async throws {
        try await setBoatUnits(id)
        unitPresetChanges.defaultChanged()
    }
}
#endif
