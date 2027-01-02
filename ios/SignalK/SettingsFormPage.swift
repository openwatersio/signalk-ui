import SignalKCore
import SignalKServer
import SwiftUI

/// A page of the boat's settings that is a file: it reads what the server has, draws the file's form, and saves what
/// someone changed. The web's page for the same file is src/settings/ServerSettingsForm.tsx.
struct SettingsFormPage: View {
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    /// The pages the app draws itself. The rest of the boat's settings open in the web UI.
    static let names = ["boat", "security", "timeouts", "data-logs"]

    /// The name of the file for a page of the web UI, where the app draws it.
    static func name(at address: String) -> String? { names.first { SettingsFile.all[$0]?.address == address } }

    let file: SettingsFile
    /// What goes under the form, such as what the page does besides saving.
    var under: AnyView?
    /// Whether something else on the page is at work, and nothing can be saved meanwhile.
    var isHeld = false
    var onProblem: () -> Void = {}

    /// What the server answered, with the form and the values it gives.
    @State private var loaded: (answer: JSON, form: SchemaForm, values: JSON)?
    @State private var values = JSON.object([:])
    @State private var errors: [String: String] = [:]
    @State private var loadProblem: String?
    @State private var saveProblem: String?
    @State private var isSaving = false
    /// How many times Save found something wrong.
    @State private var checks = 0
    @State private var isLeaving = false
    /// How many times the page was saved, for what under the form depends on it.
    @State private var saves = 0
    @State private var dataLogList = DataLogList()
    /// Only the page of data logs has files under its form.
    private var dataLogs: DataLogList? { file.address == DataLogs.address ? dataLogList : nil }
    /// What saving would lose, while it is asked about.
    @State private var question: SettingsFile.Question?

    /// Taking a value out and putting it back moves it to the end, which is no change.
    private var isChanged: Bool { loaded.map { !$0.values.isSame(as: values) } ?? false }
    private var firstWrong: SchemaForm.Field? {
        loaded?.form.groups(for: values).flatMap(\.fields).first { errors[$0.id] != nil }
    }

    var body: some View {
        ScrollViewReader { scroll in
            List {
                if let loaded {
                    SchemaFormRows(form: loaded.form, values: $values, errors: errors, fixed: file.fixed)
                    under
                    if let dataLogs { DataLogFiles(list: dataLogs) }
                } else if let loadProblem {
                    Section {
                        Text("Couldn’t load. \(loadProblem)").foregroundStyle(.wrong)
                        Button("Try again") { Task { await load() } }
                    }
                }
            }
            .overlay { if loaded == nil, loadProblem == nil { ProgressView() } }
            .modifier(DataLogSaving(list: dataLogs, saves: saves))
            .disabled(isSaving || isHeld)
            .onChange(of: checks) {
                // The first thing that is wrong may be off the screen.
                if let firstWrong { withAnimation { scroll.scrollTo(firstWrong.id, anchor: .center) } }
            }
        }
        .navigationTitle(file.title)
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(isChanged)
        .toolbar {
            if isChanged { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { isLeaving = true }.disabled(isSaving) } }
            ToolbarItem(placement: .confirmationAction) { Button("Save") { save() }.disabled(!isChanged || isSaving || isHeld) }
        }
        .confirm("Leave without saving?", isPresented: $isLeaving, action: "Leave", cancel: "Keep editing") { dismiss() }
        .confirm(
            question?.title ?? "", isPresented: Binding { question != nil } set: { if !$0 { question = nil } },
            action: question?.action ?? ""
        ) { send() }
        .notice("Couldn’t save", isPresented: Binding { saveProblem != nil } set: { if !$0 { saveProblem = nil } }, message: saveProblem ?? "")
        // Coming back from another tab shows the page again, with what someone had entered.
        .task { if loaded == nil { await load() } }
        // Someone signed out, or may no longer change the boat's settings.
        .onChange(of: session.access?.isAdmin == true, initial: true) { _, isAdmin in if !isAdmin { dismiss() } }
    }

    private func load() async {
        loadProblem = nil
        do {
            let answer = try await session.load(file)
            let form = SchemaForm(file, for: answer)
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
            AccessibilityNotification.Announcement("\(firstWrong.title): \(errors[firstWrong.id] ?? "")").post()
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
                saves += 1
            } catch {
                saveProblem = (error as? ServerError)?.message ?? "Can’t reach the server."
                onProblem()
            }
            isSaving = false
        }
    }
}
