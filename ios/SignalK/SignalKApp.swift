import SignalKCore
import SwiftUI

@main
struct SignalKApp: App {
    @AppStorage("appearance") private var appearance = Appearance.automatic

    var body: some Scene {
        WindowGroup {
            MainView(appearance: $appearance)
                .modifier(Themed(appearance: appearance))
        }
    }
}
