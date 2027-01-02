import SignalKCore
import SignalKServer
import SwiftUI
import UniformTypeIdentifiers

/// The server's words for what went wrong, or that it couldn't be asked.
private func reason(_ error: Error) -> String { (error as? ServerError)?.message ?? "Can’t reach the server." }

/// The boat's presets, for an admin: which one is the default, each one's own sheet to change, export or delete it, and a way to import one.
struct UnitPresetsView: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var editing: UnitPreset?
    @State private var saving: String?
    @State private var problem: String?
    @State private var hasShown = false
    @State private var isChoosingFile = false
    @State private var isImporting = false
    @State private var importProblem: String?
    /// A file that would take the place of one of the boat's presets, which waits for a yes.
    @State private var replacing: (String, JSON.Object, String)?
    @State private var isAsking = false
    @State private var replacingName = ""

    var body: some View {
        List {
            if let units = session.units {
                if let warning = session.unitPresetChanges.unfinished {
                    Section { Label(warning, systemImage: "exclamationmark.triangle") }
                }
                Section {
                    Picker("Default", selection: Binding { saving ?? units.boat } set: { choose($0, units) }) {
                        ForEach(units.presets) { Text($0.name).tag(Optional($0.id)) }
                    }
                    // Saving a preset sends the boat's default again, so it and a change of default would undo each other.
                    .disabled(isImporting)
                    if let problem { Problem(problem) }
                }
                Section("Presets") {
                    ForEach(units.presets) { preset in
                        // Keeps its place while the units are read.
                        OpeningRow(title: preset.name, line: session.unitSamples[preset.id] ?? " ") { editing = preset }
                    }
                }
                Section {
                    Button("Import a preset") { isChoosingFile = true }.disabled(isImporting)
                    if let importProblem { Problem(importProblem) }
                } footer: {
                    Text("From a file exported here or on another boat.")
                }
            } else {
                ProgressView().frame(maxWidth: .infinity).listRowBackground(Color.clear)
            }
        }
        .disabled(saving != nil)
        .navigationTitle("Units")
        .navigationBarTitleDisplayMode(.inline)
        .task { await session.loadUnits() }
        .task(id: session.units?.presets) { await session.loadUnitSamples() }
        // Someone signed out, or is no longer an admin. The boat's page can also open this before the boat has answered.
        .onChange(of: session.units?.canSetBoat, initial: true) { _, canManage in
            if canManage == false || canManage == nil && hasShown { dismiss() }
            hasShown = canManage != nil
        }
        .sheet(item: $editing) { UnitPresetSheet(id: $0.id, title: $0.name).themed() }
        .fileImporter(isPresented: $isChoosingFile, allowedContentTypes: [.json]) { chosen in
            switch chosen {
            case .success(let file): read(file)
            case .failure(let error): if (error as? CocoaError)?.code != .userCancelled { failed(importing: nil) }
            }
        }
        // The file is kept apart from whether the question is up, which is over before the answer is acted on.
        .confirm("Replace \(replacingName)?", isPresented: $isAsking, message: "Anyone who uses it will see the units from the file.", action: "Replace") {
            if let (fileName, preset, id) = replacing { save(fileName, preset, agreed: id) }
        }
    }

    private func read(_ file: URL) {
        importProblem = nil
        // A file from another app's folder is only lent.
        let isLent = file.startAccessingSecurityScopedResource()
        defer { if isLent { file.stopAccessingSecurityScopedResource() } }
        // One byte past the most a preset can be says the file is longer, without reading the rest.
        guard let handle = try? FileHandle(forReadingFrom: file) else { return failed(importing: nil) }
        defer { try? handle.close() }
        let bytes: Data?
        do { bytes = try handle.read(upToCount: UnitPresets.mostFileBytes + 1) } catch { return failed(importing: nil) }
        // An empty file has no bytes to give, and is no preset.
        guard let preset = UnitPresets.fromFile(UnitPresets.text(ofFile: bytes ?? Data())) else { return failed(importing: "This file isn’t a unit preset.") }
        save(file.lastPathComponent, preset, agreed: nil)
    }

    /// - Parameter preset: What the file holds. Where it goes is worked out from the boat's presets as they are now, since
    ///   another admin may have named one like this file's since a question went up.
    /// - Parameter agreed: The preset someone said yes to replacing.
    private func save(_ fileName: String, _ preset: JSON.Object, agreed: String?) {
        isImporting = true
        Task { [session] in
            do {
                // Without the list, a file could replace a preset without asking, or hide a built-in one.
                let list = try await session.unitPresetList()
                let target = UnitPresets.importTarget(fileName: fileName, preset: preset, list: list)
                // A yes was to one preset. If the file would now take the place of another, that is a new question.
                if target.replaces && target.id != agreed {
                    replacingName = (list["custom"]?.array ?? []).first { $0["name"]?.string == target.id }?["displayName"]?.string ?? target.id
                    replacing = (fileName, preset, target.id)
                    isAsking = true
                } else {
                    try await session.save(unitPreset: target.id, target.preset)
                    AccessibilityNotification.Announcement("Imported \(target.preset["name"]?.string ?? target.id)").post()
                }
                isImporting = false
            } catch {
                failed(importing: reason(error))
            }
        }
    }

    /// - Parameter why: The reason, when there is one to give.
    private func failed(importing why: String?) {
        let words = ["Couldn’t import it.", why].compactMap(\.self).joined(separator: " ")
        importProblem = words
        isImporting = false
        AccessibilityNotification.Announcement(words).post()
    }

    private func choose(_ id: String?, _ units: UnitChoice) {
        guard let id, saving == nil, id != units.boat else { return }
        problem = nil
        saving = id
        Task { [session] in
            do {
                try await session.setDefaultUnits(id)
            } catch {
                let why = "Couldn’t change the default. \(reason(error))"
                problem = why
                AccessibilityNotification.Announcement(why).post()
            }
            saving = nil
        }
    }
}

