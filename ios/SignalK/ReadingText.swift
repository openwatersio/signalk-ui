import SignalKCore
import SwiftUI

/// A value from the boat, with a chevron on the side an angle is on.
struct ReadingText: View {
    let parts: [ValuePart]
    /// Smaller than the number it points from.
    var chevronFont = Font.footnote

    var body: some View {
        text.monospacedDigit().accessibilityLabel(BoatData.text(parts))
    }

    private var text: Text {
        parts.enumerated().reduce(Text(verbatim: "")) { text, next in
            let part = next.element
            let start = Text(verbatim: (next.offset > 0 ? ", " : "") + (part.name.map { "\($0) " } ?? ""))
            guard part.isSided else { return Text("\(text)\(start)\(Text(verbatim: part.text))") }
            return Text("\(text)\(start)\(chevron(.port, part))\(Text(verbatim: part.text))\(chevron(.starboard, part))")
        }
    }

    /// Where a value stands alone both sides keep their room, so the number stays put when it changes sides.
    private func chevron(_ side: Side, _ part: ValuePart) -> Text {
        guard part.side == side || parts.count == 1 else { return Text(verbatim: "") }
        return Text(Image(systemName: side == .port ? "chevron.left" : "chevron.right"))
            .font(chevronFont.weight(.bold)).foregroundStyle(part.side == side ? AnyShapeStyle(.tint) : AnyShapeStyle(.clear))
    }
}
