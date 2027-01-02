import SignalKCore
import SwiftUI

/// One thing in a form's list, by the `id` of the list and its place in it.
struct SchemaFormPlace: Hashable {
    let list: String
    let place: Int
}

/// The rows of a list in a form: one for each thing in it, which opens a page of its own, and one that adds another.
struct SchemaFormList: View {
    let form: SchemaForm
    let field: SchemaForm.Field
    @Binding var values: JSON
    @Binding var errors: [String: String]
    /// What is open. The page around the form keeps it, since a row goes away when it scrolls out of sight.
    @Binding var open: SchemaFormPlace?

    var body: some View {
        ForEach(form.items(of: field, in: values)) { item in
            Button { open = SchemaFormPlace(list: field.id, place: item.place) } label: {
                HStack {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(item.name).foregroundStyle(Color.primary)
                        if let error = error(at: item.place) { Text(error).font(.subheadline).foregroundStyle(.wrong) }
                    }
                    Spacer()
                    // It looks like the rows that open a page, which it does.
                    Image(systemName: "chevron.forward").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary).accessibilityHidden(true)
                }
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .id(item.id)
            .swipeActions {
                Button("Remove", systemImage: "trash", role: .destructive) { form.remove(item.place, of: field, from: &values, &errors) }
            }
        }
        Button {
            values = form.adding(to: field, in: values)
            open = SchemaFormPlace(list: field.id, place: form.items(of: field, in: values).count - 1)
        } label: { Label("Add", systemImage: "plus") }
            .accessibilityLabel("Add to \(field.title)")
    }

    private func error(at place: Int) -> String? {
        guard case .list(let item) = field.kind, let value = values.read(field.path)?.array?[place] else { return nil }
        return item.firstWrong(in: value, errors: field.errors(at: place, in: errors))?.error
    }
}

/// The page of one thing in a list. What changes here is part of the form it came from, which saves it.
struct SchemaFormItemPage: View {
    @Environment(\.dismiss) private var dismiss
    let form: SchemaForm
    let at: SchemaFormPlace
    @Binding var values: JSON
    @Binding var errors: [String: String]
    @State private var isRemoved = false

    private var field: SchemaForm.Field? { form.groups(for: values).flatMap(\.fields).first { $0.id == at.list } }

    var body: some View {
        if let field, case .list(let item) = field.kind {
            let name = form.items(of: field, in: values).first { $0.place == at.place }?.name ?? ""
            List {
                SchemaFormRows(
                    form: item,
                    values: Binding { values.read(field.path)?.array?.dropFirst(at.place).first ?? .object([:]) } set: {
                        values = values.replacing(at.place, of: field.path, with: $0)
                    },
                    errors: .constant(field.errors(at: at.place, in: errors)))
                Section {
                    Button("Remove", role: .destructive) {
                        isRemoved = true
                        dismiss()
                    }
                    .accessibilityLabel("Remove \(name)")
                }
            }
            .navigationTitle(name)
            .navigationBarTitleDisplayMode(.inline)
            // The next one takes its place at once, and would show while this page slides away.
            .onDisappear { if isRemoved { form.remove(at.place, of: field, from: &values, &errors) } }
        }
    }
}

extension SchemaForm {
    fileprivate func remove(_ place: Int, of field: Field, from values: inout JSON, _ errors: inout [String: String]) {
        (values, errors) = removing(place, of: field, from: values, errors: errors)
    }
}
