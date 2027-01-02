import SignalKServer
import SwiftUI

/// One row for something typed: its label at the leading end and the field at the trailing end, as the system's own
/// settings have it, with what is wrong under them. Touching the row anywhere starts typing.
struct FormField<Field: View>: View {
    let label: String
    let problem: String?
    let field: Field
    @FocusState private var isTyping: Bool

    init(_ label: String, problem: String? = nil, @ViewBuilder field: () -> Field) {
        self.label = label
        self.problem = problem
        self.field = field()
    }

    var body: some View {
        FieldRow(label, problem: problem) { isTyping = true } field: { field.focused($isTyping) }
    }
}

/// The row itself, for a form that moves between its fields by its own rules.
struct FieldRow<Field: View>: View {
    let label: String
    let help: String?
    let problem: String?
    let type: () -> Void
    let field: Field
    @Environment(\.dynamicTypeSize) private var textSize

    init(_ label: String, help: String? = nil, problem: String? = nil, type: @escaping () -> Void, @ViewBuilder field: () -> Field) {
        self.label = label
        self.help = help
        self.problem = problem
        self.type = type
        self.field = field()
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            LabeledContent {
                // At the largest text sizes the system puts the field under its label, where it starts at the leading end.
                field.multilineTextAlignment(textSize.isAccessibilitySize ? .leading : .trailing)
                    .accessibilityLabel(label).accessibilityHint(problem ?? help ?? "")
            } label: {
                // The field says both to a screen reader. The system draws the second line as the smaller one.
                Text(label).accessibilityHidden(true)
                if let help { Text(help).accessibilityHidden(true) }
            }
            if let problem { Problem(problem).font(.subheadline) }
        }
        .contentShape(.rect)
        .onTapGesture(perform: type)
    }
}

/// What went wrong, where it happened.
struct Problem: View {
    let words: String
    init(_ words: String) { self.words = words }
    var body: some View { Label(words, systemImage: "exclamationmark.circle").foregroundStyle(.wrong) }
}

extension View {
    /// Says whether this page holds changes that aren't saved, so that a sign-in that ends doesn't close it.
    func unsaved(_ has: Bool) -> some View { modifier(Unsaved(has: has)) }
}

private struct Unsaved: ViewModifier {
    let has: Bool
    @Environment(Session.self) private var session: Session?
    @State private var holding = Holding()

    func body(content: Content) -> some View {
        content.onChange(of: has, initial: true) { holding.set(has, for: session) }
    }

    /// Lets go when the page is gone for good. A page behind another tab or under another page still has its changes, and
    /// only disappears.
    @MainActor private final class Holding {
        private var held: Session?

        func set(_ has: Bool, for session: Session?) {
            guard has != (held != nil) else { return }
            (has ? session : held)?.hold(unsaved: has)
            held = has ? session : nil
        }

        deinit {
            guard let held else { return }
            Task { @MainActor in held.hold(unsaved: false) }
        }
    }
}

/// A sheet for something new, or an edit with something to save: Cancel at the leading end, and what saves at the trailing end.
/// Leaving it with changes asks first.
struct FormSheet<Fields: View>: View {
    let title: String
    var save = "Save"
    /// Whether rows that can be put in order show their handles, which a list only does while it is edited.
    var hasHandles = false
    let hasChanges: Bool
    let isBusy: Bool
    let onSave: () -> Void
    @ViewBuilder let fields: Fields
    @Environment(\.dismiss) private var dismiss
    @State private var isLeaving = false

    var body: some View {
        NavigationStack {
            Form { fields }
                .environment(\.editMode, .constant(hasHandles ? .active : .inactive))
                .disabled(isBusy)
                .navigationTitle(title)
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel") { if hasChanges { isLeaving = true } else { dismiss() } } }
                    ToolbarItem(placement: .confirmationAction) {
                        if isBusy { ProgressView() } else { Button(save, action: onSave).disabled(!hasChanges) }
                    }
                }
        }
        .interactiveDismissDisabled(hasChanges || isBusy)
        .unsaved(hasChanges)
        .background { SwipedAway { if hasChanges, !isBusy { isLeaving = true } } }
        .confirm(
            "Leave without saving?", isPresented: $isLeaving, message: "Your changes to these settings will be lost.", action: "Leave",
            cancel: "Keep editing"
        ) { dismiss() }
    }
}

/// Hears that someone tried to swipe a sheet away while it holds them back. SwiftUI stops the swipe and says nothing of it.
private struct SwipedAway: UIViewControllerRepresentable {
    let onTry: () -> Void

    func makeUIViewController(context: Context) -> Listener { Listener() }
    func updateUIViewController(_ listener: Listener, context: Context) { listener.onTry = onTry }

    final class Listener: UIViewController, UIAdaptivePresentationControllerDelegate {
        var onTry: () -> Void = {}
        /// SwiftUI's own listener, which still hears everything. UIKit asks what it answers to from wherever it likes.
        private nonisolated(unsafe) weak var first: UIAdaptivePresentationControllerDelegate?

        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            // The sheet is whatever was presented around this view.
            var sheet: UIViewController = self
            while let parent = sheet.parent { sheet = parent }
            guard let presentation = sheet.presentationController, presentation.delegate !== self else { return }
            first = presentation.delegate
            presentation.delegate = self
        }

        func presentationControllerDidAttemptToDismiss(_ presentation: UIPresentationController) {
            first?.presentationControllerDidAttemptToDismiss?(presentation)
            onTry()
        }

        nonisolated override func responds(to selector: Selector!) -> Bool { super.responds(to: selector) || first?.responds(to: selector) == true }
        nonisolated override func forwardingTarget(for selector: Selector!) -> Any? { first?.responds(to: selector) == true ? first : super.forwardingTarget(for: selector) }
    }
}
