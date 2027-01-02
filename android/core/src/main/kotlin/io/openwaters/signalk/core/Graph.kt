package io.openwaters.signalk.core

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt

private const val TURN = 2 * PI

/** One number for each stretch of time, and none where nothing is known. */
typealias Series = List<Double?>

/** What is known of one line's past: the average of each stretch, and for the first line how low and how high it went. */
data class Past(val average: Series, val min: Series? = null, val max: Series? = null)

/** A point that a graph's line is drawn through. [at] is where it is in time, counted in stretches from the oldest. */
data class GraphPoint(val at: Double, val value: Double, val low: Double, val high: Double)

/** A line, in the parts that nothing known divides it into. */
typealias GraphParts = List<List<GraphPoint>>

data class GraphAxis(
    val lower: Double,
    val upper: Double,
    /** The numbers at its two ends, which the axis itself goes a little past. */
    val least: Double,
    val most: Double,
    /** The line down the middle, dead ahead or astern, when an angle has been on both sides of it. */
    val middle: Double? = null,
    /** It runs from the most to the least, so that port is on the left. */
    val isTurned: Boolean = false,
)

/** The shape of a graph's lines: the points each is drawn through, and the axis they are on. */
data class GraphShape(val lines: List<GraphParts>, val axis: GraphAxis) {
    companion object {
        /**
         * How long a time with nothing known in it a line is still drawn across, in milliseconds, since a tank may report only every few
         * minutes. One too short to see at the size of the graph is crossed too, however long it is.
         */
        private const val BRIDGE = 300_000.0

        /**
         * The lines of a graph and their axis. Angles are drawn without a jump where their numbers start again, unless they have been
         * around by more than a turn: then the axis is the whole circle.
         *
         * @param from when the first stretch starts, in milliseconds, and [step] is how long each is.
         * @param per how many stretches one point is made of.
         */
        fun of(pasts: List<Past>, from: Double, step: Double, per: Int, isAngle: Boolean = false, isSided: Boolean = false): GraphShape {
            if (!isAngle) return pasts.map { pointsOf(it, from, step, per) }.let { GraphShape(it, axisOf(it)) }
            val drawn = pasts.map { pointsOf(untwisted(it), from, step, per) }
            val near = drawn.firstOrNull()?.lastOrNull()?.lastOrNull()?.value ?: 0.0
            // Further lines are counted from the same turn as the first.
            val lines = drawn.mapIndexed { index, line ->
                val own = line.lastOrNull()?.lastOrNull()?.value
                if (index == 0 || own == null) return@mapIndexed line
                val by = nearest(own, near) - own
                line.map { part -> part.map { it.copy(value = it.value + by, low = it.low + by, high = it.high + by) } }
            }
            val points = lines.flatten().flatten()
            if (points.isEmpty() || points.maxOf { it.high } - points.minOf { it.low } <= TURN) return GraphShape(lines, axisOf(lines, isSided))
            val lower = if (isSided) -PI else 0.0
            val around = lines.map { line ->
                line.flatMap { part ->
                    val parts = mutableListOf<MutableList<GraphPoint>>()
                    for (point in part) {
                        val value = point.value - TURN * floor((point.value - lower) / TURN)
                        val last = parts.lastOrNull()?.last()
                        if (last == null || abs(value - last.value) > PI) parts += mutableListOf<GraphPoint>()
                        parts.last() += GraphPoint(point.at, value, value, value)
                    }
                    parts
                }
            }
            return GraphShape(around, GraphAxis(lower, lower + TURN, lower, lower + TURN, if (isSided) 0.0 else null))
        }

        /** An angle's past counted on past a full turn, so that one crossing north or astern doesn't jump to the other end of the axis. */
        private fun untwisted(past: Past): Past {
            var last: Double? = null
            val turned = past.average.map { angle -> angle?.let { nearest(it, last ?: it) }?.also { last = it } }
            fun beside(series: Series?): Series? = series?.mapIndexed { index, angle ->
                val middle = turned[index]
                val low = past.min?.get(index)
                val high = past.max?.get(index)
                // Either side of the place where the numbers start again, the least and the most say nothing of how far it swung.
                if (angle == null || middle == null || low == null || high == null || high - low > PI) null else nearest(angle, middle)
            }
            return Past(turned, beside(past.min), beside(past.max))
        }

        /**
         * A line's points, each made from as many stretches as [per] says, so a curve isn't drawn through more points than it has room
         * for. Which stretches go together depends on the time alone, so a line keeps its shape as it moves along.
         */
        internal fun pointsOf(past: Past, from: Double, step: Double, per: Int): GraphParts {
            val parts = mutableListOf<MutableList<GraphPoint>>()
            val first = Math.round(from / step)
            var last: Int? = null
            var group: Long? = null
            var count = 0
            past.average.forEachIndexed { index, value ->
                if (value == null) return@forEachIndexed
                if (last.let { it == null || (index - it - 1) * step > maxOf(BRIDGE, per * step) }) parts += mutableListOf<GraphPoint>()
                val own = Math.floorDiv(first + index, per.toLong())
                val low = minOf(value, past.min?.get(index) ?: value)
                val high = maxOf(value, past.max?.get(index) ?: value)
                val part = parts.last()
                val point = part.lastOrNull()
                if (point != null && own == group) {
                    count++
                    part[part.lastIndex] = GraphPoint(
                        point.at + (index - point.at) / count, point.value + (value - point.value) / count, minOf(point.low, low), maxOf(point.high, high),
                    )
                } else {
                    part += GraphPoint(index.toDouble(), value, low, high)
                    count = 1
                }
                group = own
                last = index
            }
            // The line ends at now, at the number the widget says.
            past.average.lastOrNull()?.let { newest ->
                val part = parts.last()
                part[part.lastIndex] = part.last().copy(at = past.average.lastIndex.toDouble(), value = newest)
            }
            return parts
        }

        /** The axis that a graph's lines are on. */
        internal fun axisOf(lines: List<GraphParts>, isSided: Boolean = false): GraphAxis {
            val points = lines.flatten().flatten()
            if (points.isEmpty()) return GraphAxis(0.0, 1.0, 0.0, 0.0)
            val least = points.minOf { it.low }
            val most = points.maxOf { it.high }
            if (isSided) {
                val from = floor(least / PI) + 1
                if (from == ceil(most / PI) - 1) {
                    val middle = from * PI
                    val reach = maxOf(most - middle, middle - least)
                    return GraphAxis(
                        middle - reach * 1.05, middle + reach * 1.05, middle - reach, middle + reach, middle,
                        // Around astern, what is past half a turn is to port.
                        isTurned = from % 2 != 0.0,
                    )
                }
            }
            // A line that never moves sits in the middle, with as much room around it as its own size.
            val spread = if (most > least) most - least else if (most == 0.0) 1.0 else abs(most) * 0.1
            return GraphAxis(least - spread * 0.05, most + spread * 0.05, least, most)
        }
    }
}

