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
        let list = try await ask("\(api)/presets", "GET", nil)
        let definitions = try? await ask("\(api)/definitions", "GET", nil)
        let config = try? await ask("\(api)/config", "GET", nil)
        return UnitPresetRead(preset: preset, list: list, definitions: definitions, boat: config?["activePreset"]?.string)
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

    /// Saving or deleting a preset doesn't tell open pages, which keep the units they were sent. Saving the boat's setting again
    /// makes the server send every page its units afresh. The change is made either way, so a failure here only means a warning.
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

    /// Even a failed save may have been stored, so the presets are read again either way.
    public func save(unitPreset id: String, _ preset: JSON.Object, noting changes: UnitPresetChanges) async throws {
        let ask = try asking()
        defer { Task { await loadUnits(); await loadUnitSamples() } }
        try await changes.save(id, preset, ask: ask)
    }

    public func delete(unitPreset id: String, noting changes: UnitPresetChanges) async throws {
        let ask = try asking()
        defer { Task { await loadUnits(); await loadUnitSamples() } }
        try await changes.delete(id, ask: ask)
    }

    /// Sets the preset for everyone who hasn't chosen their own.
    public func setDefaultUnits(_ id: String, noting changes: UnitPresetChanges) async throws {
        try await setBoatUnits(id)
        changes.defaultChanged()
    }
}

private extension String {
    /// Itself as one part of an address, whatever it holds.
    var asPathPart: String { addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? self }
}
#endif
