import SignalKCore
import SignalKServer
import SwiftUI

/// The server's words for what went wrong, or that it couldn't be asked.
private func reason(_ error: Error) -> String { (error as? ServerError)?.message ?? "Can’t reach the server." }

/// What the page joins: the order as the server keeps it, the sources that report the same values now, and the names people
/// gave them.
private struct SourceOrder: Sendable {
    let saved: JSON
    let groups: [SourceGroup]
    let names: [String: String]
    /// Whether only apps can set the course. Nothing from a server without the setting.
    let ignoresInstrumentCourses: Bool?
}

/// Which source to prefer when several report the same data, as a form to save or leave.
struct SourcePriorityView: View {
    /// Leaves for the standard admin UI, which has the orders that single values have of their own.
    let onAdmin: () -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var order = Loading<SourceOrder>.waiting
    /// Finishes "Couldn’t load…" with whichever answer was missing.
    @State private var missing = "the priorities"

    var body: some View {
        Group {
            switch order {
            case .loaded(let order): SourcePriorityForm(order: order, onAdmin: onAdmin)
            case .waiting: unready { ProgressView() }
            case .failed(let why):
                unready {
                    ContentUnavailableView {
                        MessageLabel("Couldn’t load \(missing)", systemImage: "exclamationmark.triangle")
                    } description: { Text(why) } actions: { Button("Try again") { Task { await load() } } }
                }
            }
        }
        .task(id: session.link?.address) { await load() }
        // The boat's settings are an admin's.
        .onChange(of: session.access?.isAdmin == true, initial: true) { _, isAdmin in if !isAdmin { dismiss() } }
    }

    private func unready(@ViewBuilder content: () -> some View) -> some View {
        NavigationStack {
            content()
                .navigationTitle("Source priority")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } } }
        }
    }

    private func load() async {
        // What someone is changing stays when the connection drops and comes back.
        guard order.value == nil else { return }
        order = .waiting
        do {
            missing = "the priorities"
            let saved = try await session.priorities()
            missing = "the sources"
            let groups = try await session.sourceGroups()
            async let names = session.sourceNames()
            // A boat that won't say leaves the switch out, and the order can still be set.
            let ignores = try? await session.ignoresInstrumentCourses()
            order = .loaded(SourceOrder(saved: saved, groups: groups, names: await names, ignoresInstrumentCourses: ignores))
        } catch {
            if !(error is CancellationError) { order = .failed(reason(error)) }
        }
    }
}

private struct SourcePriorityForm: View {
    let order: SourceOrder
    let onAdmin: () -> Void
    @Environment(Session.self) private var session
    @Environment(\.dismiss) private var dismiss
    @State private var groups: [SourceGroup]
    /// As typed, so it can be empty while someone types a new one.
    @State private var delay: String
    @State private var delayProblem: String?
    @State private var problem: String?
    @State private var isBusy = false
    @State private var isLeavingForAdmin = false
    @FocusState private var isTypingDelay: Bool
    private let savedDelay: String

    init(order: SourceOrder, onAdmin: @escaping () -> Void) {
        self.order = order
        self.onAdmin = onAdmin
        savedDelay = Priorities.seconds(Priorities.delay(of: order.saved))
        _groups = State(initialValue: order.groups)
        _delay = State(initialValue: savedDelay)
    }

    private var changed: Set<String> { Set(zip(groups, order.groups).filter { $0 != $1 }.map(\.0.id)) }
    private var hasChanges: Bool { !changed.isEmpty || delay != savedDelay }

