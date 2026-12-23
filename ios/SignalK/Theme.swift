import SignalKCore
import SwiftUI

/// The colors someone chose for this device.
enum Appearance: String, CaseIterable {
    case automatic, light, dark, night

    var label: String { rawValue.capitalized }

    fileprivate func look(devicePrefersDark: Bool) -> Look {
        Look(rawValue: rawValue) ?? Look(Conditions(), devicePrefersDark: devicePrefersDark)
    }

    /// Nothing for Automatic, so the device's own setting stays readable.
    fileprivate var colorScheme: ColorScheme? {
        switch self {
        case .automatic: nil
        case .light: .light
        case .dark, .night: .dark
        }
    }
}

extension Color {
    init(rgb: UInt32) {
        let (red, green, blue) = parts(rgb)
        self.init(.sRGB, red: red, green: green, blue: blue)
    }

    /// The color that comes out as `rgb` when seen through a filter.
    init(rgb: UInt32, through filter: UInt32) {
        let (color, filter) = (parts(rgb), parts(filter))
        self.init(
            .sRGB, red: min(color.red / filter.red, 1), green: min(color.green / filter.green, 1),
            blue: min(color.blue / filter.blue, 1))
    }
}

private func parts(_ rgb: UInt32) -> (red: Double, green: Double, blue: Double) {
    (Double(rgb >> 16 & 0xFF) / 255, Double(rgb >> 8 & 0xFF) / 255, Double(rgb & 0xFF) / 255)
}

/// Colors everything inside. Light and dark use the system's own neutrals and take only the tint from our tokens.
///
/// Night is the system's dark colors seen through a filter of our Night text color. That turns white into exactly that
/// color and leaves black black. Setting colors one by one can't do it: the menu's labels ignore them and stay white.
struct Themed: ViewModifier {
    let appearance: Appearance
    @Environment(\.colorScheme) private var deviceScheme

    func body(content: Content) -> some View {
        let look = appearance.look(devicePrefersDark: deviceScheme == .dark)
        let filter = look == .night ? look.palette.foreground : 0xFFFFFF
        content
            .tint(Color(rgb: look.palette.primary, through: filter))
            .colorMultiply(Color(rgb: filter))
            .preferredColorScheme(appearance.colorScheme)
    }
}
