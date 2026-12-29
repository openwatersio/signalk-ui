import SignalKCore
import SignalKServer
import SwiftUI

/// The typeface of the widgets, which is the web's.
enum WidgetFont {
    static let words = Font.custom(medium, size: 12, relativeTo: .caption)

    static let medium = "RobotoFlex-Medium"
    static let semibold = "RobotoFlex-SemiBold"

    /// Widths are the font's, less the letter spacing.
    static let digit = 0.54
    /// The room of the chevrons beside a number.
    static let chevrons = 1.2
    private static let widths: [Character: Double] = [".": 0.28, ",": 0.28, "-": 0.32, "%": 0.9, "°": 0.35]

    /// How wide a text is drawn, as a share of its size. Anything that isn't listed is about as wide as a digit.
    static func width(_ text: String) -> Double { text.reduce(0) { $0 + (widths[$1] ?? digit) } }
}

/// Shares the room of a row or a column between its parts, as each says. One that says nothing takes what it needs.
private struct Shares: Layout {
    struct Grow: LayoutValueKey { static let defaultValue = 0.0 }
    /// What one takes on top of its share.
    struct Extra: LayoutValueKey { static let defaultValue: CGFloat = 0 }

    let isRow: Bool
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize { proposal.replacingUnspecifiedDimensions() }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let across = isRow ? bounds.height : bounds.width
        let along = isRow ? bounds.width : bounds.height
        let needs = subviews.map { view -> CGFloat? in
            guard view[Grow.self] == 0 else { return nil }
            let size = view.sizeThatFits(isRow ? .init(width: nil, height: across) : .init(width: across, height: nil))
            return isRow ? size.width : size.height
        }
        let extra = subviews.map { $0[Extra.self] }.reduce(0, +)
        let room = max(0, along - extra - needs.compactMap(\.self).reduce(0, +) - spacing * CGFloat(max(0, subviews.count - 1)))
        let total = subviews.map { $0[Grow.self] }.reduce(0, +)
        var at = isRow ? bounds.minX : bounds.minY
        for (view, need) in zip(subviews, needs) {
            let length = need ?? view[Extra.self] + room * view[Grow.self] / total
            let size = isRow ? CGSize(width: length, height: across) : CGSize(width: across, height: length)
            view.place(at: isRow ? .init(x: at, y: bounds.minY) : .init(x: bounds.minX, y: at), proposal: .init(size))
            at += length + spacing
        }
    }
}

/// What is in a widget: its values, laid out for its size.
struct WidgetBody: View {
    let drawing: WidgetDrawing
    let size: CellSize
    /// The small text of a widget, which grows with the text size someone chose.
    @ScaledMetric(relativeTo: .caption) private var small = 12.0

    var body: some View { if let part = drawing.part { view(part) } }

    private func view(_ part: WidgetPart) -> AnyView {
        switch part {
        case .row(let parts, _): AnyView(Shares(isRow: true) { each(parts) })
        case .column(let parts, _): AnyView(Shares(isRow: false) { each(parts) })
        case .value(let slot, let label, let of, _):
            AnyView(drawn(slot) { slot in
                let whole = of.flatMap { drawing.slots[$0] }
                // The whole says the unit of both, unless they differ.
                let note = [label, whole?.unit == slot.unit && whole != nil ? nil : slot.unit, whole.map { "of \($0.said)" }]
                Stacked(slot: slot, note: note.compactMap(\.self).joined(separator: " "), noteLevel: whole?.level, small: small)
            })
        case .inline(let slot, let align, _):
            AnyView(drawn(slot) { slot in
                Held(slot.room) { needed in
                    GeometryReader { room in
                        let share = slot.unit == nil ? 0.88 : 0.72
                        let size = min(room.size.width * share / max(needed, 4 * WidgetFont.digit), room.size.height * 0.72)
                        Inline(slot: slot, size: size, small: small)
                            .frame(width: room.size.width, height: room.size.height, alignment: align.alignment)
                    }
                }
            })
        case .readings(let numbers, let columns, _):
            AnyView(Held(known(numbers).widest) { Readings(numbers: known(numbers), columns: columns, widest: $0, small: small) })
        case .equals(let numbers, let columns):
            AnyView(Held(known(numbers).widest) { equals(known(numbers), columns, $0) })
        case .bar(let slot): AnyView(drawn(slot) { Bar(slot: $0) })
        case .tower(let slot, _): AnyView(drawn(slot) { Tower(slot: $0) })
        case .gauge(let slot, _): AnyView(drawn(slot) { Gauge(slot: $0, isSmall: size == .small, small: small) })
        case .control(let slot, _): 
            // What was asked of one path, or seen of it, says nothing about another.
            AnyView(drawn(slot) { Control(slot: $0, size: size).id([$0.path, $0.source]) })
        case .portion(let slot, let of, let label, let align):
            AnyView(Portion(slot: slot.flatMap { drawing.slots[$0] }, whole: of.flatMap { drawing.slots[$0] }, label: label, small: small)
                // A little of the tile's edge on both sides, so that "124 of 200 L" fits in one column.
                .padding(.horizontal, align == .center ? -3 : 0)
                .frame(maxWidth: .infinity, alignment: align.alignment))
        }
    }