    var body: some View {
        FormSheet(title: "Source priority", hasHandles: true, hasChanges: hasChanges, isBusy: isBusy, onSave: save) {
            if groups.isEmpty {
                Section {
                    ContentUnavailableView {
                        MessageLabel("Nothing to choose between", systemImage: "arrow.up.arrow.down")
                    } description: { Text("Data shows up here when more than one source reports it.") }
                }
            }
            ForEach($groups) { $group in
                Section(group.title) {
                    Toggle("Use this order", isOn: Binding { !group.isInactive } set: { group.isInactive = !$0 })
                    ForEach(Array(group.sources.enumerated()), id: \.element) { place, source in
                        SourceRow(place: place + 1, source: source, name: order.names[source]).opacity(group.isInactive ? 0.6 : 1)
                    }
                    .onMove { group.sources.move(fromOffsets: $0, toOffset: $1) }
                }
            }
            Section("Switching") {
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Delay (seconds)")
                            Text("Before using the next source").font(.subheadline).foregroundStyle(.secondary)
                        }
                        .accessibilityHidden(true)
                        Spacer()
                        TextField("", text: $delay)
                            .keyboardType(.decimalPad).multilineTextAlignment(.trailing).frame(width: 88).focused($isTypingDelay)
                            .accessibilityLabel("Delay (seconds)").accessibilityHint(delayProblem ?? "Before using the next source")
                    }
                    if let delayProblem { Problem(delayProblem).font(.subheadline) }
                }
                let overrides = Priorities.overrides(of: order.saved)
                if overrides > 0 {
                    Button { if hasChanges { isLeavingForAdmin = true } else { leaveForAdmin() } } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("\(overrides) \(overrides == 1 ? "value has" : "values have") an order of their own").foregroundStyle(Color.primary)
                            Text("Change them in the standard admin UI").font(.subheadline).foregroundStyle(Color.secondary)
                        }
                    }
                }
            }
            if let ignores = order.ignoresInstrumentCourses { Section("Courses") { CoursesSwitch(ignores: ignores) } }
            if let problem { Section { Problem(problem) } }
        }
        .onChange(of: delay) { delayProblem = nil }
        .confirm(
            "Leave without saving?", isPresented: $isLeavingForAdmin, message: "Your changes to these settings will be lost.", action: "Leave",
            cancel: "Keep editing", perform: leaveForAdmin)
    }

    private func leaveForAdmin() {
        dismiss()
        onAdmin()
    }

    private func save() {
        let typed = delay == savedDelay ? nil : Priorities.delay(typed: delay)
        guard delay == savedDelay || typed != nil else {
            delayProblem = "The delay needs to be more than 0"
            // The keyboard would cover what is wrong.
            isTypingDelay = false
            return
        }
        problem = nil
        isBusy = true
        Task {
            do {
                // Saving replaces all of it, so what goes back is what the server has now, with these changes.
                let saved = try await session.priorities()
                try await session.save(priorities: Priorities.toServer(saved: saved, groups: groups, changed: changed, delay: typed))
                dismiss()
            } catch is CancellationError { dismiss() } catch {
                let why = "Couldn’t save. \(reason(error))"
                problem = why
                AccessibilityNotification.Announcement(why).post()
            }
            isBusy = false
        }
    }
}

/// One source at its place in the order, under the name someone gave it when it has one.
private struct SourceRow: View {
    let place: Int
    let source: String
    let name: String?

    var body: some View {
        HStack(spacing: 12) {
            Text(String(place)).fontWeight(.semibold).monospacedDigit().foregroundStyle(.secondary).frame(minWidth: 20)
            VStack(alignment: .leading, spacing: 2) {
                Text(name ?? source)
                if name != nil { Text(source).font(.subheadline).foregroundStyle(.secondary) }
            }
        }
        .accessibilityElement(children: .combine)
    }
}

/// Whether instruments can set the course, or only apps. It is saved when it is switched, and asks before it clears a course.
private struct CoursesSwitch: View {
    @Environment(Session.self) private var session
    @State private var ignores: Bool
    @State private var isAsking = false
    @State private var isBusy = false
    @State private var problem: String?

    init(ignores: Bool) { _ignores = State(initialValue: ignores) }

    var body: some View {
        Toggle(isOn: Binding { ignores } set: { if $0 { isAsking = true } else { set(false) } }) {
            Text("Ignore courses from instruments")
            Text("Only apps can set one, not a chart plotter")
        }
        .disabled(isBusy)
        .confirm(
            "Ignore courses from instruments?", isPresented: $isAsking,
            message: "If a chart plotter or other instrument set the course the boat is on now, it’s cleared right away. An autopilot following it through Signal K loses it.",
            action: "Ignore courses"
        ) { set(true) }
        if let problem { Problem(problem) }
    }

    private func set(_ ignores: Bool) {
        problem = nil
        isBusy = true
        Task {
            do {
                try await session.ignoreInstrumentCourses(ignores)
                self.ignores = ignores
            } catch {
                let why = "Couldn’t change it. \(reason(error))"
                problem = why
                AccessibilityNotification.Announcement(why).post()
            }
            isBusy = false
        }
    }
}
