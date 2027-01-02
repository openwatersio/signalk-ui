import Foundation

/// Which of the History API's aggregates of a stretch of time to give.
enum Aggregate: String { case average, min, max }

/// Values that fall in one stretch of time, put together so that any aggregate of them can be given.
struct Gathered: Sendable {
    /// When the stretch starts, in milliseconds.
    var at = 0.0
    private var min = Double.infinity
    private var max = -Double.infinity
    private var sum = 0.0
    /// For an angle, whose average is the direction of these two sums.
    private var sin = 0.0
    private var cos = 0.0
    private var count = 0.0

    init(at: Double = 0) { self.at = at }

    mutating func note(_ value: Double) {
        min = Swift.min(min, value)
        max = Swift.max(max, value)
        sum += value
        sin += Foundation.sin(value)
        cos += Foundation.cos(value)
        count += 1
    }

    mutating func add(_ other: Gathered) {
        min = Swift.min(min, other.min)
        max = Swift.max(max, other.max)
        sum += other.sum
        sin += other.sin
        cos += other.cos
        count += other.count
    }

    /// One number for the stretch, or none when it holds nothing. An angle's average is its mean direction, as the History API has it:
    /// 359° and 1° come to 0°, and directions that cancel have none.
    func callAsFunction(_ aggregate: Aggregate, isAngle: Bool = false) -> Double? {
        guard count > 0 else { return nil }
        switch aggregate {
        case .min: return min
        case .max: return max
        case .average where !isAngle: return sum / count
        case .average:
            if hypot(sin, cos) / count < 1e-9 { return nil }
            let mean = atan2(sin, cos)
            // In the convention its values came in: from zero all the way around, or either side of zero.
            return mean < 0 && min >= 0 ? mean + 2 * .pi : mean
        }
    }
}

/// One line of a graph, as its past is asked for.
public struct GraphLine: Sendable, Hashable {
    public let path: String
    public let source: String?
    /// Its value is an angle, whose average is a direction.
    public let isAngle: Bool

    public init(path: String, source: String? = nil, isAngle: Bool = false) {
        self.path = path
        self.source = source
        self.isAngle = isAngle
    }
}

/// What this device has seen of the values its graphs show. It stands in for the server's history where there is none.
public struct SeenValues: Sendable {
    /// How long one stretch of it is, in milliseconds: the shortest a graph draws.
    private static let step = 30_000.0
    /// How far back it is kept: the longest a graph goes.
    private static let keep = 7 * 86_400_000.0

    private var seen: [String: [Gathered]] = [:]

    public init() {}

    private static func key(_ line: GraphLine) -> String { "\(line.path)|\(line.source ?? "")" }

    /// Notes a value as seen at a time, in milliseconds.
    public mutating func note(_ value: Double, of line: GraphLine, at: Double) {
        let start = (at / Self.step).rounded(.down) * Self.step
        var list = seen.removeValue(forKey: Self.key(line)) ?? []
        defer { seen[Self.key(line)] = list }
        if let last = list.last, start < last.at { return }
        if list.last?.at != start {
            list.append(Gathered(at: start))
            if let old = list.firstIndex(where: { $0.at >= start - Self.keep }), old > 0 { list.removeFirst(old) }
        }
        list[list.count - 1].note(value)
    }

    /// What was seen of a value from a time on, as `count` stretches of `step` milliseconds each.
    func stretches(of line: GraphLine, from: Double, step: Double, count: Int) -> [Gathered] {
        var stretches = Array(repeating: Gathered(), count: count)
        // The newest are last, and a week of them is long.
        for each in (seen[Self.key(line)] ?? []).reversed() {
            if each.at < from { break }
            let index = Int((each.at - from) / step)
            if index < count { stretches[index].add(each) }
        }
        return stretches
    }
}

/// One question to the server's History API, for all the lines of a graph.
public struct HistoryQuestion: Sendable, Hashable {
    /// How many stretches of time a graph is made of, whatever its span.
    public static let points = 120

    public let lines: [GraphLine]
    /// How far back it goes, in seconds.
    public let span: Double
    /// The plugin that answers, once the server has said, and empty when it has none. Another one's answer is another past.
    public let provider: String?

    public init(_ lines: [GraphLine], span: Double, provider: String? = nil) {
        self.lines = lines
        self.span = span
        self.provider = provider
    }

    /// How long a stretch is, in milliseconds.
    public var step: Double { span * 1000 / Double(Self.points) }

    /// The graph's own line has the least and the most of each stretch drawn around its average, and any other its average alone.
    fileprivate static func aggregates(_ index: Int) -> [Aggregate] { index == 0 ? [.average, .min, .max] : [.average] }

