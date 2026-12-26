import SignalKCore
import SwiftUI

/// Places what is on Home in columns, in order. A later thing moves up into a gap it fits, as on the web.
struct HomeLayout: Layout {
    struct Size: LayoutValueKey { static let defaultValue = CellSize.small }

    let columns: Int
    let rowHeight: CGFloat
    let spacing: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        let bottom = zip(places(subviews), subviews).map { $0.row + $1[Size.self].rows }.max() ?? 0
        return CGSize(width: proposal.width ?? 0, height: max(0, length(bottom, rowHeight)))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let width = (bounds.width - CGFloat(columns - 1) * spacing) / CGFloat(columns)
        for (cell, view) in zip(places(subviews), subviews) {
            let size = view[Size.self]
            let place = CGPoint(
                x: bounds.minX + CGFloat(cell.column) * (width + spacing), y: bounds.minY + CGFloat(cell.row) * (rowHeight + spacing))
            view.place(at: place, proposal: .init(width: length(min(size.columns, columns), width), height: length(size.rows, rowHeight)))
        }
    }

    private func places(_ subviews: Subviews) -> [HomeGrid.Cell] { HomeGrid.places(subviews.map { $0[Size.self] }, columns: columns) }

    /// How long so many cells are, with the gaps between them.
    private func length(_ count: Int, _ cell: CGFloat) -> CGFloat { CGFloat(count) * (cell + spacing) - spacing }
}

/// The typeface of the widgets, which is narrow, so that a number is large in a small tile. It is the web's.
private enum Barlow {
    static let medium = "Barlow-Medium"
    static let semibold = "Barlow-SemiBold"
}

/// A widget on Home: its name, one number, and a mark when that number is in an alarm zone.
struct WidgetView: View {
    let reading: WidgetReading
    let size: CellSize

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .top, spacing: 4) {
                name.frame(maxWidth: .infinity, alignment: .leading)
                if let level = reading.level {
                    Image(systemName: level.systemImage).font(.caption.weight(.semibold)).foregroundStyle(.zone(level))
                }
            }
            if let note = reading.note {
                Text(note).font(.custom(Barlow.medium, size: 12, relativeTo: .caption)).foregroundStyle(.secondary)
                    .multilineTextAlignment(.center).minimumScaleFactor(0.8).frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                Figure(reading: reading)
            }
        }
        .padding(10)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        // What the boat stopped hearing no longer reads as now.
        .opacity(reading.isStale ? 0.55 : 1)
        .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 20, style: .continuous))
        .contentShape(.rect(cornerRadius: 20, style: .continuous))
        .accessibilityElement()
        .accessibilityLabel(reading.title)
        .accessibilityValue(reading.spoken)
    }

    /// The whole name where it fits on a line, and its short one where it doesn't. A tall tile has room for a second line.
    private var name: some View {
        Group {
            let short = reading.short ?? reading.title
            switch reading.called {
            case .short: Text(short).lineLimit(size.rows)
            case .full: Text(reading.title).lineLimit(2)
            case nil:
                ViewThatFits(in: .horizontal) {
                    Text(reading.title).lineLimit(1).fixedSize()
                    Text(short).lineLimit(size.rows)
                }
            }
        }
        .font(.custom(Barlow.medium, size: 13, relativeTo: .caption))
        .minimumScaleFactor(0.75)
        .foregroundStyle(.secondary)
    }
}

/// The number, as large as its tile allows, with its unit under it.
private struct Figure: View {
    let reading: WidgetReading
    /// The line under the number, which keeps its room when it is empty, so that numbers sit at one height in a row of tiles.
    @ScaledMetric(relativeTo: .caption) private var line = 16.0

    var body: some View {
        GeometryReader { room in
            let size = max(12, min(room.size.width / max(width, 4 * Self.digit), (room.size.height - line) * 0.9, 72))
            VStack(spacing: 0) {
                HStack(spacing: size * 0.04) {
                    chevron(.port, size)
                    Text(verbatim: reading.number.text).font(.custom(Barlow.semibold, fixedSize: size)).monospacedDigit().lineLimit(1)
                        .minimumScaleFactor(0.5)
                    chevron(.starboard, size)
                }
                .foregroundStyle(reading.level.map { AnyShapeStyle(.zone($0)) } ?? AnyShapeStyle(.primary))
                .frame(height: size)
                Text(verbatim: [reading.word, reading.unit].compactMap(\.self).joined(separator: " "))
                    .font(.custom(Barlow.medium, size: 13, relativeTo: .caption)).foregroundStyle(.secondary).lineLimit(1)
                    .frame(height: line)
            }
            .frame(width: room.size.width, height: room.size.height)
        }
    }

    /// Both sides keep their room, so the number stays put when it changes sides.
    @ViewBuilder private func chevron(_ side: Side, _ size: CGFloat) -> some View {
        if reading.number.isSided {
            Image(systemName: side == .port ? "chevron.left" : "chevron.right").font(.system(size: size * 0.45, weight: .bold))
                .frame(width: size * Self.chevron).opacity(reading.number.side == side ? 1 : 0)
        }
    }

    private static let digit = 0.57
    private static let chevron = 0.4

    /// How wide the number is as a share of its size. Up to four digits it is sized alike, so a speed passing 10 stays as it was.
    private var width: CGFloat {
        let widths: [Character: Double] = [".": 0.25, ",": 0.25, "-": 0.38, "%": 0.81, "°": 0.35, ":": 0.25]
        return reading.number.text.reduce(0) { $0 + (widths[$1] ?? Self.digit) } + (reading.number.isSided ? 2 * Self.chevron + 0.08 : 0)
    }
}

/// The color of a number in an alarm zone, dark enough to read on its tile. At night it looks like any other, because the
/// filter leaves only red, and the mark says it.
private nonisolated struct ZoneColor: ShapeStyle {
    let level: UrgentLevel

    func resolve(in environment: EnvironmentValues) -> Color {
        if environment.isNight { return .white }
        let palette = (environment.colorScheme == .dark ? Look.dark : .light).palette
        return Color(rgb: level < .alarm ? palette.warning : palette.destructive)
    }
}

private nonisolated extension ShapeStyle where Self == ZoneColor {
    static func zone(_ level: UrgentLevel) -> ZoneColor { ZoneColor(level: level) }
}
