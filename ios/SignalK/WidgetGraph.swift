import Charts
import SignalKCore
import SignalKServer
import SwiftUI

/// How each line is drawn, the first one first. The first is the one that matters, and the others are quiet beside it. They are solid,
/// dashed and dotted, so they are told apart without color.
private func stroke(_ index: Int) -> StrokeStyle {
    switch index {
    case 0: StrokeStyle(lineWidth: 2.75, lineCap: .round, lineJoin: .round)
    case 1: StrokeStyle(lineWidth: 1.5, lineCap: .round, lineJoin: .round, dash: [2, 4])
    default: StrokeStyle(lineWidth: 1.75, lineCap: .round, lineJoin: .round, dash: [0.1, 4])
    }
}

private extension WidgetSlot {
    var called: String { line?.short ?? name }
    /// In a chart, a secondary style is a lighter tint and not gray.
    func color(_ index: Int) -> AnyShapeStyle { index == 0 ? fill : AnyShapeStyle(Color(.secondaryLabel)) }
}

/// Lines over time on one axis, with now at the right or at the top. The first has the least and the most it went to shaded around it.
/// A small one has the lines alone, and a large one the times they run between, and the names of the lines or the ends of the axis.
struct WidgetGraph: View {
    /// The first line's slot, then the others'.
    let slots: [WidgetSlot]
    /// How far back it goes, in seconds.
    let span: Double
    /// Time runs up, and values run across.
    let isVertical: Bool
    let isLarge: Bool
    let small: CGFloat

    @Environment(Session.self) private var session
    @State private var now = Date.now

    /// How often a value that isn't changing is noted again, so a steady hour is a line and not a gap.
    private static let noteEvery = Duration.seconds(10)
    /// How far apart a line's points are drawn. Closer together, every small change is a jag.
    private static let apart = 5.0
    /// Room at the edges for half of the widest stroke, and for the dot at now.
    private static let edge = 4.0
    private static let last = Double(HistoryQuestion.points - 1)

    private var question: HistoryQuestion {
        HistoryQuestion(slots.map { GraphLine(path: $0.path, source: $0.source, isAngle: $0.line?.isAngle == true) }, span: span,
            provider: session.housekeeping.historyProvider)
    }
    private var isCurrent: Bool { session.state == .open && !session.isDataOld }
    /// What was last heard isn't a reading of now.
    private var newest: [Double?] { slots.map { isCurrent ? $0.line?.value : nil } }
    private var isAngle: Bool { slots.first?.line?.isAngle == true }
    private var isSided: Bool { slots.first?.line?.isSided == true }

    var body: some View {
        // The lines are for the eye, and what the widget says has their newest numbers.
        graph.accessibilityHidden(true)
            .onChange(of: newest, initial: true) { old, new in
                for (index, value) in new.enumerated() where value != nil && (old == new || !old.indices.contains(index) || old[index] != value) {
                    session.note(value!, of: question.lines[index])
                }
            }
            .task {
                while (try? await Task.sleep(for: Self.noteEvery)) != nil { now = .now }
            }
            // The task above keeps the values it started with.
            .onChange(of: now) { for (line, value) in zip(question.lines, newest) { if let value { session.note(value, of: line) } } }
            .task(id: Asking(question: question, isOpen: session.state == .open)) { await session.followHistory(question) }
    }

    private struct Asking: Equatable {
        let question: HistoryQuestion
        let isOpen: Bool
    }

    private var graph: some View {
        GeometryReader { room in
            let hasNames = isLarge && !isVertical && slots.count > 1
            // What is beside and under the lines.
            let side = !isLarge ? 0 : hasNames ? small * 4.8 : isVertical ? small * 4.2 : small * 3
            let line = isLarge ? small * 1.25 : 0
            let long = isVertical ? room.size.height - line : room.size.width - side
            let past = session.past(question, newest: newest, now: now)
            let per = max(1, Int((Double(HistoryQuestion.points) * Self.apart / max(1, long)).rounded()))
            let shape = GraphShape(past.lines, from: past.from, step: question.step, per: per, isAngle: isAngle, isSided: isSided)
            let (start, end) = (clock(past.from), clock(min(past.from + span * 1000, now.timeIntervalSince1970 * 1000)))
            if !isLarge {
                Lines(slots: slots, shape: shape, isVertical: isVertical)
            } else if isVertical {
                HStack(spacing: 6) {
                    VStack(spacing: 0) {
                        Ends(line: slots.first?.line, axis: shape.axis, isAcross: true, small: small).frame(height: line, alignment: .top)
                        Lines(slots: slots, shape: shape, isVertical: true)
                    }
                    VStack(alignment: .trailing) {
                        Small(text: end, size: small * 0.92)
                        Spacer(minLength: 0)
                        Small(text: start, size: small * 0.92)
                    }
                    .padding(.top, line).fixedSize(horizontal: true, vertical: false)
                }
            } else {
                VStack(alignment: .leading, spacing: 0) {
                    HStack(spacing: 4) {
                        Lines(slots: slots, shape: shape, isVertical: false)
                        if hasNames {
                            Names(slots: slots, shape: shape, height: room.size.height - line, small: small).frame(width: side)
                        } else {
                            Ends(line: slots.first?.line, axis: shape.axis, isAcross: false, small: small).fixedSize(horizontal: true, vertical: false)
                        }
                    }
                    HStack {
                        Small(text: start, size: small * 0.92)
                        Spacer(minLength: 0)
                        Small(text: end, size: small * 0.92)
                    }
                    // Under the lines, or as wide as the times need where the text is large.
                    .frame(width: max(room.size.width - (hasNames ? side + 4 : 0), small * 0.92 * WidgetFont.width(start + end) + 12), height: line, alignment: .bottom)
                }
            }
        }
    }

