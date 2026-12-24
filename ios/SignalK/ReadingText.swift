import SignalKCore
import SwiftUI

/// A value from the boat, with a chevron on the side an angle is on.
struct ReadingText: View {
    let parts: [ValuePart]
    /// Whether it is the subject of its page, in a large title, and not the end of a row.
    var isSubject = false
    @Environment(\.dynamicTypeSize) private var textSize

    var body: some View {
        text.font(isSubject ? .largeTitle.weight(.semibold) : .body).monospacedDigit().accessibilityLabel(BoatData.text(parts))
    }

    private var text: Text {
        parts.enumerated().reduce(Text(verbatim: "")) { text, next in
            let part = next.element
            let start = Text(verbatim: (next.offset > 0 ? ", " : "") + (part.name.map { "\($0) " } ?? ""))
            guard part.isSided else { return Text("\(text)\(start)\(Text(verbatim: part.text))") }
            return Text("\(text)\(start)\(chevron(.port, part))\(Text(verbatim: part.text))\(chevron(.starboard, part))")
        }
    }

    /// Lifts the chevron from the baseline to the middle of the number.
    private var lift: CGFloat {
        let size = UITraitCollection(preferredContentSizeCategory: UIContentSizeCategory(textSize))
        func height(_ style: UIFont.TextStyle) -> CGFloat { UIFont.preferredFont(forTextStyle: style, compatibleWith: size).capHeight }
        return (isSubject ? height(.largeTitle) - height(.title2) : height(.body) - height(.footnote)) / 2
    }

    /// Where a value stands alone both sides keep their room, so the number stays put when it changes sides.
    private func chevron(_ side: Side, _ part: ValuePart) -> Text {
        guard part.side == side || parts.count == 1 else { return Text(verbatim: "") }
        return Text(Image(systemName: side == .port ? "chevron.left" : "chevron.right"))
            .font(isSubject ? .title2.bold() : .footnote.bold()).baselineOffset(lift)
            .foregroundStyle(part.side == side ? AnyShapeStyle(.tint) : AnyShapeStyle(.clear))
    }
}