    private var asked: [(line: GraphLine, aggregate: Aggregate)] {
        lines.enumerated().flatMap { index, line in Self.aggregates(index).map { (line, $0) } }
    }

    fileprivate static func name(_ line: GraphLine, _ aggregate: Aggregate) -> String {
        "\(line.path):\(aggregate.rawValue)" + (line.source.map { "|\($0)" } ?? "")
    }

    /// Everything asked, each once.
    private var names: [String] { asked.map { Self.name($0.line, $0.aggregate) }.reduce(into: []) { if !$0.contains($1) { $0.append($1) } } }

    public var path: String {
        var query = URLComponents()
        query.queryItems = [
            URLQueryItem(name: "paths", value: names.joined(separator: ",")), URLQueryItem(name: "duration", value: plain(span)),
            URLQueryItem(name: "resolution", value: plain(span / Double(Self.points)))
        ]
        // A plus in a source's name would be read as a space.
        return "/signalk/v2/api/history/values?" + (query.percentEncodedQuery ?? "").replacingOccurrences(of: "+", with: "%2B")
    }

    /// The answer's readings by what was asked. The answer has a column for each, in the order asked, and names each. One whose column
    /// isn't what it asked for has nothing, so no line draws another's.
    public func read(_ answer: JSON) -> HistoryAnswer {
        let named = answer["values"]?.array ?? []
        let rows = (answer["data"]?.array ?? []).compactMap { row -> (at: Double, values: [JSON])? in
            guard let row = row.array, let at = row.first?.string.flatMap(date) else { return nil }
            return (at.timeIntervalSince1970 * 1000, Array(row.dropFirst()))
        }
        var readings: [String: [HistoryAnswer.Reading]] = [:]
        for (column, name) in names.enumerated() {
            guard let own = named.indices.contains(column) ? named[column] : nil,
                let (line, aggregate) = asked.first(where: { Self.name($0.line, $0.aggregate) == name }),
                own["path"]?.string == line.path, own["method"]?.string == aggregate.rawValue,
                // A provider that says whose reading a column is must say the one asked for.
                own["$source"] == nil || own["$source"]?.string == line.source
            else { continue }
            readings[name] = rows.compactMap { row in
                guard row.values.indices.contains(column), let value = row.values[column].number, value.isFinite else { return nil }
                return .init(at: row.at, value: value)
            }
        }
        return HistoryAnswer(readings: readings)
    }
}

public struct HistoryAnswer: Sendable {
    fileprivate struct Reading: Sendable {
        let at: Double
        let value: Double
    }
    fileprivate let readings: [String: [Reading]]
}

/// The past of a graph's lines over its span.
public struct GraphPast: Sendable, Equatable {
    /// When the first stretch starts, in milliseconds.
    public let from: Double
    public let lines: [Past]

    /// - Parameters:
    ///   - newest: What the boat reports of each line now, when it is a number that is still heard.
    ///   - now: In milliseconds.
    public init(_ question: HistoryQuestion, newest: [Double?], now: Double, seen: SeenValues, answer: HistoryAnswer?) {
        let (step, count) = (question.step, HistoryQuestion.points)
        // The window ends with the stretch that now is in, so it moves a whole stretch at a time.
        let from = ((now / step).rounded(.down) + 1) * step - question.span * 1000
        self.from = from
        lines = question.lines.enumerated().map { index, line in
            let own = seen.stretches(of: line, from: from, step: step, count: count)
            let series = HistoryQuestion.aggregates(index).map { aggregate -> Series in
                var theirs = Array(repeating: Gathered(), count: count)
                for reading in answer?.readings[HistoryQuestion.name(line, aggregate)] ?? [] {
                    let at = ((reading.at - from) / step).rounded(.down)
                    if at >= 0, at < Double(count) { theirs[Int(at)].note(reading.value) }
                }
                // The most and the least of a stretch are of everything known about it, from either.
                func both(_ one: Double?, _ other: Double?) -> Double? {
                    guard let one, let other else { return one ?? other }
                    return aggregate == .average ? one : aggregate == .min ? min(one, other) : max(one, other)
                }
                var values = zip(theirs, own).map { both($0(aggregate, isAngle: line.isAngle), $1(aggregate, isAngle: line.isAngle)) }
                // The line ends where the number is, and a gust counts as soon as it is reported.
                values[count - 1] = both(aggregate == .average ? newest[index] : values[count - 1], aggregate == .average ? values[count - 1] : newest[index])
                return values
            }
            return Past(average: series[0], min: series.count > 1 ? series[1] : nil, max: series.count > 1 ? series[2] : nil)
        }
    }
}