    private func clock(_ at: Double) -> String {
        let date = Date(timeIntervalSince1970: at / 1000)
        if span > 86_400 { return date.formatted(.dateTime.month(.abbreviated).day()) }
        // The widgets' typeface has no narrow space, which the system puts before AM.
        return date.formatted(.dateTime.hour().minute()).replacing("\u{202F}", with: " ")
    }

    /// The lines themselves.
    private struct Lines: View, Equatable {
        let slots: [WidgetSlot]
        let shape: GraphShape
        let isVertical: Bool

        var body: some View {
            let axis = shape.axis
            Chart {
                if let middle = axis.middle {
                    rule(middle).foregroundStyle(Color(.secondaryLabel).opacity(0.4)).lineStyle(.init(lineWidth: 1))
                }
                if let slot = slots.first, let first = shape.lines.first {
                    ForEach(Array(first.enumerated()), id: \.offset) { part in
                        if part.element.count > 1 { range(drawn(part.element, "range \(part.offset)")).foregroundStyle(slot.color(0)).opacity(0.16) }
                    }
                }
                // The first one last, so it is over the others.
                ForEach(Array(zip(slots, shape.lines).enumerated()).reversed(), id: \.offset) { index, each in
                    ForEach(Array(each.1.enumerated()), id: \.offset) { part in
                        if part.element.count > 1 {
                            line(drawn(part.element, "\(index) \(part.offset)")).foregroundStyle(each.0.color(index)).lineStyle(stroke(index))
                        } else {
                            // A point alone between two gaps is a dot.
                            dot(part.element[0]).symbolSize(area(stroke(index).lineWidth)).foregroundStyle(each.0.color(index))
                        }
                    }
                    if let newest = each.1.last?.last, newest.at == WidgetGraph.last {
                        dot(newest).symbolSize(area(index == 0 ? 7.5 : 6)).foregroundStyle(each.0.color(index))
                    }
                }
            }
            .chartXAxis(.hidden).chartYAxis(.hidden).chartLegend(.hidden)
            .chartXScale(domain: isVertical ? (axis.isTurned ? [axis.upper, axis.lower] : [axis.lower, axis.upper]) : [0, WidgetGraph.last], range: .plotDimension(padding: WidgetGraph.edge))
            .chartYScale(domain: isVertical ? [0, WidgetGraph.last] : [axis.lower, axis.upper], range: .plotDimension(padding: WidgetGraph.edge))
        }

        /// A point of one part of one line. Charts joins whatever has no name of its own to tell it apart.
        private struct Drawn {
            let point: GraphShape.Point
            let part: String
        }

        private func drawn(_ points: [GraphShape.Point], _ part: String) -> [Drawn] { points.smooth().map { Drawn(point: $0, part: part) } }

        /// How much room a dot this wide takes, which is how Charts sizes them.
        private func area(_ width: CGFloat) -> CGFloat { .pi * width * width / 4 }

        private func rule(_ value: Double) -> RuleMark {
            isVertical ? RuleMark(x: .value("Value", value)) : RuleMark(y: .value("Value", value))
        }

        private func dot(_ point: GraphShape.Point) -> PointMark {
            isVertical
                ? PointMark(x: .value("Value", point.value), y: .value("Time", point.at))
                : PointMark(x: .value("Time", point.at), y: .value("Value", point.value))
        }

        @ChartContentBuilder private func line(_ points: [Drawn]) -> some ChartContent {
            if isVertical {
                LinePlot(points, x: .value("Value", \.point.value), y: .value("Time", \.point.at), series: .value("Part", \.part))
            } else {
                LinePlot(points, x: .value("Time", \.point.at), y: .value("Value", \.point.value), series: .value("Part", \.part))
            }
        }

        @ChartContentBuilder private func range(_ points: [Drawn]) -> some ChartContent {
            if isVertical {
                AreaPlot(points, xStart: .value("Least", \.point.low), xEnd: .value("Most", \.point.high), y: .value("Time", \.point.at), series: .value("Part", \.part))
            } else {
                AreaPlot(points, x: .value("Time", \.point.at), yStart: .value("Least", \.point.low), yEnd: .value("Most", \.point.high), series: .value("Part", \.part))
            }
        }
    }

