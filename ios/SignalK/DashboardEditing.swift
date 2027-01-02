import SignalKCore
import SignalKServer
import SwiftUI

/// The dashboards while someone changes them. Nothing is saved until Done.
@MainActor @Observable final class DashboardEditing {
    private let session: Session
    private let from: SavedDashboards
    /// The dashboard that was showing when the editing started.
    private let began: String
    private var draft: SavedDashboards
    /// The dashboard that shows, by its id.
    var shown: String
    /// One that was just added, whose name is there to be typed over.
    private(set) var added: String?
    private(set) var isSaving = false

    /// - Parameter dashboard: Which one shows, by its id. Without one it is the first.
    init?(_ session: Session, on dashboard: String?) {
        guard session.canEditDashboards, var from = session.home.value?.saved else { return nil }
        from.identify()
        self.session = session
        self.from = from
        draft = from
        began = dashboard.flatMap { from.ids.contains($0) ? $0 : nil } ?? from.ids[0]
        shown = began
    }

    var home: Home? { session.home.value?.showing(draft) }
    var isChanged: Bool { draft != from }
    var count: Int { draft.pages.count }
    var index: Int { draft.ids.firstIndex(of: shown) ?? 0 }
    var name: String { draft.pages[index]["name"]?.string ?? "" }
    var defaultName: String { SavedDashboards.defaultName(at: index) }
    var isEmpty: Bool { draft.pages[index]["items"]?.array?.isEmpty ?? true }
    var canSaveForEveryone: Bool { isChanged && session.canSaveForEveryone }

    func rename(to name: String) { draft.rename(at: index, to: name) }
    func setIcon(to icon: String) { draft.setIcon(at: index, to: icon) }
    func move(by way: Int) { draft.move(from: index, to: index + way) }

    /// - Parameter to: The place it is dropped before, as the system's list counts them.
    func move(from: Int, before to: Int) { draft.move(from: from, to: to > from ? to - 1 : to) }

    func add() {
        draft.add()
        shown = draft.ids.last!
        added = shown
    }

    func hasNamed() { added = nil }

    func remove() {
        draft.remove(at: index)
        if !draft.ids.contains(shown) { shown = draft.ids.contains(began) ? began : draft.ids[0] }
    }

    /// Where the one that shows is in the main menu, once the editing has ended.
    func place(isSaved: Bool) -> Place {
        let ids = (isSaved ? draft : from).ids
        let id = ids.contains(shown) ? shown : began
        return id == ids.first || !ids.contains(id) ? .home : .dashboard(id)
    }

    /// Saves the dashboards, for this person or for everyone.
    func save(forEveryone: Bool) async throws {
        isSaving = true
        defer { isSaving = false }
        if forEveryone { try await session.saveForEveryone(draft) } else if isChanged { try await session.save(draft) }
    }
}

extension EnvironmentValues {
    /// The dashboards while they are changed.
    @Entry var editing: Binding<DashboardEditing?> = .constant(nil)
}

/// What a dashboard has in its top bar for changing it: "…" with Edit, and while editing its icon and name, and Done.
struct DashboardTools: ViewModifier {
    let dashboard: String?
    /// Where the dashboards are listed, one is added there.
    var canAddHere = true
    @Environment(Session.self) private var session
    @Environment(\.editing) @Binding private var editing: DashboardEditing?
    @Environment(\.place) @Binding private var place: Place
    @State private var isRemoving = false
    @State private var problem: Problem?

    private struct Problem {
        let title: String
        let why: String
    }

