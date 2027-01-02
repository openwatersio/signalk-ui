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
    /// What is being typed as a dashboard's name, until `settle` puts it in the draft.
    @ObservationIgnored private var typing: (id: String, name: String)?
    @ObservationIgnored private var pause: Task<Void, Never>?
    /// The name that came of what was typed last.
    @ObservationIgnored private(set) var typed: String?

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
    var isChanged: Bool { draft != from || typing != nil }
    var count: Int { draft.pages.count }
    var index: Int { draft.ids.firstIndex(of: shown) ?? 0 }
    var name: String { draft.pages[index]["name"]?.string ?? "" }
    var defaultName: String { SavedDashboards.defaultName(at: index) }
    /// Whether nothing is on it. One that an early version saved from a template has what the template finds, which only the web shows.
    var isEmpty: Bool { draft.pages[index]["items"]?.array?.isEmpty ?? true && draft.pages[index]["preset"] == nil }
    var canSaveForEveryone: Bool { isChanged && session.canSaveForEveryone }

    /// Names the one that shows, at a pause in the typing. The whole menu is drawn again for a name, and letters typed meanwhile would
    /// be lost from the field.
    func rename(to name: String) {
        pause?.cancel()
        typing = nil
        if name.trimmingCharacters(in: .whitespacesAndNewlines) == self.name { return }
        typing = (shown, name)
        pause = Task {
            try? await Task.sleep(for: .milliseconds(300))
            if !Task.isCancelled { settle() }
        }
    }

    /// Takes in what was typed. Everything else that changes or saves the dashboards begins with it.
    func settle() {
        pause?.cancel()
        guard let (id, name) = typing else { return }
        typing = nil
        guard !isSaving, let index = draft.ids.firstIndex(of: id) else { return }
        draft.rename(at: index, to: name)
        typed = draft.pages[index]["name"]?.string ?? ""
    }

    // What changes while it is being saved would be lost with the editing, so nothing does.

    func setIcon(to icon: String) {
        if isSaving { return }
        settle()
        draft.setIcon(at: index, to: icon)
    }

    func move(by way: Int) {
        if isSaving { return }
        settle()
        draft.move(from: index, to: index + way)
    }

    /// - Parameter to: The place it is dropped before, as the system's list counts them.
    func move(from: Int, before to: Int) {
        if isSaving { return }
        settle()
        draft.move(from: from, to: to > from ? to - 1 : to)
    }

    func add() {
        if isSaving { return }
        settle()
        draft.add()
        shown = draft.ids.last!
        added = shown
    }

    func hasNamed() { added = nil }

    func remove() {
        if isSaving { return }
        settle()
        draft.remove(at: index)
        if !draft.ids.contains(shown) { shown = draft.ids.contains(began) ? began : draft.ids[0] }
    }

    /// Where the one that shows is in the main menu, once the editing has ended.
    func place(isSaved: Bool) -> Place {
        let ids = (isSaved ? draft : from).ids
        // Without saving, one that was removed is there again.
        let id = ids.contains(shown) && (isSaved || draft.ids.contains(began)) ? shown : began
        return id == ids.first || !ids.contains(id) ? .home : .dashboard(id)
    }

    /// Saves the dashboards, for this person or for everyone.
    func save(forEveryone: Bool) async throws {
        settle()
        isSaving = true
        defer { isSaving = false }
        if forEveryone { try await session.saveForEveryone(draft) } else if isChanged { try await session.save(draft) }
    }
}

extension EnvironmentValues {
    /// The dashboards while they are changed.
    @Entry var editing: Binding<DashboardEditing?> = .constant(nil)
    /// What kept them from being saved. An iPad can go to another tab as the editing ends, so it isn't the dashboard's to say.
    @Entry var editingProblem: Binding<EditingProblem?> = .constant(nil)
}

struct EditingProblem {
    let title: String
    let why: String
}

/// What a dashboard has in its top bar for changing it: "…" with Edit, and while editing its icon and name, and Done.
struct DashboardTools: ViewModifier {
    let dashboard: String?
    /// An iPad's bar has the places in the menu, which leaves room for one button. What editing needs is then in the heading's row, and
    /// a dashboard is added from "…". A phone adds one in its list of them.
    var isBesidePlaces = true
    @Environment(Session.self) private var session
    @Environment(Servers.self) private var servers
    @Environment(\.editing) @Binding private var editing: DashboardEditing?
    @Environment(\.place) @Binding private var place: Place
    @State private var isRemoving = false
    @State private var isSwitching = false
    @Environment(\.editingProblem) @Binding private var problem: EditingProblem?

