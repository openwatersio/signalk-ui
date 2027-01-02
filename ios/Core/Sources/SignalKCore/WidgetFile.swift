import Foundation

/// A kind of widget, as its file in contract/widgets has it: what it shows, most important first, and the sizes it comes in.
struct WidgetFile: Sendable {
    /// One thing a widget shows.
    struct Field: Sendable, Equatable {
        enum Show: String, Sendable { case number, level, gauge, `switch`, graph }

        /// What the choice for it is saved under.
        var id: String
        var show: Show
        /// Where its value is, below the widget's device.
        var path: String?
        /// For a number that is part of something, where the whole is: a tank's capacity.
        var of: String?
        /// Which value it is, where the unit doesn't say.
        var label: String?
        var isMain = false
        var isRequired = false
        /// For a graph, how far back it goes, in seconds.
        var span: Double?
        /// For a graph, the lines it draws besides its own, on the same axis.
        var lines: [Line] = []
    }

    /// One more line on a graph.
    struct Line: Sendable, Equatable {
        let id: String
        let path: String?
    }

    /// Where devices of a kind are, with `*` for each part of the path that tells one from another, and what one is.
    struct Device: Sendable {
        let title: String
        let each: String
        let noun: String
    }

    /// Something the fields need from the boat. The main one is first, since a touch opens the first the boat reports.
    struct Slot: Sendable {
        let id: String
        let under: String?
        var isDial = false
        var isFlag = false
        var isRequired = false
        var isLine = false
        /// For a further line of a graph, the slot of its first line, whose axis and unit it shares.
        var with: String?
    }

    /// The built-in ones, by ID.
    static let all: [String: WidgetFile] = Dictionary(
        uniqueKeysWithValues: builtInWidgets.compactMap { (try? JSON.parse(Data($0.utf8))).flatMap(WidgetFile.init) }.map { ($0.id, $0) })

    let id: String
    let name: String
    let sizes: [CellSize]
    let defaultSize: CellSize
    let device: Device?
    let fields: [Field]
    let slots: [Slot]

    /// Nothing comes back for a file this version can't draw all of.
    init?(_ json: JSON) {
        guard json["widgets"]?.number == 1, let id = json["id"]?.string, let name = json["name"]?.string,
            let size = json["defaultSize"]?.string.flatMap(CellSize.init), let all = json["fields"]?.array
        else { return nil }
        let fields = all.compactMap { field -> Field? in
            guard let id = field["id"]?.string, let show = field["show"]?.string.flatMap(Field.Show.init) else { return nil }
            return Field(
                id: id, show: show, path: field["path"]?.string, of: field["of"]?.string, label: field["label"]?.string,
                isMain: field["main"]?.bool == true, isRequired: field["required"]?.bool == true,
                span: field["span"]?.number.flatMap { $0 > 0 ? $0 : nil },
                lines: field["lines"]?.array?.compactMap { line in line["id"]?.string.map { Line(id: $0, path: line["path"]?.string) } } ?? [])
        }
        guard fields.count == all.count else { return nil }
        self.id = id
        self.name = name
        self.fields = fields
        sizes = json["sizes"]?.array?.compactMap { $0.string.flatMap(CellSize.init) } ?? []
        defaultSize = size
        device = json["device"].flatMap { device in
            guard let title = device["title"]?.string, let each = device["each"]?.string, let noun = device["noun"]?.string else { return nil }
            return Device(title: title, each: each, noun: noun)
        }
        slots = (fields.filter(\.isMain) + fields.filter { !$0.isMain }).flatMap { field in
            [Slot(
                id: field.id, under: field.path, isDial: field.show == .gauge, isFlag: field.show == .switch, isRequired: field.isRequired,
                isLine: field.show == .graph)]
                + (field.of.map { [Slot(id: $0, under: $0)] } ?? [])
                + field.lines.map { Slot(id: $0.id, under: $0.path, isLine: true, with: field.id) }
        }
    }
}