/**
 * How steep a curve is at each of its points, so that it is smooth and never goes past the readings it joins: it is level at every peak
 * and dip. After Steffen, "A simple method for monotonic interpolation in one dimension" (1990).
 */
private fun List<GraphPoint>.slopes(value: (GraphPoint) -> Double): List<Double> {
    val gaps = zipWithNext { start, end -> end.at - start.at }
    val steps = zipWithNext { start, end -> (value(end) - value(start)) / (end.at - start.at) }
    return indices.map { index ->
        if (index == 0) return@map steps.first()
        if (index == steps.size) return@map steps.last()
        val before = steps[index - 1]
        val after = steps[index]
        if (before * after <= 0) return@map 0.0
        val across = (before * gaps[index] + after * gaps[index - 1]) / (gaps[index - 1] + gaps[index])
        (if (before < 0) -2 else 2) * minOf(abs(before), abs(after), abs(across) / 2)
    }
}

/** The smooth line through its points, as so many short straight ones between each two. */
fun List<GraphPoint>.smooth(pieces: Int = 4): List<GraphPoint> {
    if (size < 2) return this
    val (values, lows, highs) = listOf<(GraphPoint) -> Double>({ it.value }, { it.low }, { it.high }).map { it to slopes(it) }
    return indices.drop(1).flatMap { index ->
        val start = this[index - 1]
        val end = this[index]
        val gap = end.at - start.at
        (0 until pieces).map { piece ->
            val along = piece.toDouble() / pieces
            val square = along * along
            val cube = square * along
            fun read(from: Pair<(GraphPoint) -> Double, List<Double>>) =
                (2 * cube - 3 * square + 1) * from.first(start) + (cube - 2 * square + along) * gap * from.second[index - 1] +
                    (3 * square - 2 * cube) * from.first(end) + (cube - square) * gap * from.second[index]
            val value = read(values)
            // Three curves can cross where their points only meet, and what is around the line stays around it.
            GraphPoint(start.at + along * gap, value, minOf(value, read(lows)), maxOf(value, read(highs)))
        }
    } + last()
}

private fun nearest(angle: Double, to: Double) = angle + TURN * ((to - angle) / TURN).roundToInt()
