import Foundation

private let turn = 2 * Double.pi

/// One number for each stretch of time, and none where nothing is known.
public typealias Series = [Double?]

/// What is known of one line's past: the average of each stretch, and for the first line how low and how high it went.
public struct Past: Sendable, Equatable {
    public var average: Series
    public var min: Series?
    public var max: Series?

    public init(average: Series, min: Series? = nil, max: Series? = nil) {
        self.average = average
        self.min = min
        self.max = max
    }
}

/// The shape of a graph's lines: the points each is drawn through, and the axis they are on.
public struct GraphShape: Sendable, Equatable {
    public struct Point: Sendable, Equatable {
        /// Where it is in time, counted in stretches from the oldest.
        public var at: Double
        public var value: Double
        public var low: Double
        public var high: Double
    }

    /// A line, in the parts that nothing known divides it into.
    public typealias Line = [[Point]]

    public struct Axis: Sendable, Equatable {
        public var lower: Double
        public var upper: Double
        /// The numbers at its two ends, which the axis itself goes a little past.
        public var least: Double
        public var most: Double
        /// The line down the middle, dead ahead or astern, when an angle has been on both sides of it.
        public var middle: Double?
        /// It runs from the most to the least, so that port is on the left.
        public var isTurned = false
    }

    public let lines: [Line]
    public let axis: Axis

    /// How long a time with nothing known in it a line is still drawn across, in milliseconds, since a tank may report only
    /// every few minutes. One too short to see at the size of the graph is crossed too, however long it is.
    private static let bridge = 300_000.0

    /// The lines of a graph and their axis. Angles are drawn without a jump where their numbers start again, unless they have been
    /// around by more than a turn: then the axis is the whole circle.
    ///
    /// - Parameters:
    ///   - from: When the first stretch starts, in milliseconds, and `step` is how long each is.
    ///   - per: How many stretches one point is made of.
    public init(_ pasts: [Past], from: Double, step: Double, per: Int, isAngle: Bool = false, isSided: Bool = false) {
        func draw(_ past: Past) -> Line { Self.points(of: past, from: from, step: step, per: per) }
        guard isAngle else {
            lines = pasts.map(draw)
            axis = Self.axis(of: lines)
            return
        }
        var lines = pasts.map { draw(Self.untwisted($0)) }
        let near = lines.first?.last?.last?.value ?? 0
        // Further lines are counted from the same turn as the first.
        for index in lines.indices.dropFirst() {
            guard let own = lines[index].last?.last?.value else { continue }
            let by = nearest(own, near) - own
            lines[index] = lines[index].map { $0.map { Point(at: $0.at, value: $0.value + by, low: $0.low + by, high: $0.high + by) } }
        }
        let points = lines.joined().joined()
        guard let least = points.map(\.low).min(), let most = points.map(\.high).max(), most - least > turn else {
            self.lines = lines
            axis = Self.axis(of: lines, isSided: isSided)
            return
        }
        let lower = isSided ? -Double.pi : 0
        self.lines = lines.map { line in
            line.flatMap { part in
                var parts: Line = []
                for point in part {
                    let value = point.value - turn * ((point.value - lower) / turn).rounded(.down)
                    if parts.last?.last.map({ abs(value - $0.value) > .pi }) ?? true { parts.append([]) }
                    parts[parts.count - 1].append(Point(at: point.at, value: value, low: value, high: value))
                }
                return parts
            }
        }
        axis = Axis(lower: lower, upper: lower + turn, least: lower, most: lower + turn, middle: isSided ? 0 : nil)
    }

    /// An angle's past counted on past a full turn, so that one crossing north or astern doesn't jump to the other end of the axis.
    private static func untwisted(_ past: Past) -> Past {
        var last: Double?
        let turned = past.average.map { angle -> Double? in
            guard let angle else { return nil }
            last = last.map { nearest(angle, $0) } ?? angle
            return last
        }
        func beside(_ series: Series?) -> Series? {
            series?.enumerated().map { index, angle in
                guard let angle, let middle = turned[index], let low = past.min?[index], let high = past.max?[index] else { return nil }
                // Either side of the place where the numbers start again, the least and the most say nothing of how far it swung.
                return high - low > .pi ? nil : nearest(angle, middle)
            }
        }
        return Past(average: turned, min: beside(past.min), max: beside(past.max))
    }