    private func each(_ parts: [WidgetPart]) -> some View {
        ForEach(Array(parts.enumerated()), id: \.offset) { _, part in
            view(part).layoutValue(key: Shares.Grow.self, value: part.grow).layoutValue(key: Shares.Extra.self, value: 8 * CGFloat(part.gaps))
        }
    }

    @ViewBuilder private func drawn(_ slot: String, @ViewBuilder _ content: (WidgetSlot) -> some View) -> some View {
        // Another value, or the same one in another unit, is sized afresh.
        if let slot = drawing.slots[slot] { content(slot).id("\(slot.path) \(slot.unit ?? "")") }
    }

    private func known(_ numbers: [WidgetPart.Number]) -> [Known] {
        numbers.compactMap { number in drawing.slots[number.slot].map { Known(slot: $0, align: number.align, label: number.label) } }
    }

    private func equals(_ readings: [Known], _ columns: Int, _ widest: Double) -> some View {
        Cells(columns: columns, gap: .init(width: 16, height: 8)) {
            ForEach(Array(readings.enumerated()), id: \.offset) { _, reading in
                let note = [reading.label, reading.slot.unit].compactMap(\.self).joined(separator: " ")
                Stacked(slot: reading.slot, note: note, widest: widest, small: small)
            }
        }
    }
}

private struct Known {
    let slot: WidgetSlot
    let align: WidgetPart.Align
    let label: String?
}

private extension [Known] {
    /// The room of the longest, so that all come out one size. Usual ones are sized alike, so a digit more changes nothing.
    var widest: Double { Swift.max(WidgetFont.width("-88.8"), map(\.slot.room).max() ?? 0) }
}

private extension WidgetSlot {
    /// How wide its number gets, as a share of its size.
    var room: Double { WidgetFont.width(widest) + (number.isSided ? WidgetFont.chevrons : 0) }
}

private extension WidgetPart.Align {
    var alignment: Alignment { self == .start ? .leading : self == .end ? .trailing : .center }
    var horizontal: HorizontalAlignment { self == .start ? .leading : self == .end ? .trailing : .center }
}

/// The room to size a number for: its own, or that of a longer one it was within the last half minute. A number that hovers
/// where it gains a digit then stays one size.
private struct Held<Content: View>: View {
    private struct Hold: Equatable {
        let isShorter: Bool
        let room: Double
    }

    let room: Double
    let content: (Double) -> Content
    @State private var held = 0.0
    /// The longest it was since the hold began, which is held in its turn.
    @State private var longest = 0.0

    init(_ room: Double, @ViewBuilder content: @escaping (Double) -> Content) {
        self.room = room
        self.content = content
    }

    var body: some View {
        content(max(room, held))
            .onChange(of: room, initial: true) {
                held = max(held, room)
                longest = max(longest, room)
            }
            .task(id: Hold(isShorter: room < held, room: held)) {
                guard room < held else { return }
                longest = room
                do { try await Task.sleep(for: .seconds(30)) } catch { return }
                held = longest
            }
    }
}