    func body(content: Content) -> some View {
        content
            .toolbar {
                if let editing {
                    ToolbarItem(placement: .topBarLeading) { Naming(editing: editing).id(editing.shown) }.sharedBackgroundVisibility(.hidden)
                    ToolbarItemGroup(placement: .primaryAction) {
                        ChoiceMenu(title: "More", systemImage: "ellipsis", choices: whileEditing(editing)).disabled(editing.isSaving)
                        if editing.canSaveForEveryone {
                            ChoiceMenu(title: "Done", systemImage: "checkmark", choices: [
                                Choice("Save for me", "person") { save(editing) },
                                Choice("Save for everyone", "person.2") { save(editing, forEveryone: true) },
                            ])
                            .disabled(editing.isSaving)
                        } else {
                            Button("Done", systemImage: "checkmark") { save(editing) }.disabled(editing.isSaving)
                        }
                    }
                } else {
                    ToolbarItem(placement: .primaryAction) { ChoiceMenu(title: "More", systemImage: "ellipsis", choices: otherwise) }
                }
            }
            .confirm(
                "Remove \(shownName)?", isPresented: $isRemoving,
                message: "Everything on it goes with it. Apps stay installed, and can be found by searching.", action: "Remove"
            ) { withAnimation { editing?.remove() } }
            .notice(problem?.title ?? "", isPresented: Binding { problem != nil } set: { if !$0 { problem = nil } }, message: problem?.why ?? "")
    }

    private var shownName: String { editing.map { $0.name.isEmpty ? $0.defaultName : $0.name } ?? "" }

    private var otherwise: [Choice] {
        var choices = [Choice("Edit", "pencil", isDisabled: !session.canEditDashboards) { withAnimation { editing = DashboardEditing(session, on: dashboard) } }]
        if session.hasOwnDashboards {
            choices.append(Choice("Undo my changes", "arrow.counterclockwise") { Task { await attempt("Couldn’t save Home") { try await session.undoDashboards() } } })
        }
        return choices
    }

    private func whileEditing(_ editing: DashboardEditing) -> [Choice] {
        var choices: [Choice] = []
        if canAddHere { choices.append(Choice("Add a dashboard", "plus") { withAnimation { editing.add() } }) }
        choices += [
            Choice("Move earlier", "arrow.up", isDisabled: editing.index == 0) { withAnimation { editing.move(by: -1) } },
            Choice("Move later", "arrow.down", isDisabled: editing.index == editing.count - 1) { withAnimation { editing.move(by: 1) } },
            // The last one left stays.
            Choice("Remove dashboard", "trash", role: .destructive, isDisabled: editing.count < 2) {
                if editing.isEmpty { withAnimation { editing.remove() } } else { isRemoving = true }
            },
        ]
        if editing.isChanged { choices.append(Choice("Cancel", "xmark") { finish(editing, isSaved: false) }) }
        return choices
    }

    private func save(_ editing: DashboardEditing, forEveryone: Bool = false) {
        Task {
            guard await attempt(forEveryone ? "Couldn’t save it for everyone" : "Couldn’t save Home", { try await editing.save(forEveryone: forEveryone) }) else { return }
            // Dashboards of their own would hide what they just gave everyone.
            if forEveryone, session.hasOwnDashboards { await attempt("Couldn’t save Home") { try await session.undoDashboards() } }
            finish(editing, isSaved: true)
        }
    }

    private func finish(_ editing: DashboardEditing, isSaved: Bool) {
        // Another boat can have been opened meanwhile.
        guard self.editing === editing else { return }
        let next = editing.place(isSaved: isSaved)
        withAnimation {
            self.editing = nil
            place = next
        }
    }

    @discardableResult private func attempt(_ title: String, _ act: () async throws -> Void) async -> Bool {
        do {
            try await act()
            return true
        } catch {
            problem = Problem(title: title, why: (error as? ServerError)?.message ?? "Can’t reach the server.")
            return false
        }
    }
}

/// A dashboard's heading while it is edited: its icon and its name, each changed where it is.
private struct Naming: View {
    let editing: DashboardEditing
    @State private var isPicking = false
    /// What is typed is kept as typed. The saved name is trimmed, and would take a space away as it is typed.
    @State private var typed = ""
    @State private var selection: TextSelection?
    @FocusState private var isNaming: Bool

