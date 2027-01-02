import SignalKCore
import SignalKServer
import SwiftUI

/// The form for a connection, with what belongs above it.
struct ConnectionFields<Above: View>: View {
    @Environment(Session.self) private var session
    @Binding var entry: ConnectionEntry
    let isSaving: Bool
    @ViewBuilder let above: Above

    var body: some View {
        ScrollViewReader { scroll in
            List {
                above
                SchemaFormRows(form: entry.rows, values: entered, errors: .constant(entry.errors), pushed: [".kind"])
                if ConnectionForm.sendsToken(entry.values) {
                    SchemaFormRows(form: ConnectionForm.tokenForm, values: entered, errors: .constant([:]))
                }
            }
            .disabled(isSaving)
            .onChange(of: entry.checks) {
                guard let wrong = entry.firstWrong else { return }
                // The first thing that is wrong may be off the screen.
                withAnimation { scroll.scrollTo(wrong.row, anchor: .center) }
                AccessibilityNotification.Announcement("\(wrong.title): \(wrong.error)").post()
            }
        }
        // What was typed stays, whenever these arrive.
        .task(id: session.link?.address) { if let found = try? await session.serialPorts() { entry.ports = found } }
        .task(id: session.link?.address) { if let has = try? await session.hasCanboat() { entry.hasCanboat = has } }
    }

    private var entered: Binding<JSON> { Binding { ConnectionForm.withoutEmpty(entry.values) } set: { entry.take($0) } }
}
