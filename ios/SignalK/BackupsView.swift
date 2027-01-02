import SignalKCore
import SignalKServer
import SwiftUI
import UniformTypeIdentifiers

/// Saves what Signal K keeps to a file, and puts back what is in one.
struct BackupsView: View {
    @Environment(Session.self) private var session
    @State private var includesPlugins = false
    @State private var download = FileDownload()
    @State private var isChoosingFile = false
    @State private var isChecking = false
    @State private var checked: CheckedBackup?
    @State private var chosen: Set<String> = []
    /// Why a file couldn't be read, or a restore couldn't start.
    @State private var problem: String?

    /// Nothing declares the first ending, so the system makes up a kind for it. It gives a file with that ending the same one,
    /// which `UTType.types` doesn't.
    private static let kinds = [UTType(filenameExtension: "backup"), .zip].compactMap(\.self)

    var body: some View {
        let restore = session.restoring
        List {
            Section {
                Toggle(isOn: $includesPlugins) {
                    Text("Include plugins and apps")
                    Text("Larger, but saves reinstalling them")
                }
                Button { download.fetch("") { [session, includesPlugins] in try await session.backup(includingPlugins: includesPlugins) } } label: {
                    HStack {
                        Text("Download a backup")
                        Spacer()
                        if download.fetching != nil { ProgressView() }
                    }
                }
            } header: { Text("Back up") } footer: { Text("Keep it somewhere other than the computer Signal K runs on.") }
            .disabled(download.fetching != nil)
            if let checked, !restore.isDone {
                Section("Choose what to restore:") {
                    ForEach(checked.names, id: \.self) { name in
                        Toggle(isOn: Binding { chosen.contains(name) } set: { if $0 { chosen.insert(name) } else { chosen.remove(name) } }) {
                            Text(Backups.description(of: name) ?? name)
                            if Backups.description(of: name) != nil { Text(name) }
                        }
                    }
                }
                .disabled(restore.isWorking)
                Section {
                    progress(of: restore)
                    Button("Restore") { start(checked) }.disabled(chosen.isEmpty || restore.isWorking)
                    Button("Cancel", role: .cancel) {
                        problem = nil
                        self.checked = nil
                        session.forgetRestore()
                    }
                    .disabled(restore.isWorking)
                } footer: { replaces }
            } else {
                // Also for someone who left while it worked, and comes back without the backup they chose.
                Section {
                    if restore.isDone { Text("Restored. Restart Signal K to use it.") }
                    progress(of: restore)
                    Button { isChoosingFile = true } label: {
                        HStack {
                            Text("Choose a backup")
                            Spacer()
                            if isChecking { ProgressView() }
                        }
                    }
                    .disabled(isChecking || restore.isWorking)
                } header: { Text("Restore") } footer: { replaces }
            }
        }
        .navigationTitle("Backups")
        .navigationBarTitleDisplayMode(.inline)
        .saving(download)
        // On a view of its own, since the page already has the system's screen for saving.
        .background {
            Color.clear.fileImporter(isPresented: $isChoosingFile, allowedContentTypes: Self.kinds) { chosen in
                switch chosen {
                case .success(let file): check(file)
                case .failure(let error): if (error as? CocoaError)?.code != .userCancelled { failed("Couldn’t read that backup", error) }
                }
            }
        }
        // The next time, the page starts over. A restore that is still working shows then.
        .onDisappear {
            if restore.isDone { checked = nil }
            session.forgetRestore()
        }
        .onChange(of: restore.isDone) { _, isDone in
            if isDone { AccessibilityNotification.Announcement("Restored. Restart Signal K to use it.").post() }
        }
        .onChange(of: restore.problem) { _, problem in if let problem { AccessibilityNotification.Announcement(problem).post() } }
    }

    @ViewBuilder private func progress(of restore: Restore) -> some View {
        if restore.isWorking {
            HStack {
                Text(restore.progress).foregroundStyle(.secondary).monospacedDigit()
                Spacer()
                ProgressView()
            }
        }
        if let problem = problem ?? restore.problem { Problem(problem) }
    }

    private var replaces: some View { Text("Replaces what’s there now with what’s in a backup.") }

    private func check(_ file: URL) {
        problem = nil
        checked = nil
        isChecking = true
        Task { [session] in
            // A file from another app's folder is only lent.
            let isLent = file.startAccessingSecurityScopedResource()
            defer { if isLent { file.stopAccessingSecurityScopedResource() } }
            do {
                let backup = try await session.check(backup: file)
                chosen = Set(backup.names)
                checked = backup
            } catch { failed("Couldn’t read that backup", error) }
            isChecking = false
        }
    }

    private func start(_ backup: CheckedBackup) {
        problem = nil
        Task { [session] in
            do {
                try await session.restore(backup.names.filter(chosen.contains), from: backup)
            } catch { failed(Restore.failure, error) }
        }
    }

    private func failed(_ what: String, _ error: any Error) {
        let words = "\(what). \((error as? ServerError)?.message ?? error.localizedDescription)"
        problem = words
        AccessibilityNotification.Announcement(words).post()
    }
}
