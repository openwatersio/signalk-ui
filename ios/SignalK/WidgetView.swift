import SignalKCore
import SwiftUI

/// Draws each thing on a dashboard where it is on the grid.
struct Board: Layout {
    struct Place: LayoutValueKey { static let defaultValue: DashboardPlace? = nil }

    let columns: Int
    let rows: Int
    let rowHeight: CGFloat
    /// The space between two things. Around the board there is half of it.
    let spacing: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        CGSize(width: proposal.width ?? 0, height: CGFloat(rows) * rowHeight)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let width = bounds.width / CGFloat(columns)
        for view in subviews {
            guard let place = view[Place.self] else {
                view.place(at: bounds.origin, proposal: .init(bounds.size))
                continue
            }
            let room = place.rect(width, rowHeight).offsetBy(dx: bounds.minX, dy: bounds.minY).insetBy(dx: spacing / 2, dy: spacing / 2)
            view.place(at: room.origin, proposal: .init(room.size))
        }
    }
}

nonisolated private extension DashboardPlace {
    func rect(_ cellWidth: CGFloat, _ cellHeight: CGFloat) -> CGRect {
        CGRect(x: CGFloat(column) * cellWidth, y: CGFloat(row) * cellHeight, width: CGFloat(width) * cellWidth, height: CGFloat(height) * cellHeight)
    }
}

/// What is behind things that touch: one sheet, cut to where they are.
struct Together: InsettableShape {
    let places: [DashboardPlace]
    let columns: Int
    let rows: Int

    nonisolated func inset(by amount: CGFloat) -> Together { self }

    nonisolated func path(in rect: CGRect) -> Path {
        let (width, height) = (rect.width / CGFloat(columns), rect.height / CGFloat(rows))
        return Path { path in
            for place in places {
                path.addRect(place.rect(width, height).offsetBy(dx: rect.minX, dy: rect.minY))
            }
        }
    }
}

/// The lines around things that touch, one between two. At the sides the screen ends them.
struct Between: Shape {
    let places: [DashboardPlace]
    let columns: Int
    let rows: Int

    nonisolated private struct Edge: Hashable {
        let column: Int
        let row: Int
        let isUpright: Bool
    }

    nonisolated func path(in rect: CGRect) -> Path {
        let (width, height) = (rect.width / CGFloat(columns), rect.height / CGFloat(rows))
        var edges: Set<Edge> = []
        for place in places {
            for row in place.row..<place.row + place.height {
                for column in [place.column, place.column + place.width] where column > 0 && column < columns {
                    edges.insert(Edge(column: column, row: row, isUpright: true))
                }
            }
            for column in place.column..<place.column + place.width {
                for row in [place.row, place.row + place.height] { edges.insert(Edge(column: column, row: row, isUpright: false)) }
            }
        }
        return Path { path in
            for edge in edges {
                let from = CGPoint(x: rect.minX + CGFloat(edge.column) * width, y: rect.minY + CGFloat(edge.row) * height)
                path.move(to: from)
                path.addLine(to: edge.isUpright ? CGPoint(x: from.x, y: from.y + height) : CGPoint(x: from.x + width, y: from.y))
            }
        }
    }
}

extension EnvironmentValues {
    /// Whether what is on a dashboard touches, so nothing has a surface or corners of its own.
    @Entry var isTouching = false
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
                Text(note).font(WidgetFont.words).foregroundStyle(.quiet).multilineTextAlignment(.center).minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                WidgetBody(drawing: drawing, size: size).frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .padding(10)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        // What the boat stopped hearing no longer reads as now.
        .opacity(drawing.isStale ? 0.55 : 1)
        .modifier(Tile())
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
        .foregroundStyle(.quiet)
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