    func body(content: Content) -> some View {
        content
            .toolbar {
                if editing == nil {
                    ToolbarItem(placement: .primaryAction) { ChoiceMenu(title: "More", systemImage: "ellipsis", choices: otherwise) }
                } else if let editing, !isBesidePlaces {
                    ToolbarItem(placement: .topBarLeading) { Naming(editing: editing).id(editing.shown) }.sharedBackgroundVisibility(.hidden)
                    ToolbarItemGroup(placement: .primaryAction) { buttons(editing) }
                }
            }
            .safeAreaInset(edge: .top, spacing: 0) {
                if let editing, isBesidePlaces {
                    HStack(spacing: 16) {
                        Naming(editing: editing).id(editing.shown)
                        Spacer()
                        buttons(editing).labelStyle(.iconOnly).font(.title3).frame(minWidth: 44, minHeight: 44).contentShape(.rect)
                    }
                    .padding(.horizontal)
                    .padding(.bottom, 8)
                }
            }
            .navigationBarTitleDisplayMode(isBesidePlaces && editing == nil ? .automatic : .inline)
            .sheet(isPresented: $isSwitching) { NavigationStack { ServersView(isSheet: true) }.themed() }
            .onChange(of: servers.timesTouched) { isSwitching = false }
            .confirm(
                "Remove \(shownName)?", isPresented: $isRemoving,
                message: "Everything on it goes with it. Apps stay installed, and can be found by searching.", action: "Remove"
            ) { withAnimation { editing?.remove() } }
    }

    @ViewBuilder private func buttons(_ editing: DashboardEditing) -> some View {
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

    private var shownName: String { editing.map { $0.name.isEmpty ? $0.defaultName : $0.name } ?? "" }

    private var otherwise: [Choice] {
        var choices = [Choice("Edit", "pencil", isDisabled: !session.canEditDashboards) { withAnimation { editing = DashboardEditing(session, on: dashboard) } }]
        if session.hasOwnDashboards {
            choices.append(Choice("Undo my changes", "arrow.counterclockwise") { Task { await attempt("Couldn’t save Home") { try await session.undoDashboards() } } })
        }
        // A second button would put both into a menu of the system's, with this one inside it.
        if isBesidePlaces, servers.sessions.count > 1 { choices.append(Choice("Switch boats", "arrow.left.arrow.right") { isSwitching = true }) }
        return choices
    }

    private func whileEditing(_ editing: DashboardEditing) -> [Choice] {
        var choices: [Choice] = []
        if isBesidePlaces { choices.append(Choice("Add a dashboard", "plus") { withAnimation { editing.add() } }) }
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
            // Two taps can both come before the button is off.
            if editing.isSaving { return }
            do {
                try await editing.save(forEveryone: forEveryone)
                finish(editing, isSaved: true)
            } catch where self.editing !== editing {
                // Another boat or another person is there by now, and it isn't about them.
            } catch let error as OwnDashboardsStay {
                // Everyone has them, but the list here is still the one the editing began with.
                finish(editing, isSaved: false)
                problem = EditingProblem(title: "Couldn’t save Home", why: error.why)
            } catch {
                problem = EditingProblem(title: forEveryone ? "Couldn’t save it for everyone" : "Couldn’t save Home", why: why(error))
            }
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

    private func why(_ error: any Error) -> String { (error as? ServerError)?.message ?? "Can’t reach the server." }

    @discardableResult private func attempt(_ title: String, _ act: () async throws -> Void) async -> Bool {
        do {
            try await act()
            return true
        } catch {
            problem = EditingProblem(title: title, why: why(error))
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
            TextField("Dashboard name", text: $typed, prompt: Text(editing.defaultName).foregroundStyle(.primary))
                .font(.headline)
                .focused($isNaming)
                .submitLabel(.done)
                .onSubmit { editing.settle() }
                .accessibilityIdentifier("Dashboard name")
                .padding(.horizontal, 12)
                .frame(width: 180, height: 40)
                .background(Color(.tertiarySystemFill), in: .rect(cornerRadius: 12))
        }
        .disabled(editing.isSaving)
        .dynamicTypeSize(...DynamicTypeSize.xxLarge)
        .onChange(of: typed) {
            // As long as the web allows, which counts as it does.
            while typed.utf16.count > 40 { typed.removeLast() }
            editing.rename(to: typed)
        }
        // One that is moved is given the name it had by its place. What was typed here stays, which can be a letter further by now.
        .onChange(of: editing.name) { if editing.name != editing.typed { typed = editing.name } }
        .onAppear {
            typed = editing.name
            isNaming = editing.added == editing.shown
        }
        // The system puts the cursor at the end as the field gets the keyboard, so this comes after.
        .task(id: isNaming) {
            guard isNaming, editing.added == editing.shown else { return }
            editing.hasNamed()
            try? await Task.sleep(for: .milliseconds(50))
            UIApplication.shared.sendAction(#selector(UIResponder.selectAll(_:)), to: nil, from: nil, for: nil)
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
    @State private var chosen: Choice?
    @ScaledMetric private var rowHeight = 48

    var body: some View {
        if isNight {
            Button(title, systemImage: systemImage) { isOpen = true }
                .onChange(of: servers.timesTouched) { isOpen = false }
                .popover(isPresented: $isOpen) {
                    List(choices) { choice in
                        choice.button {
                            chosen = choice
                            isOpen = false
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
                    // A question can't open until the list is gone.
                    .onDisappear {
                        chosen?.act()
                        chosen = nil
                    }
                }
        } else {
            Menu(title, systemImage: systemImage) { ForEach(choices) { $0.button($0.act) } }.menuOrder(.fixed)
        }
    }
}