/// A part of a widget as it is drawn: a value in one of the ways there are, or others side by side or under each other.
public indirect enum WidgetPart: Sendable, Equatable {
    public enum Align: Sendable { case start, center, end }

    /// One of several values that matter alike, in numbers of one size.
    public struct Number: Sendable, Equatable {
        public let slot: String
        public let align: Align
        public let label: String?
    }

    case row([WidgetPart], grow: Double)
    case column([WidgetPart], grow: Double)
    /// A number with its word and unit under it, and the whole it is part of.
    case value(String, label: String?, of: String?, grow: Double)
    /// A number with its unit after it.
    case inline(String, align: Align, grow: Double)
    /// Each beside its word, or over it.
    case readings([Number], columns: Int, grow: Double)
    /// Each over its word and unit.
    case equals([Number], columns: Int)
    case bar(String)
    /// A level that stands up.
    case tower(String, grow: Double)
    case gauge(String, grow: Double)
    case control(String, grow: Double)
    /// Lines over time. Time runs to the right, or up with now at the top.
    case graph([String], span: Double, isVertical: Bool, grow: Double)
    /// What each of a graph's further lines is, with its newest number.
    case keys([String])
    /// How much there is of a whole, on one line.
    case portion(String?, of: String?, label: String?, align: Align)

    /// Its share of the room beside its siblings. Without one it takes what it needs.
    public var grow: Double {
        switch self {
        case .row(_, let grow), .column(_, let grow), .value(_, _, _, let grow), .inline(_, _, let grow), .readings(_, _, let grow),
            .tower(_, let grow), .gauge(_, let grow), .control(_, let grow), .graph(_, _, _, let grow):
            grow
        case .equals: 1
        case .bar, .keys, .portion: 0
        }
    }

    /// How many gaps there are between the rows of a list of readings.
    public var gaps: Int { if case .readings(let numbers, let columns, _) = self { (numbers.count - 1) / columns } else { 0 } }

    var hasControl: Bool {
        switch self {
        case .row(let parts, _), .column(let parts, _): parts.contains(where: \.hasControl)
        case .control: true
        default: false
        }
    }

    /// The values it draws, in their order, each once.
    var slots: [String] {
        let all: [String] =
            switch self {
            case .row(let parts, _), .column(let parts, _): parts.flatMap(\.slots)
            case .value(let slot, _, let of, _): [slot, of].compactMap(\.self)
            case .inline(let slot, _, _), .bar(let slot), .tower(let slot, _), .gauge(let slot, _), .control(let slot, _): [slot]
            case .readings(let numbers, _, _), .equals(let numbers, _): numbers.map(\.slot)
            case .graph(let slots, _, _, _), .keys(let slots): slots
            case .portion(let slot, let of, _, _): [slot, of].compactMap(\.self)
            }
        return all.reduce(into: []) { if !$0.contains($1) { $0.append($1) } }
    }
}

extension WidgetFile {
    /// Lays the fields out for a size: the main one with at least as much room as any other, then as many of the rest as stay
    /// readable. What the boat doesn't report leaves no gap, and where they don't all fit the most serious are kept.
    ///
    /// - Parameters:
    ///   - span: How far back someone wants a graph to go, in seconds.
    ///   - isVertical: Whether a graph's time runs up.
    ///   - severity: How serious the zone is that a value is in, and 0 when nothing is wrong.
    func layOut(
        _ size: CellSize, absent: Set<String>, span: Double? = nil, isVertical: Bool = false, severity: (String) -> Int = { _ in 0 }
    ) -> WidgetPart? {
        let reported = fields.compactMap { field -> Field? in
            guard let of = field.of, !absent.contains(of) else {
                var field = field
                field.of = nil
                return absent.contains(field.id) ? nil : field
            }
            guard absent.contains(field.id) else { return field }
            // A whole on its own says what it is.
            return Field(id: of, show: field.show, path: field.path, label: pathName(of), isMain: field.isMain)
        }
        guard let main = reported.first(where: \.isMain) ?? reported.first else { return nil }
        if main.show == .graph { return Self.graphed(main, size, absent, span, isVertical) }
        let wholes = Set(fields.compactMap(\.of))
        let portions = wholes.union(fields.filter { $0.of != nil }.map(\.id))
        func seriousness(_ field: Field) -> Int { max(severity(field.id), field.of.map(severity) ?? 0) }
        func mostSerious(_ from: [Field], _ count: Int) -> [Field] {
            let kept = from.enumerated().sorted { (-seriousness($0.element), $0.offset) < (-seriousness($1.element), $1.offset) }
                .prefix(count).map(\.offset)
            return from.enumerated().filter { kept.contains($0.offset) }.map(\.element)
        }

        if reported.count > 1, fields.allSatisfy({ $0.show == .number && !$0.isMain && $0.of == nil }) {
            return Self.alike(mostSerious(reported, [.small: 2, .tall: 3, .wide: 2, .large: 4][size] ?? 1), size)
        }
        let others = reported.filter { field in
            // One cell has no room for a line of words as well as a number and its bar, unless something is wrong.
            // A graph is drawn only where it leads.
            field != main && field.show != .graph && !(size == .small && portions.contains(field.id) && seriousness(field) == 0)
        }
        let rest = mostSerious(others, [.small: 1, .tall: 2, .wide: 2, .large: 4][size] ?? 1)
        let body = Self.arrange(main, rest.filter { !portions.contains($0.id) }, size)
        let lines = rest.filter { portions.contains($0.id) }
        guard !lines.isEmpty else { return body }
        return .column(
            [body]
                + lines.map { field in
                    let align: WidgetPart.Align = size == .wide ? .start : .center
                    return wholes.contains(field.id)
                        ? .portion(nil, of: field.id, label: field.label, align: align)
                        : .portion(field.id, of: field.of, label: field.label, align: align)
                }, grow: 1)
    }

