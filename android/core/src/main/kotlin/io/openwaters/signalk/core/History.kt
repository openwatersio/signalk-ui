package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement
import java.net.URLEncoder
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.sin

/** Which of the History API's aggregates of a stretch of time to give. */
internal enum class Aggregate { AVERAGE, MIN, MAX }

/** Values that fall in one stretch of time, put together so that any aggregate of them can be given. [at] is when it starts, in milliseconds. */
internal class Gathered(val at: Double = 0.0) {
    private var min = Double.POSITIVE_INFINITY
    private var max = Double.NEGATIVE_INFINITY
    private var sum = 0.0
    /** For an angle, whose average is the direction of these two sums. */
    private var sine = 0.0
    private var cosine = 0.0
    private var count = 0

    fun note(value: Double) {
        min = minOf(min, value)
        max = maxOf(max, value)
        sum += value
        sine += sin(value)
        cosine += cos(value)
        count++
    }

    fun add(other: Gathered) {
        min = minOf(min, other.min)
        max = maxOf(max, other.max)
        sum += other.sum
        sine += other.sine
        cosine += other.cosine
        count += other.count
    }

    /**
     * One number for the stretch, or none when it holds nothing. An angle's average is its mean direction, as the History API has it:
     * 359° and 1° come to 0°, and directions that cancel have none.
     */
    fun give(aggregate: Aggregate, isAngle: Boolean): Double? {
        if (count == 0) return null
        if (aggregate == Aggregate.MIN) return min
        if (aggregate == Aggregate.MAX) return max
        if (!isAngle) return sum / count
        if (hypot(sine, cosine) / count < 1e-9) return null
        val mean = atan2(sine, cosine)
        // In the convention its values came in: from zero all the way around, or either side of zero.
        return if (mean < 0 && min >= 0) mean + 2 * PI else mean
    }
}

/** One line of a graph, as its past is asked for. The average of an angle is a direction. */
data class GraphLine(val path: String, val source: String? = null, val isAngle: Boolean = false)

/** What this device has seen of the values its graphs show. It stands in for the server's history where there is none. */
class SeenValues {
    private val seen = mutableMapOf<Pair<String, String?>, ArrayDeque<Gathered>>()

    /** Notes a value as seen at a time, in milliseconds. */
    @Synchronized fun note(value: Double, line: GraphLine, at: Double) {
        val start = floor(at / STEP) * STEP
        val list = seen.getOrPut(line.path to line.source) { ArrayDeque() }
        if (list.isNotEmpty() && start < list.last().at) return
        if (list.lastOrNull()?.at != start) {
            list += Gathered(start)
            while (list.first().at < start - KEEP) list.removeFirst()
        }
        list.last().note(value)
    }

    /** What was seen of a value from a time on, as [count] stretches of [step] milliseconds each. */
    @Synchronized internal fun stretches(line: GraphLine, from: Double, step: Double, count: Int): List<Gathered> {
        val stretches = List(count) { Gathered() }
        // The newest are last, and a week of them is long.
        for (each in seen[line.path to line.source].orEmpty().asReversed()) {
            if (each.at < from) break
            stretches.getOrNull(((each.at - from) / step).toInt())?.add(each)
        }
        return stretches
    }

    @Synchronized fun clear() = seen.clear()

    private companion object {
        /** How long one stretch of it is, in milliseconds: the shortest a graph draws. */
        const val STEP = 30_000.0
        /** How far back it is kept: the longest a graph goes. */
        const val KEEP = 7 * 86_400_000.0
    }
}

/**
 * One question to the server's History API, for all the lines of a graph.
 *
 * @param span how far back it goes, in seconds.
 * @param provider the plugin that answers, once the server has said, and empty when it has none. Another one's answer is another past.
 */
data class HistoryQuestion(val lines: List<GraphLine>, val span: Double, val provider: String? = null) {
    /** How long a stretch is, in milliseconds. */
    val step get() = span * 1000 / POINTS

    private val asked get() = lines.flatMapIndexed { index, line -> aggregatesOf(index).map { line to it } }

