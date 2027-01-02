import Foundation
import Testing

@testable import SignalKCore

private let step = 30_000.0
private func radians(_ degrees: Double) -> Double { degrees * .pi / 180 }
private func degrees(_ radians: Double) -> Int { Int((radians * 180 / .pi).rounded()) }

/// The web's tests of a graph's lines, in curve.test.ts.
struct GraphTests {
    private func points(_ past: Series, from: Double = 0, step: Double = step, per: Int = 1) -> [[Double]] {
        GraphShape.points(of: Past(average: past), from: from, step: step, per: per).map { $0.map(\.value) }
    }

    private func angles(_ past: [Double], isSided: Bool = true) -> GraphShape {
        GraphShape([Past(average: past.map(radians))], from: 0, step: step, per: 1, isAngle: true, isSided: isSided)
    }

    @Test func putsStretchesTogetherByTheirTime() {
        let past: Series = [1, 3, 5, 7, 9, 11, 13]
        #expect(points(past, per: 2) == [[2, 6, 10, 13]])
        // A stretch later, the pairs are the same ones.
        #expect(points(Array(past.dropFirst()), from: step, per: 2) == [[3, 6, 10, 13]])
    }

    @Test func aPointHasTheLeastAndTheMostOfItsStretches() {
        let point = GraphShape.points(of: Past(average: [4, 6], min: [1, 5], max: [nil, 9]), from: 0, step: step, per: 2)[0][0]
        #expect(point.low == 1 && point.high == 9)
    }

    @Test func endsAtTheNewestNumber() {
        let newest = GraphShape.points(of: Past(average: [1, 2, 3, 40]), from: 0, step: step, per: 4).last?.last
        #expect(newest?.at == 3 && newest?.value == 40)
    }

    @Test func crossesAShortTimeWithNothingKnown() {
        func none(_ count: Int) -> Series { Array(repeating: nil, count: count) }
        #expect(points([1] + none(10) + [2]) == [[1, 2]])
        #expect(points([1] + none(11) + [2]) == [[1], [2]])
        // A stretch of a day's graph is longer than that, and only one that is no wider than a point is crossed.
        #expect(points([1, nil, 2], step: 720_000) == [[1, 2]])
        #expect(points([1] + none(2) + [2], step: 720_000) == [[1], [2]])
    }

    @Test func anAngleGoesThroughAsternWithPortOnTheLeft() {
        let shape = angles([150, 170, -170, -150])
        #expect(shape.lines[0].map { $0.map { degrees($0.value) } } == [[150, 170, 190, 210]])
        #expect(shape.axis.middle.map(degrees) == 180 && shape.axis.isTurned)
        #expect(degrees(shape.axis.least) == 150 && degrees(shape.axis.most) == 210)
    }

    @Test func anAngleGoesThroughAheadWithTheBowInTheMiddle() {
        let axis = angles([-20, 10, 40]).axis
        #expect(axis.middle == 0 && !axis.isTurned && degrees(axis.least) == -40 && degrees(axis.most) == 40)
        #expect(angles([30, 60]).axis.middle == nil)
    }

    @Test func anAngleGoesThroughNorthWithoutAJump() {
        #expect(angles([350, 10], isSided: false).lines[0][0].map { degrees($0.value) } == [350, 370])
    }

    @Test func hasTheWholeCircleAfterMoreThanATurn() {
        let shape = angles([0, 100, 200, 300, 400])
        #expect(degrees(shape.axis.least) == -180 && degrees(shape.axis.most) == 180 && shape.axis.middle == 0)
        #expect(shape.lines[0].map { $0.map { degrees($0.value) } } == [[0, 100], [-160, -60, 40]])
    }

    @Test func hasNoRangeWhereTheNumbersStartAgain() {
        let past = Past(average: [radians(179)], min: [radians(-179)], max: [radians(178)])
        let point = GraphShape([past], from: 0, step: step, per: 1, isAngle: true, isSided: true).lines[0][0][0]
        #expect(point.low == point.value && point.high == point.value)
    }

    @Test func countsAFurtherLineFromTheSameTurn() {
        let pasts = [[170, -170], [-175, -160]].map { Past(average: $0.map(radians)) }
        let shape = GraphShape(pasts, from: 0, step: step, per: 1, isAngle: true, isSided: true)
        #expect(shape.lines[1][0].map { degrees($0.value) } == [185, 200])
    }

    @Test func aCurveNeverGoesPastTheReadingsItJoins() {
        let line = GraphShape.points(of: Past(average: [0, 10, 10, 2, 9, 0]), from: 0, step: step, per: 1)[0]
        let smooth = line.smooth(20)
        #expect(smooth.allSatisfy { (-1e-9...10 + 1e-9).contains($0.value) })
        #expect(smooth.count == 101 && smooth.last == line.last && smooth[40].value == 10)
        #expect(Array(line.prefix(1)).smooth() == Array(line.prefix(1)))
    }

