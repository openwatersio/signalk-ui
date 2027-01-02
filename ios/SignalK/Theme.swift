import SignalKCore
import SwiftUI

/// The colors someone chose for this device.
enum Appearance: String, CaseIterable {
    case automatic, light, dark, night

    var label: String { rawValue.capitalized }

    /// The colors to show, or nothing when that is up to the device. Leaving it to the system keeps the device's own
    /// setting readable.
    fileprivate func look(_ conditions: Conditions?, last: String) -> Look? {
        guard self == .automatic else { return Look(rawValue: rawValue) }
        // Until the boat answers, the colors it chose last time are the best guess. White at night would be the worst.
        guard let conditions else { return Look(rawValue: last) }
        let (light, dark) = (Look(conditions, devicePrefersDark: false), Look(conditions, devicePrefersDark: true))
        return light == dark ? light : nil
    }
}

nonisolated extension Color {
    init(rgb: UInt32) {
        let (red, green, blue) = parts(rgb)
        self.init(.sRGB, red: red, green: green, blue: blue)
    }

    /// The color that comes out as `rgb` when seen through a filter. For one that is brighter than the filter, that is past white.
    init(rgb: UInt32, through filter: UInt32) {
        let (color, filter) = (parts(rgb), parts(filter))
        self.init(
            .sRGB, red: color.red / filter.red, green: color.green / filter.green, blue: color.blue / filter.blue)
    }
}

private nonisolated func parts(_ rgb: UInt32) -> (red: Double, green: Double, blue: Double) {
    (Double(rgb >> 16 & 0xFF) / 255, Double(rgb >> 8 & 0xFF) / 255, Double(rgb & 0xFF) / 255)
}

extension View {
    /// Colors everything inside. Sheets are drawn outside whatever opened them, so each needs it too.
    func themed() -> some View { modifier(Themed()) }

    /// The button a page is about.
    func mainButton() -> some View { modifier(MainButton()) }
}

/// The system writes on its prominent buttons in white, which can't be read on the light blue of the dark looks.
private struct MainButton: ViewModifier {
    @Environment(\.colorScheme) private var scheme
    @Environment(\.isEnabled) private var isEnabled

    func body(content: Content) -> some View {
        content.buttonStyle(.borderedProminent)
            .foregroundStyle(!isEnabled ? AnyShapeStyle(.tertiary) : AnyShapeStyle(scheme == .dark ? Color.black : .white))
    }
}

/// Light and dark use the system's own neutrals and take only the tint from our tokens.
///
/// Night is the system's dark colors seen through a filter of our Night text color. That turns white into exactly that
/// color and leaves black black. Setting colors one by one can't do it: the menu's labels ignore them and stay white.
private struct Themed: ViewModifier {
    @AppStorage("appearance") private var appearance = Appearance.automatic
    @AppStorage("lastAutomatic") private var last = ""
    @Environment(Servers.self) private var servers
    @Environment(\.colorScheme) private var scheme
    @Environment(\.isSigningInAgain) private var isSigningInAgain
    @State private var layer = UUID()

    /// The boat whose sign-in ended while someone was changing it, when this is the layer they see.
    private var signingInAgain: Binding<Bool> {
        Binding { !isSigningInAgain && servers.layers.last == layer && servers.open?.signInEndedFor != nil } set: { _ in }
    }

    func body(content: Content) -> some View {
        let conditions = servers.open?.conditions
        let chosen = appearance.look(conditions, last: servers.open == nil ? "" : last)
        let look = chosen ?? (scheme == .dark ? .dark : .light)
        let filter = look == .night ? look.palette.foreground : 0xFFFFFF
        content
            .environment(\.isNight, look == .night)
            .tint(Color(rgb: look.palette.primary, through: filter))
            .colorMultiply(Color(rgb: filter))
            .preferredColorScheme(chosen.map { $0 == .light ? .light : .dark })
            .onAppear { if !isSigningInAgain, !servers.layers.contains(layer) { servers.layers.append(layer) } }
            .onDisappear { servers.layers.removeAll { $0 == layer } }
            // Over whatever is open, a form's sheet included, which stays as it was underneath.
            .sheet(isPresented: signingInAgain) {
                if let session = servers.open {
                    NavigationStack { SignInView(session: session, again: session.signInEndedFor) }
                        .interactiveDismissDisabled()
                        .themed()
                        // Outside its colors, which would otherwise count it as a layer and close it.
                        .environment(\.isSigningInAgain, true)
                }
            }
            .onChange(of: conditions, initial: true) {
                guard appearance == .automatic, conditions != nil else { return }
                last = chosen?.rawValue ?? ""
            }
    }
}

/// Words that say something is wrong. The system's red is for icons and buttons: as small text on white it is too faint.
///
/// At night these words look like any other. Our red for them is brighter than the filter lets through, and a darker one
/// would be hard to read.
nonisolated struct Wrong: ShapeStyle {
    func resolve(in environment: EnvironmentValues) -> Color {
        if environment.isNight { return .white }
        return Color(rgb: (environment.colorScheme == .dark ? Look.dark : .light).palette.destructive)
    }
}

nonisolated extension ShapeStyle where Self == Wrong {
    static var wrong: Wrong { Wrong() }
}

extension EnvironmentValues {
    /// Inside the sheet that asks for a sign-in again, which is no layer to open another over.
    @Entry var isSigningInAgain = false
}

nonisolated extension EnvironmentValues {
    /// Whether the Night colors are on. Menus and system alerts are drawn outside them, in white.
    @Entry var isNight = false
}

extension View {
    /// Pictures and web pages keep their own colors, so at night they lose them first and then go through the filter.
    @ViewBuilder func reddenedAtNight(_ isNight: Bool) -> some View {
        grayscale(isNight ? 1 : 0)
    }

    /// Asks before something that can't be undone, or that others notice. At night a sheet of ours asks, because the system's has white text.
    func confirm(
        _ title: String, isPresented: Binding<Bool>, message: String = "", action: String, role: ButtonRole? = .destructive,
        cancel: String = "Cancel", perform: @escaping () -> Void
    ) -> some View {
        modifier(Confirm(title: title, isPresented: isPresented, message: message, action: action, role: role, cancel: cancel, perform: perform))
    }

    /// Says something that has to be read, in the same way.
    func notice(_ title: String, isPresented: Binding<Bool>, message: String) -> some View {
        modifier(Confirm(title: title, isPresented: isPresented, message: message))
    }
}

private struct Confirm: ViewModifier {
    let title: String
    @Binding var isPresented: Bool
    let message: String
    var action: String?
    var role: ButtonRole?
    var cancel = "Cancel"
    var perform: () -> Void = {}
    private var close: String { action == nil ? "Close" : cancel }
    @Environment(\.isNight) private var isNight

    func body(content: Content) -> some View {
        content
            .alert(title, isPresented: Binding { isPresented && !isNight } set: { isPresented = $0 }) {
                if let action { Button(action, role: role, action: perform) }
                Button(close, role: .cancel) {}
            } message: { if !message.isEmpty { Text(message) } }
            .sheet(isPresented: Binding { isPresented && isNight } set: { isPresented = $0 }) {
                VStack(spacing: 16) {
                    Text(title).font(.headline)
                    if !message.isEmpty { Text(message).font(.subheadline).foregroundStyle(.secondary) }
                    if let action {
                        Button(action, role: role) {
                            isPresented = false
                            perform()
                        }
                        .mainButton()
                    }
                    Button(close, role: .cancel) { isPresented = false }
                }
                .multilineTextAlignment(.center)
                .padding()
                .presentationDetents([.medium])
                .themed()
            }
    }
}