/// Equal cells in rows. Each fills its cell.
private struct Cells: Layout {
    let columns: Int
    let gap: CGSize
    /// How much wider each column is than its equal part, for the word in it.
    var extra: [CGFloat] = []

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize { proposal.replacingUnspecifiedDimensions() }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let rows = (subviews.count + columns - 1) / columns
        let taken = extra.reduce(0, +) + gap.width * CGFloat(columns - 1)
        let width = (bounds.width - taken) / CGFloat(columns)
        let height = (bounds.height - gap.height * CGFloat(rows - 1)) / CGFloat(max(rows, 1))
        for (index, view) in subviews.enumerated() {
            let column = index % columns
            let before = extra.prefix(column).reduce(0, +)
            view.place(
                at: .init(
                    x: bounds.minX + before + CGFloat(column) * (width + gap.width),
                    y: bounds.minY + CGFloat(index / columns) * (height + gap.height)),
                proposal: .init(width: width + (extra.indices.contains(column) ? extra[column] : 0), height: height))
        }
    }
}

/// A number in the widgets' typeface, with the chevron of the side it is on.
private struct Figure: View {
    let slot: WidgetSlot
    let size: CGFloat

    var body: some View {
        HStack(spacing: 0) {
            chevron(.port)
            Text(verbatim: slot.number.text).font(.custom(WidgetFont.semibold, fixedSize: size)).monospacedDigit().kerning(-0.025 * size)
                .lineLimit(1).fixedSize()
            chevron(.starboard)
        }
        .foregroundStyle(slot.level.map { AnyShapeStyle(.zone($0)) } ?? AnyShapeStyle(.primary))
    }

    /// Both sides keep their room, so the number stays put when it changes sides.
    @ViewBuilder private func chevron(_ side: Side) -> some View {
        if slot.number.isSided {
            Image(systemName: side == .port ? "chevron.left" : "chevron.right").font(.system(size: size * 0.5, weight: .bold))
                .frame(width: size * WidgetFont.chevrons / 2).opacity(slot.number.side == side ? 1 : 0)
        }
    }
}

private struct Small: View {
    let text: String
    let size: CGFloat
    var level: UrgentLevel?

    var body: some View {
        Text(verbatim: text).font(.custom(WidgetFont.medium, fixedSize: size)).monospacedDigit().lineLimit(1)
            .foregroundStyle(level.map { AnyShapeStyle(.zone($0)) } ?? AnyShapeStyle(.secondary))
    }
}

/// A number with its unit after it.
private struct Inline: View {
    let slot: WidgetSlot
    let size: CGFloat
    let small: CGFloat

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 4) {
            Figure(slot: slot, size: size)
            if let unit = slot.unit { Small(text: unit, size: small).fixedSize() }
        }
    }
}

/// A number with its unit under it, as large as fits its box.
private struct Stacked: View {
    let slot: WidgetSlot
    let note: String
    var noteLevel: UrgentLevel?
    /// The room of the longest beside it, for numbers of one size.
    var widest: Double?
    let small: CGFloat

    var body: some View {
        if let widest { drawn(widest) } else { Held(slot.room, content: drawn) }
    }

    private func drawn(_ needed: Double) -> some View {
        GeometryReader { room in
            let size = min(room.size.width / max(needed, 4 * WidgetFont.digit), room.size.height * 0.64)
            VStack(spacing: room.size.height * 0.05) {
                Figure(slot: slot, size: size).frame(height: size)
                // Kept even when empty, so the number sits at the same height in every tile.
                Small(text: note, size: small, level: noteLevel).frame(height: small * 4 / 3)
            }
            .frame(width: room.size.width, height: room.size.height)
        }
    }
}

/// Several values that matter alike, each with its word when it has one, in numbers of one size.
private struct Readings: View {
    let numbers: [Known]
    let columns: Int
    let widest: Double
    let small: CGFloat

    /// About how wide a word or a unit is, with the gap beside it.
    private func width(_ text: String, gap: CGFloat) -> CGFloat { text.isEmpty ? 0 : CGFloat(text.count) * WidgetFont.digit * small + gap }