    /// How far back a graph goes when neither it nor anyone says, in seconds.
    private static let usualSpan = 3600.0

    /// A graph: its newest value as a number, a key to the other lines the boat reports, and the lines. One cell has no room for the
    /// key, and the largest size has the lines' names where they end instead, unless they run up and would end side by side.
    private static func graphed(_ field: Field, _ size: CellSize, _ absent: Set<String>, _ span: Double?, _ isVertical: Bool) -> WidgetPart {
        let others = field.lines.map(\.id).filter { !absent.contains($0) }
        let hasKeys = !others.isEmpty && size != .small && (size != .large || isVertical)
        let number = [WidgetPart.inline(field.id, align: size == .wide ? .start : .center, grow: 2)] + (hasKeys ? [.keys(others)] : [])
        let graph = WidgetPart.graph([field.id] + others, span: span ?? field.span ?? usualSpan, isVertical: isVertical, grow: 3)
        return size == .wide ? .row([.column(number, grow: 2), graph], grow: 1) : .column(number + [graph], grow: 1)
    }

    /// Fields that matter alike: side by side where the tile is wide, and under each other where it isn't.
    private static func alike(_ fields: [Field], _ size: CellSize) -> WidgetPart {
        if size.columns == 1 { return .column([readings(fields, .center)], grow: 1) }
        let columns = size == .wide ? fields.count : fields.count > 2 ? 2 : 1
        return .column([.equals(fields.map { .init(slot: $0.id, align: .center, label: $0.label) }, columns: columns)], grow: 1)
    }

    private static func readings(_ fields: [Field], _ align: WidgetPart.Align, grow: Double = 1, columns: Int = 1) -> WidgetPart {
        let numbers = fields.enumerated().map { index, field in
            // A second column ends at the tile's edge.
            WidgetPart.Number(slot: field.id, align: columns > 1 ? (index % columns == 0 ? .start : .end) : align, label: field.label)
        }
        return .readings(numbers, columns: columns, grow: grow)
    }

    /// The main field: a dial, a switch, a number over its bar, or a number over its word and unit.
    private static func lead(_ field: Field, _ align: WidgetPart.Align, grow: Double = 1) -> [WidgetPart] {
        switch field.show {
        case .gauge: [.gauge(field.id, grow: grow)]
        case .switch: [.control(field.id, grow: grow)]
        case .number: [.value(field.id, label: field.label, of: field.of, grow: grow)]
        case .level: [.inline(field.id, align: align, grow: grow), .bar(field.id)]
        // It is laid out by itself.
        case .graph: []
        }
    }

    /// The main field in a tall tile, where a level stands up with its number under it.
    private static func leadTall(_ field: Field, grow: Double = 1) -> [WidgetPart] {
        field.show == .level
            ? [.tower(field.id, grow: 4), .inline(field.id, align: .center, grow: grow)] : lead(field, .center, grow: grow)
    }

    /// The main field, and the numbers beside it or under it.
    private static func arrange(_ main: Field, _ rest: [Field], _ size: CellSize) -> WidgetPart {
        if rest.isEmpty { return .column(size == .tall ? leadTall(main) : lead(main, size == .wide ? .start : .center), grow: 1) }
        let hasWords = rest.contains { $0.label != nil }
        // One cell holds two numbers, or one number and its bar or dial. The second number says more.
        if size == .small {
            let first =
                main.show == .number && (main.label != nil || main.of != nil)
                ? lead(main, .center, grow: 3) : [.inline(main.id, align: .center, grow: 3)]
            // A word can go under its number, which then needs as much height as the main one.
            return .column(first + [readings(rest, .center, grow: hasWords ? 3 : 2)], grow: 1)
        }
        if size == .wide {
            // A dial is as wide as it is tall, so more of the width goes to words.
            let (first, second): (Double, Double) = main.show == .gauge ? (2, 3) : hasWords ? (1, 1) : (3, 2)
            return .row([.column(lead(main, .start), grow: first), .column([readings(rest, .end)], grow: second)], grow: 1)
        }
        // One cell is too narrow for two numbers side by side.
        if size == .tall { return .column(leadTall(main, grow: 2) + [readings(rest, .center, grow: Double(rest.count))], grow: 1) }
        // A word and a number need the width, so up to three have a line each. One on its own sits under the main field.
        let columns = rest.count == 1 || (hasWords && rest.count < 4) ? 1 : 2
        return .column(
            lead(main, .center, grow: main.show == .gauge ? 5 : 3)
                + [readings(rest, hasWords ? .end : .center, grow: Double((rest.count + columns - 1) / columns), columns: columns)], grow: 1)
    }
}
