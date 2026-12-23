import SignalKCore
import SwiftUI

private enum Place: String {
    case home, data, notifications, account
}

/// The main menu: a glass bar on a phone, and a bar or a sidebar on a tablet.
struct MainView: View {
    @Binding var appearance: Appearance
    @SceneStorage("place") private var place = Place.home

    var body: some View {
        TabView(selection: $place) {
            Tab("Home", systemImage: "house", value: Place.home) { NoServer(title: "Home") }
            Tab("Data", systemImage: "chart.xyaxis.line", value: Place.data) { NoServer(title: "Data") }
            Tab("Notifications", systemImage: "bell", value: Place.notifications) { NoServer(title: "Notifications") }
            Tab("Account", systemImage: "person.crop.circle", value: Place.account) { AccountView(appearance: $appearance) }
        }
        .tabViewStyle(.sidebarAdaptable)
    }
}

private struct NoServer: View {
    let title: LocalizedStringKey

    var body: some View {
        NavigationStack {
            ContentUnavailableView(
                "No server yet", systemImage: "sailboat", description: Text("This version can’t connect to Signal K.")
            )
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color(.systemGroupedBackground), ignoresSafeAreaEdges: .all)
            .navigationTitle(title)
        }
    }
}