/// One preset, once the boat has said what it holds.
private struct UnitPresetSheet: View {
    let id: String
    let title: String
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var read: UnitPresetRead?
    @State private var failure: String?
    @State private var tries = 0

    var body: some View {
        if let read, let preset = read.preset {
            UnitPresetForm(id: id, preset: preset, read: read)
        } else {
            NavigationStack {
                Group {
                    if read != nil {
                        ContentUnavailableView("There’s no such preset", systemImage: "questionmark.circle", description: Text("It may have been deleted."))
                    } else if let failure {
                        ContentUnavailableView {
                            Label("Couldn’t load the preset", systemImage: "exclamationmark.triangle")
                        } description: {
                            Text(failure)
                        } actions: {
                            Button("Try again") {
                                self.failure = nil
                                tries += 1
                            }
                        }
                    } else {
                        ProgressView()
                    }
                }
                .navigationTitle(title)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
            }
            .task(id: tries) {
                do { read = try await session.unitPreset(id) } catch { failure = reason(error) }
            }
        }
    }
}

/// A preset's name and the unit each kind of value shows in. One of the server's own is saved as a new preset.
private struct UnitPresetForm: View {
    let id: String
    let preset: JSON.Object
    let read: UnitPresetRead
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var name: String
    @State private var categories: JSON.Object
    @State private var nameProblem: String?
    @State private var problem: String?
    @State private var isExporting = false
    @State private var isDeleting = false
    /// What deleting does, as the boat's default is when someone asks to.
    @State private var whatDeletingDoes = ""
    @State private var isBusy = false
    private let isCustom: Bool
    private let title: String
    // As they were when the sheet opened: against a later read, an untouched field would pass for a change.
    private let nameBefore: String
    private let before: JSON.Object

    init(id: String, preset: JSON.Object, read: UnitPresetRead) {
        self.id = id
        self.preset = preset
        self.read = read
        isCustom = UnitPresets.isCustom(id, in: read.list)
        title = preset["name"]?.string ?? id
        nameBefore = isCustom ? title.trimmingCharacters(in: .whitespacesAndNewlines) : ""
        before = preset["categories"]?.object ?? JSON.Object()
        _name = State(initialValue: nameBefore)
        _categories = State(initialValue: before)
    }