    var body: some View {
        GeometryReader { room in
            let words = (0..<columns).map { column in
                stride(from: column, to: numbers.count, by: columns).map { width(numbers[$0].label ?? "", gap: 8) }.max() ?? 0
            }
            let unit = numbers.map { width($0.slot.unit ?? "", gap: 4) }.max() ?? 0
            let taken = words.reduce(0, +) + 20 * CGFloat(columns - 1)
            // With too little room for a word beside a number that can be read, the word goes under it.
            let isUnder = words.contains { $0 > 0 } && room.size.width < taken + CGFloat(columns) * (unit + small * 14 / 12 * widest)
            Cells(
                columns: columns, gap: isUnder ? .init(width: 8, height: 4) : .init(width: columns > 1 ? 20 : 0, height: 8),
                extra: isUnder ? [] : words
            ) {
                ForEach(Array(numbers.enumerated()), id: \.offset) { index, number in
                    GeometryReader { cell in
                        if isUnder {
                            let size = min(cell.size.width / widest, cell.size.height - small * 14 / 12, small * 2)
                            VStack(alignment: number.align.horizontal, spacing: 0) {
                                Figure(slot: number.slot, size: size).frame(height: size)
                                Small(text: [number.label, number.slot.unit].compactMap(\.self).joined(separator: " "), size: small)
                                    .frame(height: small * 14 / 12)
                            }
                            .frame(width: cell.size.width, height: cell.size.height, alignment: number.align.alignment)
                        } else {
                            let size = min((cell.size.width - words[index % columns] - unit) / widest, cell.size.height * 0.72)
                            HStack(alignment: .firstTextBaseline, spacing: 8) {
                                if let label = number.label {
                                    Small(text: label, size: small)
                                    Spacer(minLength: 0)
                                }
                                Inline(slot: number.slot, size: size, small: small)
                            }
                            .frame(width: cell.size.width, height: cell.size.height, alignment: number.align.alignment)
                        }
                    }
                }
            }
        }
    }
}

/// The color a level is drawn in, and the track it is drawn on.
private extension WidgetSlot {
    var fill: AnyShapeStyle { level.map { AnyShapeStyle(.zone($0)) } ?? AnyShapeStyle(.tint) }
}
private let track = Color(.tertiarySystemFill)

/// A level that lies down, with where the alarm zones are under it.
private struct Bar: View {
    let slot: WidgetSlot

    var body: some View {
        if let share = slot.ends == nil ? nil : slot.share ?? 0 {
            VStack(spacing: 4) {
                Capsule().fill(track).frame(height: 12).overlay(alignment: .leading) {
                    GeometryReader { Capsule().fill(slot.fill).frame(width: $0.size.width * share) }
                }
                .clipShape(.capsule)
                if !slot.bands.isEmpty {
                    GeometryReader { room in
                        ForEach(Array(slot.bands.enumerated()), id: \.offset) { _, band in
                            Capsule().fill(.zone(band.level)).frame(width: room.size.width * (band.to - band.from))
                                .offset(x: room.size.width * band.from)
                        }
                    }
                    .frame(height: 4)
                }
            }
        }
    }
}

/// A level that stands up.
private struct Tower: View {
    let slot: WidgetSlot

    var body: some View {
        GeometryReader { room in
            if slot.ends != nil {
                Capsule().fill(track).overlay(alignment: .bottom) {
                    Capsule().fill(slot.fill).frame(height: room.size.height * (slot.share ?? 0))
                }
                .clipShape(.capsule).frame(width: room.size.width / 3).frame(maxWidth: .infinity)
            }
        }
    }
}

/// A value on a dial, with its alarm zones around it.
private struct Gauge: View {
    let slot: WidgetSlot
    let isSmall: Bool
    let small: CGFloat

    var body: some View { Held(slot.room, content: drawn) }

