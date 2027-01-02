import Foundation

/// One of a widget's values as it is drawn.
public struct WidgetSlot: Sendable, Equatable {
    /// How a dial turns, in degrees clockwise from the top. An angle can run the other way.
    public struct Dial: Sendable, Equatable {
        public let start: Double
        public let sweep: Double
        /// An angle is a direction to point in, where anything else is an amount to fill up to.
        public let isAngle: Bool
    }

    /// What a graph draws of a value.
    public struct Line: Sendable, Equatable {
        /// What it is now, when it is a number that is still heard.
        public let value: Double?
        /// What to call it where its name doesn't fit.
        public let short: String?
        public let isAngle: Bool
        public let isSided: Bool
        let units: DisplayUnits?
        let stored: String?
        let decimals: Int?

        /// Any of its values as it reads, without a unit that stands apart.
        public func text(_ value: Double) -> ValuePart {
            if isSided { return Angles.part(value, units, decimals: decimals) }
            let (text, unit) = Units.parts(value, units, units: stored, decimals: decimals)
            return ValuePart(text: unit.map(Units.isSign) == true ? Units.with(unit, text) : text)
        }
    }

    public let name: String
    /// The number, with a degree or percent sign against it. Any other unit is on its own.
    public let number: ValuePart
    public let unit: String?
    /// The longest an angle from the bow reads, so that it turns without changing size.
    public let widest: String
    /// Where the value is in its range, from 0 to 1. Without a range there is nothing to draw it against.
    public let share: Double?
    /// The ends of its range, as they read.
    public let ends: (lower: String, upper: String)?
    public let dial: Dial
    public let level: UrgentLevel?
    public let message: String?
    public let isStale: Bool
    /// For something that is on or off: which, or what it last was.
    public let isOn: Bool?
    public let path: String
    /// The one source someone chose to read it from.
    public let source: String?
    /// Whether something on the boat takes a write to it, and it is on, off or no longer heard.
    public let canSwitch: Bool
    public var line: Line?

    var hasValue: Bool { number.text != "—" }

    /// All of it in words.
    public var said: String { [BoatData.text([number]), unit].compactMap(\.self).joined(separator: " ") }

    public static func == (a: Self, b: Self) -> Bool {
        a.name == b.name && a.number == b.number && a.unit == b.unit && a.share == b.share && a.ends?.lower == b.ends?.lower
            && a.ends?.upper == b.ends?.upper && a.dial == b.dial && a.level == b.level
            && a.message == b.message && a.isStale == b.isStale && a.isOn == b.isOn && a.path == b.path && a.source == b.source && a.canSwitch == b.canSwitch
            && a.line == b.line
    }
}

/// A widget as it is drawn: its name, and what is in it at its size.
public struct WidgetDrawing: Sendable, Equatable {
    /// Which of its two names someone asked for.
    public enum Called: String, Sendable { case short, full }

    public let title: String
    /// What to call it where the title doesn't fit.
    public var short: String?
    public var called: Called?
    /// What it says in place of its values.
    public var note: String?
    public var part: WidgetPart?
    public var slots: [String: WidgetSlot] = [:]
    /// All of it in words.
    public var spoken = ""
    /// The value a touch opens: the first one drawn.
    public var opens: String?
    /// The most serious zone that a value is in, and what the zone says.
    public var level: UrgentLevel?
    public var message: String?
    /// Whether something in it takes touches of its own.
    public var hasControl: Bool { part?.hasControl == true }
    /// Nothing it shows has been heard lately.
    public var isStale: Bool { !slots.isEmpty && slots.values.allSatisfy(\.isStale) }
}

private let turn = 2 * Double.pi
/// How far back a graph can go, in seconds: an hour, six, a day and a week.
private let spans = [3600.0, 21_600, 86_400, 604_800]