    var body: some View {
        let shown = editing.home.map { $0.dashboards(nil)[editing.index] }
        HStack(spacing: 4) {
            Button { isPicking = true } label: {
                MenuPlace.icon(shown?.icon).image.font(.title3).frame(width: 44, height: 44).contentShape(.rect)
            }
            .buttonStyle(.plain)
            .accessibilityLabel("Icon")
            .popover(isPresented: $isPicking) { icons(shown?.icon) }
            TextField("Dashboard name", text: $typed, selection: $selection, prompt: Text(editing.defaultName).foregroundStyle(.primary))
                .font(.headline)
                .focused($isNaming)
                .submitLabel(.done)
                .accessibilityIdentifier("Dashboard name")
                .padding(.horizontal, 12)
                .frame(width: 180, height: 40)
                .background(Color(.tertiarySystemFill), in: .rect(cornerRadius: 12))
        }
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .onChange(of: typed) {
            if typed.count > 40 { typed = String(typed.prefix(40)) }
            editing.rename(to: typed)
        }
        // One that is moved is given the name it had by its place.
        .onChange(of: editing.name) { if typed.trimmingCharacters(in: .whitespacesAndNewlines) != editing.name { typed = editing.name } }
        .onAppear {
            typed = editing.name
            isNaming = editing.added == editing.shown
        }
        // The system puts the cursor at the end as the field gets the keyboard, so this comes after.
        .task(id: isNaming) {
            guard isNaming, editing.added == editing.shown else { return }
            editing.hasNamed()
            try? await Task.sleep(for: .milliseconds(50))
            selection = TextSelection(range: typed.startIndex..<typed.endIndex)
        }
    }

    private func icons(_ chosen: String?) -> some View {
        LazyVGrid(columns: Array(repeating: GridItem(.fixed(56)), count: 4), spacing: 8) {
            ForEach(Dashboard.icons, id: \.self) { icon in
                Button {
                    editing.setIcon(to: icon)
                    isPicking = false
                } label: {
                    MenuPlace.icon(icon).image.font(.title2).frame(width: 52, height: 52)
                        .background(icon == chosen ? AnyShapeStyle(.tint.opacity(0.2)) : AnyShapeStyle(.clear), in: .rect(cornerRadius: 12))
                        .contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(MenuPlace.iconNames[icon] ?? icon)
                .accessibilityAddTraits(icon == chosen ? .isSelected : [])
            }
        }
        .padding()
        .themed()
        .presentationCompactAdaptation(.popover)
    }
}

/// Something to choose in a menu.
struct Choice: Identifiable {
    let title: String
    let systemImage: String
    var role: ButtonRole?
    let isDisabled: Bool
    let act: () -> Void

    var id: String { title }

    init(_ title: String, _ systemImage: String, role: ButtonRole? = nil, isDisabled: Bool = false, act: @escaping () -> Void) {
        self.title = title
        self.systemImage = systemImage
        self.role = role
        self.isDisabled = isDisabled
        self.act = act
    }

    fileprivate func button(_ act: @escaping () -> Void) -> some View {
        Button(title, systemImage: systemImage, role: role, action: act).disabled(isDisabled)
    }
}

/// A menu in a bar. The system draws its own outside the Night colors, in white, so at night a list of ours does its job.
struct ChoiceMenu: View {
    let title: String
    let systemImage: String
    let choices: [Choice]
    @Environment(Servers.self) private var servers
    @Environment(\.isNight) private var isNight
    @State private var isOpen = false
    @ScaledMetric private var rowHeight = 48

    var body: some View {
        if isNight {
            Button(title, systemImage: systemImage) { isOpen = true }
                .onChange(of: servers.timesTouched) { isOpen = false }
                .popover(isPresented: $isOpen) {
                    List(choices) { choice in
                        choice.button {
                            isOpen = false
                            choice.act()
                        }
                        .listRowBackground(Color.clear)
                        .listRowSeparator(choice.id == choices.last?.id ? .hidden : .automatic, edges: .bottom)
                    }
                    .tint(.primary)
                    .listStyle(.plain)
                    .scrollContentBackground(.hidden)
                    .scrollBounceBehavior(.basedOnSize)
                    .environment(\.defaultMinListRowHeight, rowHeight)
                    .frame(width: 290, height: min(CGFloat(choices.count) * (rowHeight + 4) + 8, 480))
                    .themed()
                    .presentationCompactAdaptation(.popover)
                }
        } else {
            Menu(title, systemImage: systemImage) { ForEach(choices) { $0.button($0.act) } }.menuOrder(.fixed)
        }
    }
}
