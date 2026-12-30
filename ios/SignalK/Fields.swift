import SwiftUI

/// A field under its label, which stays once the field is filled, with what is wrong under it.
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
        VStack(alignment: .leading, spacing: 4) {
            Text(label).font(.subheadline).foregroundStyle(.secondary).accessibilityHidden(true)
            field.focused($isTyping).accessibilityLabel(label).accessibilityHint(problem ?? "")
            if let problem { Problem(problem).font(.subheadline) }
        }
        .contentShape(.rect)
        .onTapGesture { isTyping = true }
    }
}

/// What went wrong, where it happened.
struct Problem: View {
    let words: String
    init(_ words: String) { self.words = words }
    var body: some View { Label(words, systemImage: "exclamationmark.circle").foregroundStyle(.wrong) }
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