    @Test func aRangeStaysAroundItsLine() {
        let past = Past(average: [0, 1, 2], min: [0, 1, 1], max: [0, 1, 3])
        let smooth = GraphShape.points(of: past, from: 0, step: step, per: 1)[0].smooth()
        #expect(smooth.allSatisfy { $0.low <= $0.value && $0.value <= $0.high })
    }

    @Test func hasAnAxisWhenNothingIsKnownOrNothingMoves() {
        let empty = GraphShape.axis(of: [[]])
        #expect(empty.lower == 0 && empty.upper == 1)
        let still = GraphShape.axis(of: [GraphShape.points(of: Past(average: [5, 5]), from: 0, step: step, per: 1)])
        #expect(still.lower < 5 && still.upper > 5)
    }
}

struct HistoryTests {
    private let wind = GraphLine(path: "environment.wind.speedTrue")
    private let now = 1_767_225_600_000.0  // 2026-01-01T00:00:00Z

    private func past(_ question: HistoryQuestion, _ newest: [Double?], seen: SeenValues = .init(), _ answer: String? = nil) throws -> GraphPast {
        GraphPast(question, newest: newest, now: now, seen: seen, answer: try answer.map { question.read(try JSON.parse(Data($0.utf8))) })
    }

    @Test func asksOnceForAllTheLines() {
        let second = GraphLine(path: "a.b", source: "n2k.1+2")
        let question = HistoryQuestion([wind, second], span: 3600)
        #expect(question.path == "/signalk/v2/api/history/values?paths=environment.wind.speedTrue:average,environment.wind.speedTrue:min,"
            + "environment.wind.speedTrue:max,a.b:average%7Cn2k.1%2B2&duration=3600&resolution=30")
    }

    @Test func drawsWhatTheServerKeptAndWhatWasSeenSince() throws {
        let question = HistoryQuestion([wind], span: 3600)
        var seen = SeenValues()
        for (value, ago) in [(1.0, 3_500_000.0), (4, 60_000), (8, 50_000)] { seen.note(value, of: wind, at: now - ago) }
        let answer = #"{"values": [{"path": "environment.wind.speedTrue", "method": "average"}, {"path": "environment.wind.speedTrue", "method": "min"}, "#
            + #"{"path": "environment.wind.speedTrue", "method": "max"}], "data": [["2025-12-31T23:01:40Z", 5, 3, 9]]}"#
        let line = try past(question, [7], seen: seen, answer).lines[0]
        #expect(line.average.count == 120 && line.average.last == 7 && line.max?.last == 7)
        // The newest stretch is still going, so the ones before it are two and a minute back.
        #expect(line.average[117] == 6 && line.min?[117] == 4 && line.max?[117] == 8)
        // The server's average counts, and the least and the most are of everything known.
        let old = try #require(line.average.firstIndex { $0 != nil })
        #expect(line.average[old] == 5 && line.min?[old] == 1 && line.max?[old] == 9)
    }

    @Test func aColumnThatIsNotWhatWasAskedHasNothing() throws {
        let question = HistoryQuestion([wind], span: 3600)
        for named in [#"{"path": "other", "method": "average"}"#, #"{"path": "environment.wind.speedTrue", "method": "max"}"#,
            #"{"path": "environment.wind.speedTrue", "method": "average", "$source": "a"}"#] {
            let line = try past(question, [nil], #"{"values": [\#(named)], "data": [["2025-12-31T23:30:00Z", 5]]}"#).lines[0]
            #expect(line.average.allSatisfy { $0 == nil }, "\(named)")
        }
        #expect(try past(question, [nil], #""<html>""#).lines[0].average.allSatisfy { $0 == nil })
    }

    @Test func knowsTheProviderOnceTheServerHasSaid() throws {
        var housekeeping = Housekeeping()
        #expect(housekeeping.historyProvider == nil)
        for (id, known) in [("null", ""), (#""lake""#, "lake")] {
            housekeeping.hear(event: try JSON.parse(Data(#"{"type": "HISTORYPROVIDERS", "data": {"defaultId": \#(id)}}"#.utf8)))
            #expect(housekeeping.historyProvider == known)
        }
    }

    @Test func averagesAnAngleAsADirection() throws {
        let heading = GraphLine(path: "navigation.headingTrue", isAngle: true)
        var seen = SeenValues()
        for angle in [359.0, 1] { seen.note(radians(angle), of: heading, at: now - 60_000) }
        let average = try #require(try past(HistoryQuestion([heading], span: 3600), [nil], seen: seen).lines[0].average[117])
        #expect(abs(sin(average)) < 1e-9 && cos(average) > 0)
    }

    @Test func forgetsWhatIsOlderThanAWeek() {
        var seen = SeenValues()
        for at in [0, 8 * 86_400_000.0] { seen.note(1, of: wind, at: at) }
        #expect(seen.stretches(of: wind, from: 0, step: 86_400_000, count: 9).map { $0(.average) } == Array(repeating: nil, count: 8) + [1])
    }
}
