import SignalKCore
import SwiftUI

/// The rows of a form made from a schema, for a `List`. It draws what the form has for the values, and writes what
/// someone enters back to them. Loading, saving and leaving belong to the page around it.
struct SchemaFormRows: View {
    let form: SchemaForm
    @Binding var values: JSON
    /// What is wrong, by the setting's `id`.
    @Binding var errors: [String: String]
    /// The settings that can be read and not changed, by `id`.
    var fixed: Set<String> = []
    /// What is open of a list. A form without one needs none.
    var open: Binding<SchemaFormPlace?> = .constant(nil)

    var body: some View {
        ForEach(form.groups(for: values)) { group in
            Section {
                ForEach(group.fields) { field in
                    if field.isList {
                        SchemaFormList(form: form, field: field, values: $values, errors: $errors, open: open)
                    } else {
                        row(field).id(field.id).disabled(fixed.contains(field.id))
                    }
                }
            } header: {
                if let title = group.title { Text(title) }
            }
        }
    }

    private func value(of field: SchemaForm.Field) -> JSON? { values.read(field.path) }
    private func set(_ value: JSON?, _ field: SchemaForm.Field) { values = values.writing(value, at: field.path) }

    @ViewBuilder private func row(_ field: SchemaForm.Field) -> some View {
        switch field.kind {
        case .list: EmptyView()
        case .toggle:
            Toggle(isOn: Binding { value(of: field)?.bool ?? false } set: { set(.bool($0), field) }) { label(field) }
        case .choice(let choices):
            VStack(alignment: .leading, spacing: 2) {
                let chosen = value(of: field)
                // Each choice goes by its value as text, and nothing chosen by none.
                let pick = Binding { chosen?.text ?? "" } set: { id in if id != chosen?.text { set(choices.first { $0.id == id }?.value, field) } }
                Picker(field.title, selection: pick) {
                    // Nothing is chosen until someone chooses, and a saved value that isn't listed stays as it is.
                    if let chosen, !choices.contains(where: { $0.value == chosen }) { Text(chosen.entry).tag(chosen.text) }
                    if chosen == nil { Text("").tag("") } else if !field.isRequired { Text(SchemaForm.notSet).tag("") }
                    ForEach(choices) { Text($0.title).tag($0.id) }
                }
                under(field)
            }
        case .text(let isSecret):
            let text = Binding { value(of: field)?.string ?? "" } set: { set($0.isEmpty ? nil : .string($0), field) }
            EntryRow(title: field.title) {
                Group {
                    if isSecret {
                        SecureField(field.title, text: text)
                    } else {
                        TextField(field.title, text: text)
                    }
                }
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
            } under: {
                under(field)
            }
        case .number(let isWhole):
            EntryRow(title: field.title) {
                NumberField(title: field.title, isWhole: isWhole, canBeNegative: field.canBeNegative, value: Binding { value(of: field) } set: { set($0, field) })
            } under: {
                under(field)
            }
        }
    }

    /// What is wrong takes the place of the help, so the row keeps its height.
    @ViewBuilder private func under(_ field: SchemaForm.Field) -> some View {
        if let error = errors[field.id] {
            Text(error).font(.subheadline).foregroundStyle(.wrong)
        } else if let help = field.help {
            Text(help).font(.subheadline).foregroundStyle(.secondary)
        }
    }

    private func label(_ field: SchemaForm.Field) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(field.title)
            under(field)
        }
    }
}

/// One row for something typed: its name at the leading end and what is typed at the trailing end, as the system's own
/// settings have it. The system puts the field under the name when the text is large.
private struct EntryRow<Entry: View, Under: View>: View {
    let title: String
    @ViewBuilder let entry: Entry
    @ViewBuilder let under: Under
    @FocusState private var isTyping: Bool
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            LabeledContent {
                // At the largest text sizes the system puts the field under its name, where it starts at the leading end.
                entry.multilineTextAlignment(textSize.isAccessibilitySize ? .leading : .trailing).focused($isTyping)
            } label: {
                // The field says the name to a screen reader.
                Text(title).accessibilityHidden(true)
            }
            under
        }
        .contentShape(.rect)
        .onTapGesture { isTyping = true }
    }
}

/// A number as someone types it. What they typed stays as they typed it, so "1." isn't rewritten while they go on.
private struct NumberField: View {
    let title: String
    let isWhole: Bool
    let canBeNegative: Bool
    @Binding var value: JSON?
    @State private var text = ""

    var body: some View {
        TextField(title, text: $text)
            // The pads for numbers have no minus.
            .keyboardType(canBeNegative ? .numbersAndPunctuation : isWhole ? .numberPad : .decimalPad)
            .onChange(of: text) { _, text in
                let entered = JSON.entered(number: text)
                if entered != value { value = entered }
            }
            .onChange(of: value, initial: true) { _, value in
                if JSON.entered(number: text) != value { text = value?.entry ?? "" }
            }
    }
}