    /** Everything asked, each once. */
    private val names get() = asked.map { nameOf(it.first, it.second) }.distinct()

    val path get() = "/signalk/v2/api/history/values?paths=" + URLEncoder.encode(names.joinToString(","), "UTF-8").replace("+", "%20") +
        "&duration=${plain(span)}&resolution=${plain(span / POINTS)}"

    /**
     * The answer's readings by what was asked. The answer has a column for each, in the order asked, and names each. One whose column
     * isn't what it asked for has nothing, so no line draws another's.
     */
    fun read(answer: JsonElement): HistoryAnswer {
        val named = answer["values"].array
        val rows = answer["data"].array.mapNotNull { row -> timeOf(row.array.firstOrNull().string)?.let { it.toDouble() to row.array.drop(1) } }
        return HistoryAnswer(names.withIndex().associate { (column, name) ->
            val (line, aggregate) = asked.first { nameOf(it.first, it.second) == name }
            val own = named.getOrNull(column)
            val isOwn = own["path"].string == line.path && own["method"].string == aggregate.name.lowercase() &&
                // A provider that says whose reading a column is must say the one asked for.
                (own["\$source"] == null || own["\$source"].string == line.source)
            name to if (!isOwn) emptyList() else rows.mapNotNull { (at, values) ->
                values.getOrNull(column).number?.takeIf { it.isFinite() }?.let { at to it }
            }
        })
    }

    companion object {
        /** How many stretches of time a graph is made of, whatever its span. */
        const val POINTS = 120

        /** The graph's own line has the least and the most of each stretch drawn around its average, and any other its average alone. */
        internal fun aggregatesOf(index: Int) = if (index == 0) Aggregate.entries else listOf(Aggregate.AVERAGE)

        internal fun nameOf(line: GraphLine, aggregate: Aggregate) =
            "${line.path}:${aggregate.name.lowercase()}" + line.source?.let { "|$it" }.orEmpty()
    }
}

/** Times in milliseconds and the values at them, by what was asked. */
class HistoryAnswer internal constructor(internal val readings: Map<String, List<Pair<Double, Double>>>)

/**
 * The past of a graph's lines over its span.
 *
 * @param from when the first stretch starts, in milliseconds.
 */
data class GraphPast(val from: Double, val lines: List<Past>) {
    companion object {
        /**
         * @param newest what the boat reports of each line now, when it is a number that is still heard.
         * @param now in milliseconds.
         */
        fun of(question: HistoryQuestion, newest: List<Double?>, now: Double, seen: SeenValues, answer: HistoryAnswer?): GraphPast {
            val step = question.step
            val count = HistoryQuestion.POINTS
            // The window ends with the stretch that now is in, so it moves a whole stretch at a time.
            val from = (floor(now / step) + 1) * step - question.span * 1000
            return GraphPast(from, question.lines.mapIndexed { index, line ->
                val own = seen.stretches(line, from, step, count)
                val series = HistoryQuestion.aggregatesOf(index).map { aggregate ->
                    val theirs = List(count) { Gathered() }
                    for ((at, value) in answer?.readings?.get(HistoryQuestion.nameOf(line, aggregate)).orEmpty()) {
                        theirs.getOrNull(floor((at - from) / step).toInt())?.note(value)
                    }
                    // The most and the least of a stretch are of everything known about it, from either.
                    fun both(one: Double?, other: Double?) = when {
                        one == null || other == null -> one ?: other
                        aggregate == Aggregate.AVERAGE -> one
                        else -> if (aggregate == Aggregate.MIN) minOf(one, other) else maxOf(one, other)
                    }
                    val values = theirs.zip(own) { their, mine -> both(their.give(aggregate, line.isAngle), mine.give(aggregate, line.isAngle)) }
                    // The line ends where the number is, and a gust counts as soon as it is reported.
                    values.dropLast(1) + both(newest[index], values.last())
                }
                Past(series[0], series.getOrNull(1), series.getOrNull(2))
            })
        }
    }
}
