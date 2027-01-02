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

/// A widget on Home: its name with a mark when something in it is in an alarm zone, and its values.
struct WidgetView: View {
    let drawing: WidgetDrawing
    let size: CellSize

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .top, spacing: 4) {
                name.frame(maxWidth: .infinity, alignment: .leading)
                if let level = drawing.level {
                    // No taller than the name, so the values stay where they are when it comes and goes.
                    Image(systemName: level.systemImage).font(.caption.weight(.semibold)).foregroundStyle(.zone(level)).frame(height: 1, alignment: .top)
                }
            }
            if let note = drawing.note {
                Text(note).font(WidgetFont.words).foregroundStyle(.secondary).multilineTextAlignment(.center).minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                WidgetBody(drawing: drawing, size: size).frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .padding(10)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        // What the boat stopped hearing no longer reads as now.
        .opacity(drawing.isStale ? 0.55 : 1)
        .background(Color(.secondarySystemGroupedBackground), in: .rect(cornerRadius: 20, style: .continuous))
        .contentShape(.rect(cornerRadius: 20, style: .continuous))
    }

    /// The whole name where it fits on a line, and its short one where it doesn't.
    private var name: some View {
        Group {
            let short = drawing.short ?? drawing.title
            switch drawing.called {
            case .short: Text(short).lineLimit(1)
            case .full: Text(drawing.title).lineLimit(2)
            case nil:
                ViewThatFits(in: .horizontal) {
                    Text(drawing.title).lineLimit(1).fixedSize()
                    Text(short).lineLimit(1)
                }
            }
        }
        .font(WidgetFont.words)
        .foregroundStyle(.secondary)
    }
}

/// The color of something in an alarm zone, dark enough to read on its tile.
nonisolated struct ZoneColor: ShapeStyle {
    let level: UrgentLevel

    func resolve(in environment: EnvironmentValues) -> Color {
        let palette = (environment.isNight ? Look.night : environment.colorScheme == .dark ? .dark : .light).palette
        return Color(rgb: level < .alarm ? palette.warning : palette.destructive, through: environment.isNight ? palette.foreground : 0xFFFFFF)
    }
}

nonisolated extension ShapeStyle where Self == ZoneColor {
    static func zone(_ level: UrgentLevel) -> ZoneColor { ZoneColor(level: level) }
}