    private var named: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }

    var body: some View {
        FormSheet(title: title, hasChanges: named != nameBefore || !JSON.object(categories).isSame(as: .object(before)), isBusy: isBusy, onSave: save) {
            if let problem { Section { Problem(problem) } }
            if !isCustom, let description = preset["description"]?.string, !description.isEmpty {
                Section { Text(description).foregroundStyle(.secondary) }
            }
            Section {
                FormField("Name", problem: nameProblem) { TextField("Name", text: $name).onChange(of: name) { nameProblem = nil } }
            }
            Section {
                ForEach(UnitPresets.kinds(.object(categories), definitions: read.definitions)) { kind in
                    Picker("\(kind.title) unit", selection: setting(kind, "targetUnit", kind.unit)) {
                        ForEach(kind.units) { Text($0.label).tag($0.id) }
                    }
                    if kind.hasDecimals {
                        Picker("\(kind.title) decimal places", selection: setting(kind, "displayFormat", kind.format)) {
                            Text("Automatic").tag("")
                            ForEach(Array(UnitPresets.decimals.enumerated()), id: \.element) { place, format in
                                Text(UnitPresets.examples[place]).tag(format)
                            }
                        }
                    }
                }
            } header: {
                Text("Units")
            } footer: {
                Text(isCustom ? "Changes apply to everyone who uses this preset." : "Built-in presets can’t be changed, so your changes are saved as a new preset.")
            }
            Section { Button("Export") { isExporting = true } }
            if isCustom {
                Section { Button("Delete preset", role: .destructive, action: askToDelete) }
            }
        }
        // The preset as the boat has it, through the system's own screen for where it goes.
        .fileExporter(isPresented: $isExporting, document: PresetFile(text: UnitPresets.fileText(preset)), contentType: .json, defaultFilename: id) { saved in
            guard case .failure(let error) = saved, (error as? CocoaError)?.code != .userCancelled else { return }
            problem = "Couldn’t save the file"
            AccessibilityNotification.Announcement("Couldn’t save the file").post()
        }
        .confirm(
            "Delete \(title)?", isPresented: $isDeleting, message: whatDeletingDoes, action: "Delete"
        ) {
            change("delete it") { try await session.delete(unitPreset: id) }
        }
    }

    /// One setting of a kind, where an empty choice takes it away.
    private func setting(_ kind: UnitPresets.Kind, _ key: String, _ value: String?) -> Binding<String> {
        Binding { value ?? "" } set: { categories = UnitPresets.with(categories, kind.category, key, $0.isEmpty ? nil : $0) }
    }

    /// Another admin may have made it the default since the sheet opened, so the question waits for the boat to say.
    private func askToDelete() {
        problem = nil
        isBusy = true
        Task {
            do {
                whatDeletingDoes = UnitPresets.whatDeletingDoes(id, boat: try await session.defaultUnits(), list: read.list)
                isDeleting = true
            } catch {
                let why = "Couldn’t delete it. \(reason(error))"
                problem = why
                AccessibilityNotification.Announcement(why).post()
            }
            isBusy = false
        }
    }

    private func save() {
        // Whether another preset has the name is the boat's to say when it saves: the list here is as old as the sheet.
        nameProblem = named.isEmpty ? "Give it a name" : nil
        if let nameProblem { return AccessibilityNotification.Announcement(nameProblem).post() }
        if isCustom {
            change("save") { try await session.save(changedUnitPreset: id, UnitPresets.changed(preset, name: named, categories: categories)) }
        } else {
            let copy = UnitPresets.copied(preset, from: title, name: named, categories: categories)
            change("save it") { try await session.save(unitPreset: nil, copy) }
        }
    }

    /// - Parameter what: Finishes "Couldn’t…".
    private func change(_ what: String, _ change: @escaping () async throws -> Void) {
        problem = nil
        isBusy = true
        Task {
            do {
                try await change()
                dismiss()
            } catch is CancellationError { dismiss() } catch let error as ServerError where error.message == UnitPresets.nameTaken {
                nameProblem = error.message
                AccessibilityNotification.Announcement(error.message).post()
            } catch {
                let why = "Couldn’t \(what). \(reason(error))"
                problem = why
                AccessibilityNotification.Announcement(why).post()
            }
            isBusy = false
        }
    }
}

/// A preset as a file another boat can import.
private struct PresetFile: FileDocument {
    static let readableContentTypes: [UTType] = [.json]
    let text: String

    init(text: String) { self.text = text }

    init(configuration: ReadConfiguration) throws { text = String(decoding: configuration.file.regularFileContents ?? Data(), as: UTF8.self) }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: Data(text.utf8)) }
}