extension BoatData {
    /// What a widget draws of this boat.
    ///
    /// - Parameter definitions: The server's units, for a widget that has one of its own.
    public func draw(_ widget: Widget, definitions: JSON? = nil) -> WidgetDrawing {
        let options = widget.fields["options"]
        let label = options?["label"]?.string.flatMap { $0.isEmpty ? nil : $0 }
        guard let file = WidgetFile.all[widget.kind] else {
            return WidgetDrawing(title: label ?? "Widget", note: "“\(widget.kind)” isn’t available here.")
        }
        let root = widget.fields["root"]?.string.flatMap { $0.isEmpty ? nil : $0 }
        let chosen = file.slots.compactMap { slot in
            (Choice(widget.fields["paths"]?[slot.id]) ?? root.flatMap { root in slot.under.map { Choice(path: "\(root).\($0)") } })
                .map { (slot, $0) }
        }
        guard !chosen.isEmpty, file.slots.allSatisfy({ slot in !slot.isRequired || chosen.contains { $0.0.id == slot.id } }) else {
            return WidgetDrawing(title: file.name, note: "Choose \(withArticle(file.device?.title ?? "Value"))")
        }
        let decimals = options?["decimals"]?.number.flatMap { (0...3).contains($0) ? Int(exactly: $0) : nil }
        var slots: [String: WidgetSlot] = [:]
        for (slot, choice) in chosen where slot.isRequired || items[choice.path] != nil {
            var choice = choice
            // A graph's further lines are on the first one's axis, so they are shown in its unit, with or without zones as it is.
            if let first = chosen.first(where: { $0.0.id == slot.with })?.1 {
                // A line in another unit than the axis has no place on it.
                if let one = items[first.path], (one.meta?.units ?? "") != (items[choice.path]?.meta?.units ?? "") { continue }
                (choice.unit, choice.axis, choice.ignoresZones) = (first.unit, items[first.path], first.ignoresZones)
            }
            // A graph's further lines are other values, each with its own name.
            slots[slot.id] = self.slot(slot, choice, label: file.device == nil && slot.with == nil ? label : nil, decimals: decimals, definitions)
        }
        let first = chosen.first { slots[$0.0.id] != nil }?.1.path
        let names: (name: String, short: String?) =
            if let device = file.device, let root {
                deviceNames(root, each: device.each, noun: device.noun)
            } else if let first {
                (items[first] ?? Item(path: first, value: .null)).named(shortName)
            } else { (file.name, nil) }
        let absent = Set(file.slots.map(\.id)).subtracting(slots.keys)
        let isSided = file.fields.first { $0.show == .graph }.flatMap { slots[$0.id]?.line?.isSided } == true
        // Up shows more of an angle with sides, whose port is then on the left, and a tall tile is too narrow for time to run across it.
        let isVertical = ["horizontal": false, "vertical": true][options?["direction"]?.string ?? ""] ?? (isSided || widget.size == .tall)
        let span = options?["span"]?.number.flatMap { spans.contains($0) ? $0 : nil }
        let part = file.layOut(widget.size, absent: absent, span: span, isVertical: isVertical) { slots[$0]?.level.map { UrgentLevel.allCases.firstIndex(of: $0)! + 1 } ?? 0 }
        guard let part else { return WidgetDrawing(title: label ?? names.name, note: "Not reported right now") }
        var drawing = WidgetDrawing(
            // Someone's own name for it has no shorter form.
            title: label ?? names.name, short: label == nil ? names.short : nil,
            called: options?["name"]?.string.flatMap(WidgetDrawing.Called.init), part: part, slots: slots)
        // The first of those that are as serious.
        let worst = file.slots.compactMap { slots[$0.id] }.reduce(nil as WidgetSlot?) { worst, next in
            guard let level = next.level else { return worst }
            return worst?.level.map { level > $0 } ?? true ? next : worst
        }
        drawing.level = worst?.level
        drawing.message = worst?.message
        drawing.opens = part.slots.first { slots[$0] != nil }.flatMap { slots[$0]?.path } ?? first
        let values = spoken(file, slots)
        drawing.spoken = ([values.isEmpty ? drawing.isStale ? "Not heard lately" : "No value" : values.joined(separator: ", ")]
            + [worst?.level?.name, worst?.message].compactMap(\.self)).joined(separator: ", ")
        return drawing
    }

    /// Each value it has in words. A whole is said with its part, and without one it says what it is.
    private func spoken(_ file: WidgetFile, _ slots: [String: WidgetSlot]) -> [String] {
        // What something last was isn't how it stands.
        func known(_ id: String) -> WidgetSlot? {
            slots[id].flatMap { $0.hasValue && !($0.isOn != nil && $0.isStale) ? $0 : nil }
        }
        return file.slots.compactMap { each in
            guard let slot = known(each.id) else { return nil }
            if let first = each.with {
                // A line of the graph's own value says nothing more about now, and any other is a value of its own.
                return slot.path == slots[first]?.path && slot.source == slots[first]?.source ? nil : "\(slot.name) \(slot.said)"
            }
            let part = file.fields.first { $0.of == each.id }
            if let part, known(part.id) != nil { return nil }
            let field = file.fields.first { $0.id == each.id }
            let whole = field?.of.flatMap(known).map { "of \($0.said)" }
            return [part == nil ? field?.label : pathName(each.id), slot.said, whole].compactMap(\.self).joined(separator: " ")
        }
    }

