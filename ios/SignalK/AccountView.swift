import SwiftUI

struct AccountView: View {
    @Binding var appearance: Appearance

    var body: some View {
        NavigationStack {
            List {
                Picker("Appearance", selection: $appearance) {
                    ForEach(Appearance.allCases, id: \.self) { Text($0.label) }
                }
                .pickerStyle(.inline)
            }
            .navigationTitle("Account")
        }
    }
}
