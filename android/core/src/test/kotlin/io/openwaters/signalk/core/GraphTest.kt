package io.openwaters.signalk.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.roundToInt

private const val STEP = 30_000.0

/** The web's tests of a graph's lines, in curve.test.ts. */
class GraphTest {
    private fun radians(degrees: Int) = Math.toRadians(degrees.toDouble())
    private fun degrees(radians: Double) = Math.toDegrees(radians).roundToInt()
    private fun numbers(vararg values: Int?) = values.map { it?.toDouble() }
    private fun none(count: Int) = arrayOfNulls<Int>(count)

    private fun points(past: Series, from: Double = 0.0, step: Double = STEP, per: Int = 1) =
        GraphShape.pointsOf(Past(past), from, step, per).map { part -> part.map { it.value.toInt() } }

    private fun angles(vararg past: Int, isSided: Boolean = true) =
        GraphShape.of(listOf(Past(past.map(::radians))), 0.0, STEP, 1, isAngle = true, isSided)

    private fun GraphParts.inDegrees() = map { part -> part.map { degrees(it.value) } }

    @Test fun putsStretchesTogetherByTheirTime() {
        val past = numbers(1, 3, 5, 7, 9, 11, 13)
        assertEquals(listOf(listOf(2, 6, 10, 13)), points(past, per = 2))
        // A stretch later, the pairs are the same ones.
        assertEquals(listOf(listOf(3, 6, 10, 13)), points(past.drop(1), from = STEP, per = 2))
    }

    @Test fun aPointHasTheLeastAndTheMostOfItsStretches() {
        val point = GraphShape.pointsOf(Past(numbers(4, 6), numbers(1, 5), numbers(null, 9)), 0.0, STEP, 2)[0][0]
        assertEquals(1.0 to 9.0, point.low to point.high)
    }

    @Test fun endsAtTheNewestNumber() {
        val newest = GraphShape.pointsOf(Past(numbers(1, 2, 3, 40)), 0.0, STEP, 4).last().last()
        assertEquals(3.0 to 40.0, newest.at to newest.value)
    }

    @Test fun crossesAShortTimeWithNothingKnown() {
        assertEquals(listOf(listOf(1, 2)), points(numbers(1, *none(10), 2)))
        assertEquals(listOf(listOf(1), listOf(2)), points(numbers(1, *none(11), 2)))
        // A stretch of a day's graph is longer than that, and only one that is no wider than a point is crossed.
        assertEquals(listOf(listOf(1, 2)), points(numbers(1, null, 2), step = 720_000.0))
        assertEquals(listOf(listOf(1), listOf(2)), points(numbers(1, *none(2), 2), step = 720_000.0))
    }

    @Test fun anAngleGoesThroughAsternWithPortOnTheLeft() {
        val (lines, axis) = angles(150, 170, -170, -150)
        assertEquals(listOf(listOf(150, 170, 190, 210)), lines[0].inDegrees())
        assertEquals(listOf(150, 180, 210), listOf(axis.least, axis.middle!!, axis.most).map(::degrees))
        assertTrue(axis.isTurned)
    }

    @Test fun anAngleGoesThroughAheadWithTheBowInTheMiddle() {
        val axis = angles(-20, 10, 40).axis
        assertEquals(listOf(-40, 0, 40), listOf(axis.least, axis.middle!!, axis.most).map(::degrees))
        assertFalse(axis.isTurned)
        assertNull(angles(30, 60).axis.middle)
    }

    @Test fun anAngleGoesThroughNorthWithoutAJump() =
        assertEquals(listOf(listOf(350, 370)), angles(350, 10, isSided = false).lines[0].inDegrees())

    @Test fun hasTheWholeCircleAfterMoreThanATurn() {
        val (lines, axis) = angles(0, 100, 200, 300, 400)
        assertEquals(listOf(-180, 0, 180), listOf(axis.least, axis.middle!!, axis.most).map(::degrees))
        assertEquals(listOf(listOf(0, 100), listOf(-160, -60, 40)), lines[0].inDegrees())
    }

    @Test fun hasNoRangeWhereTheNumbersStartAgain() {
        val past = Past(listOf(radians(179)), listOf(radians(-179)), listOf(radians(178)))
        val point = GraphShape.of(listOf(past), 0.0, STEP, 1, isAngle = true, isSided = true).lines[0][0][0]
        assertEquals(point.value to point.value, point.low to point.high)
    }

    @Test fun countsAFurtherLineFromTheSameTurn() {
        val pasts = listOf(listOf(170, -170), listOf(-175, -160)).map { Past(it.map(::radians)) }
        assertEquals(listOf(listOf(185, 200)), GraphShape.of(pasts, 0.0, STEP, 1, isAngle = true, isSided = true).lines[1].inDegrees())
    }

    @Test fun aCurveNeverGoesPastTheReadingsItJoins() {
        val line = GraphShape.pointsOf(Past(numbers(0, 10, 10, 2, 9, 0)), 0.0, STEP, 1)[0]
        val smooth = line.smooth(20)
        assertTrue(smooth.all { it.value in -1e-9..10 + 1e-9 })
        assertEquals(101, smooth.size)
        assertEquals(line.last(), smooth.last())
        assertEquals(10.0, smooth[40].value, 1e-9)
        assertEquals(line.take(1), line.take(1).smooth())
    }

    @Test fun aRangeStaysAroundItsLine() {
        val smooth = GraphShape.pointsOf(Past(numbers(0, 1, 2), numbers(0, 1, 1), numbers(0, 1, 3)), 0.0, STEP, 1)[0].smooth()
        assertTrue(smooth.all { it.low <= it.value && it.value <= it.high })
    }

    @Test fun hasAnAxisWhenNothingIsKnownOrNothingMoves() {
        assertEquals(GraphAxis(0.0, 1.0, 0.0, 0.0), GraphShape.axisOf(listOf(emptyList())))
        val still = GraphShape.axisOf(listOf(GraphShape.pointsOf(Past(numbers(5, 5)), 0.0, STEP, 1)))
        assertTrue(still.lower < 5 && still.upper > 5)
    }
}