    private func slot(_ slot: WidgetFile.Slot, _ choice: Choice, label: String?, decimals: Int?, _ definitions: JSON?) -> WidgetSlot {
        let item = items[choice.path]
        let reading = item.flatMap(choice.reading)
        let value = reading?.value.number
        let isSided = item?.meta?.units == "rad" && (choice.hasSides ?? Angles.hasSides(item?.meta, path: choice.path))
        let isTurn = item?.meta?.units == "rad"
        var (number, unit) = read(choice, decimals, definitions)
        let isStale = reading?.isTimedOut == true
        let last = isStale ? reading?.lastValue : reading?.value
        let isOn = slot.isFlag ? last?.bool : nil
        // What it last was isn't how it stands.
        if slot.isFlag { (number, unit) = (ValuePart(text: isStale ? "—" : isOn.map { $0 ? "On" : "Off" } ?? "—"), nil) }
        let units = item.flatMap { displayUnits(of: choice.axis ?? $0, choice.unit, definitions) }
        let range = self.range(of: item, choice) ?? (isTurn && slot.isDial ? isSided ? -.pi...Double.pi : 0...turn : nil)
        let drawn = isTurn ? range.map { $0.lowerBound...min($0.upperBound, $0.lowerBound + turn) } : range
        let zone = choice.ignoresZones ? nil : item.flatMap { self.zone(at: $0, choice) }
        func share(_ value: Double) -> Double {
            drawn.map { max(0, min(1, (value - $0.lowerBound) / ($0.upperBound - $0.lowerBound))) } ?? 0
        }
        func shown(_ value: Double) -> String {
            plain(significant(units?.formula.flatMap { Units.convert(value, $0) } ?? value, 3))
        }
        let isFromBottom = choice.isZeroAtBottom ?? ((item?.meta?.fields["displayScale"]?["zero"]?.string ?? Defaults.at(choice.path)?.zero) == "bottom")
        var result = WidgetSlot(
            name: label ?? item?.name ?? choice.path, number: number, unit: unit,
            widest: isSided ? Angles.part(.pi, units, decimals: decimals).text : number.text,
            share: drawn.flatMap { drawn in value.map { share(isTurn ? place($0, drawn, isSided) : $0) } },
            ends: range.map { (shown($0.lowerBound), shown($0.upperBound)) },
            dial: isTurn && drawn != nil ? dial(drawn!, isFromBottom) : .init(start: -135, sweep: 270, isAngle: false),
            level: zone?.level, message: zone?.message, isStale: isStale, isOn: isOn, path: choice.path, source: choice.source,
            canSwitch: slot.isFlag && item?.meta?.fields["supportsPut"]?.bool == true
                && (isOn != nil || isStale && (last ?? .null) == .null))
        if slot.isLine {
            result.line = .init(
                value: isStale ? nil : value, short: label == nil ? item.flatMap(shortName) : nil, isAngle: isTurn, isSided: isSided,
                units: units, stored: item?.meta?.units, decimals: decimals)
        }
        return result
    }

    /// The range to draw: what someone set, then the value's own with its gaps filled from the defaults, then 0 to 1 for a ratio. Zones aren't one: they mark the bad ends.
    private func range(of item: Item?, _ choice: Choice) -> ClosedRange<Double>? {
        if let range = choice.range { return range }
        guard let item else { return nil }
        let (own, known) = (item.meta?.fields["displayScale"], Defaults.at(item.path))
        if let lower = own?["lower"]?.number ?? known?.lower, let upper = own?["upper"]?.number ?? known?.upper, upper > lower { return lower...upper }
        return item.meta?.units == "ratio" ? 0...1 : nil
    }

    /// An angle's own size, so a degree is as wide on every dial. Starboard is to the right of zero wherever zero is.
    private func dial(_ range: ClosedRange<Double>, _ isFromBottom: Bool) -> WidgetSlot.Dial {
        let sweep = (range.upperBound - range.lowerBound) * 180 / .pi
        let from = range.lowerBound * 180 / .pi
        return isFromBottom ? .init(start: 180 - from, sweep: -sweep, isAngle: true) : .init(start: from, sweep: sweep, isAngle: true)
    }

    /// Where an angle is in a range no wider than a turn, however the device counts. Outside it, that is the end on the angle's own
    /// side of the boat, or for an angle without sides the nearest one.
    private func place(_ angle: Double, _ range: ClosedRange<Double>, _ isSided: Bool) -> Double {
        if range.contains(angle) { return angle }
        let turned = angle - turn * ((angle - range.lowerBound) / turn).rounded(.down)
        if turned <= range.upperBound { return turned }
        if isSided {
            let signed = abs(angle) > .pi ? atan2(sin(angle), cos(angle)) : angle
            return max(range.lowerBound, min(range.upperBound, signed))
        }
        return turned - range.upperBound < range.lowerBound + turn - turned ? range.upperBound : range.lowerBound
    }
}

extension Item {
    fileprivate func named(_ short: (Item) -> String?) -> (String, String?) { (name, short(self)) }
}

/// "a Value", "an Engine", in the words of a sentence.
private func withArticle(_ noun: String) -> String {
    let noun = noun.lowercased()
    return ("aeiou".contains(noun.first ?? "x") ? "an " : "a ") + noun
}

extension JSON {
    static func range(_ json: JSON?) -> ClosedRange<Double>? {
        guard let lower = json?["lower"]?.number, let upper = json?["upper"]?.number, upper > lower else { return nil }
        return lower...upper
    }
}