    /// A line's points, each made from as many stretches as `per` says, so a curve isn't drawn through more points than it has room
    /// for. Which stretches go together depends on the time alone, so a line keeps its shape as it moves along.
    static func points(of past: Past, from: Double, step: Double, per: Int) -> Line {
        var parts: Line = []
        let first = Int((from / step).rounded())
        var last: Int?
        var group: Int?
        var count = 0.0
        for (index, value) in past.average.enumerated() {
            guard let value else { continue }
            if last.map({ Double(index - $0 - 1) * step > max(bridge, Double(per) * step) }) ?? true { parts.append([]) }
            let own = Int((Double(first + index) / Double(per)).rounded(.down))
            let low = min(value, past.min?[index] ?? value), high = max(value, past.max?[index] ?? value)
            let part = parts.count - 1
            if var point = parts[part].last, own == group {
                count += 1
                point.at += (Double(index) - point.at) / count
                point.value += (value - point.value) / count
                point.low = min(point.low, low)
                point.high = max(point.high, high)
                parts[part][parts[part].count - 1] = point
            } else {
                parts[part].append(Point(at: Double(index), value: value, low: low, high: high))
                count = 1
            }
            group = own
            last = index
        }
        // The line ends at now, at the number the widget says.
        if let newest = past.average.last ?? nil {
            let (part, point) = (parts.count - 1, parts[parts.count - 1].count - 1)
            parts[part][point].at = Double(past.average.count - 1)
            parts[part][point].value = newest
        }
        return parts
    }

    /// The axis that a graph's lines are on.
    static func axis(of lines: [Line], isSided: Bool = false) -> Axis {
        let points = lines.joined().joined()
        guard let least = points.map(\.low).min(), let most = points.map(\.high).max() else { return Axis(lower: 0, upper: 1, least: 0, most: 0) }
        if isSided {
            let from = (least / .pi).rounded(.down) + 1
            if from == (most / .pi).rounded(.up) - 1 {
                let middle = from * .pi
                let reach = max(most - middle, middle - least)
                return Axis(
                    lower: middle - reach * 1.05, upper: middle + reach * 1.05, least: middle - reach, most: middle + reach, middle: middle,
                    // Around astern, what is past half a turn is to port.
                    isTurned: from.truncatingRemainder(dividingBy: 2) != 0)
            }
        }
        // A line that never moves sits in the middle, with as much room around it as its own size.
        let spread = most > least ? most - least : most == 0 ? 1 : abs(most) * 0.1
        return Axis(lower: least - spread * 0.05, upper: most + spread * 0.05, least: least, most: most)
    }
}

extension [GraphShape.Point] {
    /// How steep a curve is at each of its points, so that it is smooth and never goes past the readings it joins: it is level at every
    /// peak and dip. After Steffen, "A simple method for monotonic interpolation in one dimension" (1990).
    private func slopes(_ value: (Element) -> Double) -> [Double] {
        let gaps = zip(self, dropFirst()).map { $1.at - $0.at }
        let steps = zip(zip(self, dropFirst()), gaps).map { (value($0.1) - value($0.0)) / $1 }
        return indices.map { index in
            if index == 0 { return steps[0] }
            if index == steps.count { return steps[index - 1] }
            let (before, after) = (steps[index - 1], steps[index])
            guard before * after > 0 else { return 0 }
            let across = (before * gaps[index] + after * gaps[index - 1]) / (gaps[index - 1] + gaps[index])
            return (before < 0 ? -2 : 2) * Swift.min(abs(before), abs(after), abs(across) / 2)
        }
    }

    /// The smooth line through its points, as so many short straight ones between each two.
    public func smooth(_ pieces: Int = 4) -> Self {
        guard count > 1 else { return self }
        let of: [(Element) -> Double] = [\.value, \.low, \.high]
        let steep = of.map(slopes)
        return indices.dropLast().flatMap { index -> [Element] in
            let (start, end) = (self[index], self[index + 1])
            let gap = end.at - start.at
            return (0..<pieces).map { piece in
                let along = Double(piece) / Double(pieces)
                let (square, cube) = (along * along, along * along * along)
                let read = zip(of, steep).map { value, steep in
                    (2 * cube - 3 * square + 1) * value(start) + (cube - 2 * square + along) * gap * steep[index]
                        + (3 * square - 2 * cube) * value(end) + (cube - square) * gap * steep[index + 1]
                }
                // Three curves can cross where their points only meet, and what is around the line stays around it.
                return Element(at: start.at + along * gap, value: read[0], low: Swift.min(read[0], read[1]), high: Swift.max(read[0], read[2]))
            }
        } + suffix(1)
    }
}

private func nearest(_ angle: Double, _ to: Double) -> Double { angle + turn * ((to - angle) / turn).rounded() }
