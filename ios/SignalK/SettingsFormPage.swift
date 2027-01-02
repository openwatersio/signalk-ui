import SignalKCore
import SignalKServer
import SwiftUI

/// A page of the boat's settings that is a file: it reads what the server has, draws the file's form, and saves what
/// someone changed. The web's page for the same file is src/settings/ServerSettingsForm.tsx.
struct SettingsFormPage: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    /// The pages the app draws itself. The rest of the boat's settings open in the web UI.
    static let names = ["antennas", "boat", "timeouts"]

    /// The name of the file for a page of the web UI, where the app draws it.
    static func name(at address: String) -> String? { names.first { SettingsFile.all[$0]?.address == address } }

    let file: SettingsFile

    /// What the server answered, with the form and the values it gives.
    @State private var loaded: (answer: JSON, form: SchemaForm, values: JSON)?
    @State private var values = JSON.object([:])
    @State private var errors: [String: String] = [:]
    @State private var loadProblem: String?
    @State private var saveProblem: String?
    @State private var isSaving = false
    /// How many times Save found something wrong.
    @State private var checks = 0
    /// What is open of a list in the form.
    @State private var open: SchemaFormPlace?
    /// What saving would lose, while it is asked about.
    @State private var question: SettingsFile.Question?

    /// Taking a value out and putting it back moves it to the end, which is no change.
    private var isChanged: Bool { loaded.map { !$0.values.isSame(as: values) } ?? false }
    private var firstWrong: (row: String, title: String, error: String)? { loaded?.form.firstWrong(in: values, errors: errors) }

    var body: some View {
        ScrollViewReader { scroll in
            List {
                if let loaded {
                    SchemaFormRows(form: loaded.form, values: $values, errors: $errors, fixed: file.fixed, open: $open)
                } else if let loadProblem {
                    Section {
                        Text("\(file.loadFailure). \(loadProblem)").foregroundStyle(.wrong)
                        Button("Try again") { Task { await load() } }
                    }
                }
            }
            .overlay { if loaded == nil, loadProblem == nil { ProgressView() } }
            .disabled(isSaving)
            .onChange(of: checks) {
                // The first thing that is wrong may be off the screen.
                if let firstWrong { withAnimation { scroll.scrollTo(firstWrong.row, anchor: .center) } }
            }
        }
        .navigationDestination(item: $open) { place in
            if let loaded { SchemaFormItemPage(form: loaded.form, at: place, values: $values, errors: $errors) }
        }
        .navigationTitle(file.title)
        .navigationBarTitleDisplayMode(.inline)
        .savedByHand(isChanged: isChanged, isSaving: isSaving, problem: $saveProblem, save: save)
        .confirm(
            question?.title ?? "", isPresented: Binding { question != nil } set: { if !$0 { question = nil } },
            action: question?.action ?? ""
        ) { send() }
        // Coming back from another tab shows the page again, with what someone had entered.
        .task { if loaded == nil { await load() } }
        // Someone signed out, or may no longer change the boat's settings.
        .onChange(of: session.access?.isAdmin == true, initial: true) { _, isAdmin in if !isAdmin { dismiss() } }
    }

    private func load() async {
        loadProblem = nil
        do {
            let answer = try await session.load(file)
            let form = SchemaForm(file, for: answer, choices: try await session.choices(for: file, in: answer))
            let start = form.filled(file.values(from: answer))
            loaded = (answer, form, start)
            values = start
            errors = [:]
        } catch is CancellationError {
        } catch {
            // After a save, what the form started from is no longer what the server has.
            loaded = nil
            loadProblem = (error as? ServerError)?.message ?? "Can’t reach the server."
        }
    }

    private func save() {
        guard let loaded else { return }
        // Nobody can put right what they can't change.
        errors = loaded.form.errors(in: values).filter { !file.fixed.contains($0.key) }
        if let firstWrong {
            checks += 1
            AccessibilityNotification.Announcement("\(firstWrong.title): \(firstWrong.error)").post()
            return
        }
        question = file.question(about: file.losses(for: values, from: loaded.answer))
        if question == nil { send() }
    }

    private func send() {
        guard let loaded, !isSaving else { return }
        isSaving = true
        Task {
            do {
                let restart = file.restart(for: values, from: loaded.answer)
                try await session.save(file.body(for: values, from: loaded.answer), of: file, restart: restart)
                // What the server now has is what the next save starts from.
                await load()
            } catch {
                saveProblem = (error as? ServerError)?.message ?? "Can’t reach the server."
            }
            isSaving = false
        }
    }
}

extension View {
    /// Save in the bar of a page with a form, and Cancel in place of Back while there are changes, which asks first. `canSave` is
    /// for a form that is filled in already.
    func savedByHand(
        isChanged: Bool, canSave: Bool = false, isSaving: Bool, label: String = "Save", problem: Binding<String?>, save: @escaping () -> Void
    ) -> some View {
        modifier(SavedByHand(isChanged: isChanged, canSave: canSave || isChanged, isSaving: isSaving, label: label, problem: problem, save: save))
    }
}

private struct SavedByHand: ViewModifier {
    @Environment(\.dismiss) private var dismiss
    let isChanged: Bool
    let canSave: Bool
    let isSaving: Bool
    let label: String
    /// Why it couldn’t be saved.
    @Binding var problem: String?
    let save: () -> Void
    @State private var isLeaving = false

    func body(content: Content) -> some View {
        content
            .navigationBarBackButtonHidden(isChanged)
            .toolbar {
                if isChanged { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { isLeaving = true }.disabled(isSaving) } }
                ToolbarItem(placement: .confirmationAction) { Button(label, action: save).disabled(!canSave || isSaving) }
            }
            .confirm("Leave without saving?", isPresented: $isLeaving, action: "Leave", cancel: "Keep editing") { dismiss() }
            .notice("Couldn’t save", isPresented: Binding { problem != nil } set: { if !$0 { problem = nil } }, message: problem ?? "")
    }
}