    private func drawn(_ needed: Double) -> some View {
        GeometryReader { room in
            let tall = slot.dial.isAngle ? 100.0 : 92
            let unit = min(room.size.width / 100, room.size.height / tall)
            let center = CGPoint(x: room.size.width / 2, y: room.size.height / 2 + (50 - tall / 2) * unit)
            let fits = min(
                room.size.width * (slot.dial.isAngle ? 0.6 : 0.46) / max(needed, 4 * WidgetFont.digit), room.size.height * (isSmall ? 0.3 : 0.26))
            // A long number in the smallest tile comes closer to the dial instead of being too small to read.
            let size = max(min(small, room.size.width / needed), min(fits, min(room.size.width, room.size.height) * 0.6 / needed))
            ZStack {
                arc(center, 40 * unit, 0, 1).stroke(track, style: .init(lineWidth: 7 * unit, lineCap: .round))
                ForEach(Array(slot.bands.enumerated()), id: \.offset) { _, band in
                    arc(center, 47 * unit, band.from, band.to).stroke(.zone(band.level), lineWidth: 2 * unit)
                }
                if let share = slot.share {
                    if slot.dial.isAngle {
                        Circle().fill(slot.fill).stroke(Color(.secondarySystemGroupedBackground), lineWidth: 2.5 * unit)
                            .frame(width: 12 * unit, height: 12 * unit).position(point(center, 40 * unit, share))
                    } else if share > 0 {
                        arc(center, 40 * unit, 0, share).stroke(slot.fill, style: .init(lineWidth: 7 * unit, lineCap: .round))
                    }
                }
                // Left out where the dial is too small for them to be read.
                if let ends = slot.ends, !slot.dial.isAngle, min(room.size.width, room.size.height) > 104 {
                    Small(text: ends.lower, size: 7 * unit).position(x: center.x - 28 * unit, y: center.y + 37.5 * unit)
                    Small(text: ends.upper, size: 7 * unit).position(x: center.x + 28 * unit, y: center.y + 37.5 * unit)
                }
                VStack(spacing: room.size.height * 0.03) {
                    Figure(slot: slot, size: size).frame(height: size)
                    if slot.unit != nil || !slot.dial.isAngle { Small(text: slot.unit ?? "", size: small).frame(height: small) }
                }
                .padding(.top, slot.dial.isAngle ? 0 : room.size.height * 0.07)
            }
            .frame(width: room.size.width, height: room.size.height)
        }
    }

    private func arc(_ center: CGPoint, _ radius: CGFloat, _ from: Double, _ to: Double) -> Path {
        Path {
            $0.addArc(
                center: center, radius: radius, startAngle: angle(from), endAngle: angle(to), clockwise: slot.dial.sweep < 0)
        }
    }

    private func angle(_ share: Double) -> Angle { .degrees(slot.dial.start + slot.dial.sweep * share - 90) }

    private func point(_ center: CGPoint, _ radius: CGFloat, _ share: Double) -> CGPoint {
        let radians = angle(share).radians
        return CGPoint(x: center.x + radius * cos(radians), y: center.y + radius * sin(radians))
    }
}

extension EnvironmentValues {
    /// What a touch on the tile around a control does, which a screen reader finds on the control.
    @Entry var openTile: @MainActor () -> Void = {}
}

/// A switch that sets a value on the boat, with the word for how it stands. A touch moves it at once, drawn fainter until the
/// boat reports what was asked for, and it goes back when the write fails or the boat never says so.
private struct Control: View {
    let slot: WidgetSlot
    let size: CellSize
    @Environment(Session.self) private var session
    @Environment(\.openTile) private var openTile
    /// What was asked for. The boat reporting it is the answer, and nothing else is.
    @State private var asked: Bool?
    @State private var ask: Task<Void, Never>?
    @State private var failure = ""
    @State private var hasFailed = false

    // What a value last was is no report of it.
    private var isWaiting: Bool { asked != nil && (slot.isStale || asked != slot.isOn) }
    private var isUsable: Bool { session.access?.canWrite == true && slot.canSwitch }

