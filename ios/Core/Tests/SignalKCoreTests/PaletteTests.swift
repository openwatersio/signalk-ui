import Foundation
import SignalKCore
import Testing

@Suite struct PaletteTests {
    /// The backgrounds iOS puts words on: a page, the card of a list, and a field in either.
    @Test(arguments: [
        (Look.light, [0xFFFFFF, 0xF2F2F7]), (.dark, [0x000000, 0x1C1C1E, 0x2C2C2E]), (.night, [0x000000, 0x1C1C1E, 0x2C2C2E])
    ] as [(Look, [UInt32])])
    func wordsAboutAProblemCanBeRead(_ look: Look, _ backgrounds: [UInt32]) {
        for background in backgrounds {
            // At night a filter of the text color lies over everything, and only darkens what is behind the words.
            let contrast = contrast(look.palette.destructive, background)
            #expect(contrast >= 4.5, "\(look) on \(String(background, radix: 16)) is \(contrast)")
        }
    }

    private func contrast(_ one: UInt32, _ other: UInt32) -> Double {
        let (light, dark) = (max(luminance(one), luminance(other)), min(luminance(one), luminance(other)))
        return (light + 0.05) / (dark + 0.05)
    }

    private func luminance(_ rgb: UInt32) -> Double {
        let parts = [rgb >> 16 & 0xFF, rgb >> 8 & 0xFF, rgb & 0xFF].map { part in
            let value = Double(part) / 255
            return value <= 0.04045 ? value / 12.92 : pow((value + 0.055) / 1.055, 2.4)
        }
        return 0.2126 * parts[0] + 0.7152 * parts[1] + 0.0722 * parts[2]
    }
}