    /// The numbers at the ends of the axis, and at its middle when that is dead ahead or astern.
    private struct Ends: View {
        let line: WidgetSlot.Line?
        let axis: GraphShape.Axis
        let isAcross: Bool
        let small: CGFloat

        var body: some View {
            if let line, axis.middle != nil || line.text(axis.least) != line.text(axis.most) {
                let values = [axis.least, axis.middle, axis.most].compactMap(\.self)
                let layout = isAcross ? AnyLayout(HStackLayout(spacing: 0)) : AnyLayout(VStackLayout(alignment: .trailing, spacing: 0))
                layout {
                    // Across it starts at the left, and up it starts at the bottom.
                    ForEach(Array((isAcross && !axis.isTurned ? values : values.reversed()).enumerated()), id: \.offset) { index, value in
                        if index > 0 { Spacer(minLength: 0) }
                        said(value, line)
                    }
                }
            }
        }

        private func said(_ value: Double, _ line: WidgetSlot.Line) -> some View {
            // An angle that has gone on past a full turn reads as what it is.
            let turn = 2 * Double.pi
            let part = line.text(line.isAngle && !line.isSided ? value - turn * (value / turn).rounded(.down) : value)
            return HStack(spacing: 1) {
                if part.side == .port { Image(systemName: "chevron.left") }
                Small(text: part.text, size: small * 0.92)
                if part.side == .starboard { Image(systemName: "chevron.right") }
            }
            .font(.system(size: small * 0.6, weight: .bold)).foregroundStyle(.secondary)
        }
    }

    /// Each line's name and number beside where it ends, moved apart where two lines end together.
    private struct Names: View {
        let slots: [WidgetSlot]
        let shape: GraphShape
        let height: CGFloat
        let small: CGFloat

        var body: some View {
            ZStack(alignment: .topLeading) {
                Color.clear
                ForEach(Array(zip(slots, tops).enumerated()), id: \.offset) { _, each in
                    VStack(alignment: .leading, spacing: 1) {
                        Small(text: each.0.called, size: small * 0.92)
                        Newest(slot: each.0, small: small)
                    }
                    .offset(y: each.1)
                }
            }
            .frame(height: height)
        }

        private var tops: [CGFloat] {
            let whole = small * 2.25
            let tall = min(whole, height / CGFloat(max(1, slots.count)))
            let axis = shape.axis
            var tops = slots.indices.map { index -> CGFloat in
                guard shape.lines.indices.contains(index), let newest = shape.lines[index].last?.last else { return (height - whole) / 2 }
                let share = (newest.value - axis.lower) / (axis.upper - axis.lower)
                return height - WidgetGraph.edge - share * (height - 2 * WidgetGraph.edge) - whole / 2
            }
            let order = tops.indices.sorted { tops[$0] < tops[$1] }
            var free: CGFloat = 0
            for index in order {
                tops[index] = max(free, tops[index])
                free = tops[index] + tall
            }
            // What was moved past the bottom moves back up, and so does what it then touches.
            var floor = height
            for index in order.reversed() {
                tops[index] = min(tops[index], floor - tall)
                floor = tops[index]
            }
            return tops
        }
    }
}

/// A line's newest number, in the color of an alarm zone it is in.
private struct Newest: View {
    let slot: WidgetSlot
    let small: CGFloat

    var body: some View {
        HStack(spacing: 1) {
            if slot.number.side == .port { Image(systemName: "chevron.left") }
            Text(verbatim: slot.number.text).font(.custom(WidgetFont.semibold, fixedSize: small)).monospacedDigit().lineLimit(1)
            if slot.number.side == .starboard { Image(systemName: "chevron.right") }
        }
        .font(.system(size: small * 0.6, weight: .bold))
        .foregroundStyle(slot.level.map { AnyShapeStyle(.zone($0)) } ?? AnyShapeStyle(.primary))
    }
}

/// The lines of a graph besides its first, each as a piece of the line as it is drawn, its name and its newest number.
struct GraphKeys: View {
    let slots: [WidgetSlot]
    /// A narrow tile has room for the line and its number.
    let hasNames: Bool
    let small: CGFloat

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            ForEach(Array(slots.enumerated()), id: \.offset) { index, slot in
                // A narrow tile has room for the line and its number, and so does a wide one whose name is long.
                ViewThatFits(in: .horizontal) {
                    if hasNames { key(index, slot, isNamed: true) }
                    key(index, slot, isNamed: false)
                }
            }
        }
        .accessibilityHidden(true)
    }

    private func key(_ index: Int, _ slot: WidgetSlot, isNamed: Bool) -> some View {
        HStack(spacing: 4) {
            Path {
                $0.move(to: .init(x: 1, y: 4))
                $0.addLine(to: .init(x: 13, y: 4))
            }
            .stroke(.secondary, style: stroke(index + 1)).frame(width: 14, height: 8)
            if isNamed { Small(text: slot.called, size: small) }
            Newest(slot: slot, small: small)
        }
    }
}