    var body: some View {
        let layout = size == .wide ? AnyLayout(HStackLayout(spacing: 8)) : AnyLayout(VStackLayout(alignment: .leading, spacing: 8))
        layout {
            Text(word).font(.custom(WidgetFont.semibold, size: wordSize, relativeTo: .body)).lineLimit(2).minimumScaleFactor(0.7)
                .opacity(isWaiting ? 0.55 : 1).accessibilityHidden(true)
            if size == .wide { Spacer(minLength: 0) }
            toggle.fixedSize().disabled(!isUsable).allowsHitTesting(!isWaiting).opacity(isWaiting ? 0.6 : isUsable ? 1 : 0.5)
                // Outside what is disabled, so one that can't be moved still has it.
                .accessibilityAction(named: "Open", openTile)
                // One that can't be moved still keeps its touches from the tile, which opens the value.
                .contentShape(.rect).onTapGesture {}
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: size == .wide ? .center : .bottomLeading)
        .onChange(of: slot) { if !isWaiting { asked = nil } }
        // Nobody is left to tell how it went.
        .onDisappear {
            ask?.cancel()
            (ask, asked) = (nil, nil)
        }
        .notice("Couldn’t change it", isPresented: $hasFailed, message: failure)
    }

    @ViewBuilder private var toggle: some View {
        if asked == nil, slot.isOn == nil {
            Button { ask(for: false) } label: {
                // Neither on nor off, which the system's switch can't show.
                Capsule().fill(track).frame(width: 63, height: 28).overlay { Capsule().fill(.white).frame(width: 38, height: 24) }
            }
            .buttonStyle(.plain).accessibilityLabel(slot.name).accessibilityValue(word)
        } else {
            Toggle(slot.name, isOn: Binding { asked ?? (slot.isOn == true) } set: { ask(for: $0) }).labelsHidden()
                // As the boat reports it, whatever was asked.
                .accessibilityValue(slot.isStale ? "Not heard lately" : slot.number.text)
        }
    }

    private var word: String { asked.map { $0 ? "On" : "Off" } ?? (slot.isStale ? "Not heard lately" : slot.number.text) }

    /// The words are longer than the one they stand in for.
    private var wordSize: CGFloat {
        let isLong = asked == nil && slot.isStale
        return size == .small ? isLong ? 14 : 18 : !isLong ? 30 : size == .wide ? 18 : 20
    }

    private func ask(for isOn: Bool) {
        guard isUsable, !isWaiting else { return }
        asked = isOn
        // One before it that is still going has been reported, and has nothing more to say.
        ask?.cancel()
        ask = Task {
            do {
                try await session.put(.bool(isOn), at: slot.path)
                // The report is on its way. Something that never reports isn't waited on for good.
                try await Task.sleep(for: .seconds(3))
            } catch {
                if !Task.isCancelled { (failure, hasFailed) = ((error as? ServerError)?.message ?? "", true) }
            }
            if !Task.isCancelled { asked = nil }
        }
    }
}

/// How much there is of a whole, as small text on one line: "124 L of 200 L", or as much of that as fits.
private struct Portion: View {
    let slot: WidgetSlot?
    let whole: WidgetSlot?
    let label: String?
    let small: CGFloat

    var body: some View {
        ViewThatFits(in: .horizontal) {
            ForEach(Array(wordings.enumerated()), id: \.offset) { _, words in
                Small(text: words, size: small, level: [slot?.level, whole?.level].compactMap(\.self).max())
            }
        }
    }

    private var wordings: [String] {
        let ofWhole = whole.map { "of \($0.said)" }
        guard let slot else { return whole.map { ["\(label ?? "") \($0.said)".trimmingCharacters(in: .whitespaces), ofWhole!] } ?? [] }
        guard let whole, let ofWhole else { return [label.map { "\($0) \(slot.said)" }, slot.said].compactMap(\.self) }
        let isWholeWorse = whole.level != nil && (slot.level.map { $0 < whole.level! } ?? true)
        let all = ["\(slot.said) \(ofWhole)", slot.unit == whole.unit ? "\(slot.number.text) \(ofWhole)" : nil, isWholeWorse ? ofWhole : slot.said]
        return [label.map { "\($0) \(all[0]!)" }].compactMap(\.self) + all.compactMap(\.self)
    }
}
