package io.openwaters.signalk.pages

import android.text.format.DateUtils
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.coerceAtLeast
import androidx.compose.ui.unit.coerceAtMost
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.min
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import io.openwaters.signalk.R
import io.openwaters.signalk.core.GraphAxis
import io.openwaters.signalk.core.GraphLine
import io.openwaters.signalk.core.GraphPoint
import io.openwaters.signalk.core.GraphShape
import io.openwaters.signalk.core.HistoryQuestion
import io.openwaters.signalk.core.Side
import io.openwaters.signalk.core.ValuePart
import io.openwaters.signalk.core.WidgetSlot
import io.openwaters.signalk.core.smooth
import io.openwaters.signalk.server.History
import kotlinx.coroutines.delay
import kotlin.math.PI
import kotlin.math.floor
import kotlin.math.roundToInt
import kotlin.time.Duration.Companion.seconds

/** Where a graph finds what its lines were. What was last heard isn't a reading of now unless [isCurrent]. */
class Past(val history: History, val isCurrent: Boolean)

/** How often a value that isn't changing is noted again, so a steady hour is a line and not a gap. */
private val NOTE_EVERY = 10.seconds
/** How far apart a line's points are drawn. Closer together, every small change is a jag. */
private const val APART = 5
/** Room at the edges for half of the widest stroke, and for the dot at now. */
private val EDGE = 4.dp
private const val LAST = HistoryQuestion.POINTS - 1.0

/**
 * How wide each line is, and the lengths of its dashes and gaps, the first line first. The first is the one that matters, and the others
 * are quiet beside it. They are solid, dashed and dotted, so they are told apart without color.
 */
private fun strokeOf(index: Int): Pair<Dp, Pair<Dp, Dp>?> = when (index) {
    0 -> 2.75.dp to null
    1 -> 1.5.dp to (2.dp to 4.dp)
    else -> 1.75.dp to (0.1.dp to 4.dp)
}

private fun DrawScope.stroke(index: Int): Stroke {
    val (width, dash) = strokeOf(index)
    return Stroke(width.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round, pathEffect = dash?.let { PathEffect.dashPathEffect(floatArrayOf(it.first.toPx(), it.second.toPx())) })
}

private val WidgetSlot.called get() = line?.short ?: name

/**
 * Lines over time on one axis, with now at the right or at the top. The first has the least and the most it went to shaded around it. A
 * small one has the lines alone, and a large one the times they run between, and the names of the lines or the ends of the axis.
 *
 * @param slots the first line's, then the others'.
 * @param span how far back it goes, in seconds.
 * @param isVertical time runs up, and values run across.
 */
@Composable
internal fun Graph(slots: List<WidgetSlot>, span: Double, isVertical: Boolean, isLarge: Boolean, past: Past?) {
    val lines = slots.map { GraphLine(it.path, it.source, it.line?.isAngle == true) }
    val newest = slots.map { slot -> slot.line?.value.takeIf { past == null || past.isCurrent } }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    val history = past?.history ?: History.NONE
    val answers by history.answers.collectAsState()
    val provider by history.provider.collectAsState()
    val question = remember(lines, span, provider) { HistoryQuestion(lines, span, provider) }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    lines.zip(newest).forEach { (line, value) ->
        LaunchedEffect(history, line, value) { if (value != null) history.note(value, line) }
    }
    val latest by rememberUpdatedState(lines.zip(newest))
    // Behind another app nothing new is heard, and what was heard last is no longer a reading of now.
    LaunchedEffect(history, lifecycle) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                delay(NOTE_EVERY)
                latest.forEach { (line, value) -> if (value != null) history.note(value, line) }
                now = System.currentTimeMillis()
            }
        }
    }
    // Asked only while the boat answers, and again once it is back.
    LaunchedEffect(history, question, past?.isCurrent, lifecycle) {
        if (past?.isCurrent == true) lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { history.follow(question) }
    }

    val answer = answers[question]
    val known = remember(history, question, newest, now, answer) {
        // A change can come long after the last look at the clock.
        val at = maxOf(now, System.currentTimeMillis())
        at to history.past(question, newest, at, answer)
    }
    val (at, before) = known
    val context = LocalContext.current
    fun clock(time: Double) = DateUtils.formatDateTime(
        context, time.toLong(), if (span > 86_400) DateUtils.FORMAT_SHOW_DATE or DateUtils.FORMAT_ABBREV_MONTH or DateUtils.FORMAT_NO_YEAR else DateUtils.FORMAT_SHOW_TIME,
    )
    val small = small
    // The lines are for the eye, and what the widget says has their newest numbers.
    BoxWithConstraints(Modifier.fillMaxSize().clearAndSetSemantics {}) {
        val hasNames = isLarge && !isVertical && slots.size > 1
        // What is beside and under the lines.
        val side = if (!isLarge) 0.dp else if (hasNames) small * 4.8f else if (isVertical) small * 4.2f else small * 3
        val line = if (isLarge) small * 1.25f else 0.dp
        val long = if (isVertical) maxHeight - line else maxWidth - side
        val per = (HistoryQuestion.POINTS * APART / long.value.coerceAtLeast(1f)).roundToInt().coerceAtLeast(1)
        val first = slots.firstOrNull()?.line
        val shape = remember(before, per, first?.isAngle, first?.isSided) {
            GraphShape.of(before.lines, before.from, question.step, per, first?.isAngle == true, first?.isSided == true)
        }
        val (wide, height) = maxWidth to maxHeight
        if (!isLarge) return@BoxWithConstraints Lines(slots, shape, isVertical, Modifier.fillMaxSize())
        val start = clock(before.from)
        val end = clock(minOf(before.from + span * 1000, at.toDouble()))
        @Composable fun Time(text: String) = Small(text, size = small * 0.92f)
        if (isVertical) Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Column(Modifier.weight(1f)) {
                Box(Modifier.fillMaxWidth().height(line)) { Ends(first, shape.axis, isAcross = true) }
                Lines(slots, shape, isVertical = true, Modifier.fillMaxWidth().weight(1f))
            }
            Column(Modifier.fillMaxHeight().padding(top = line), Arrangement.SpaceBetween, Alignment.End) {
                Time(end)
                Time(start)
            }
        } else Column {
            Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Lines(slots, shape, isVertical = false, Modifier.weight(1f).fillMaxHeight())
                if (hasNames) Names(slots, shape, height - line, Modifier.width(side)) else Ends(first, shape.axis, isAcross = false)
            }
            // Under the lines, or as wide as the times need where the text is large.
            val needed = small * (0.92 * WidgetFont.widthOf(start + end)).toFloat() + 12.dp
            Row(Modifier.width(maxOf(wide - if (hasNames) side + 4.dp else 0.dp, needed)).height(line), Arrangement.SpaceBetween, Alignment.Bottom) {
                Time(start)
                Time(end)
            }
        }
    }
}

/** The lines themselves. */
@Composable
private fun Lines(slots: List<WidgetSlot>, shape: GraphShape, isVertical: Boolean, modifier: Modifier) {
    val quiet = MaterialTheme.colorScheme.onSurfaceVariant
    val colors = slots.mapIndexed { index, slot -> if (index == 0) slot.fill else quiet }
    val smooth = remember(shape) { shape.lines.map { line -> line.map { it.smooth() } } }
    val axis = shape.axis
    Canvas(modifier) {
        val edge = EDGE.toPx()
        val long = (if (isVertical) size.height else size.width) - 2 * edge
        val wide = (if (isVertical) size.width else size.height) - 2 * edge
        fun place(at: Double, value: Double): Offset {
            val along = (at / LAST).toFloat() * long
            val share = ((value - axis.lower) / (axis.upper - axis.lower)).toFloat()
            return if (isVertical) Offset(edge + (if (axis.isTurned) 1 - share else share) * wide, edge + long - along)
            else Offset(edge + along, edge + (1 - share) * wide)
        }
        fun path(points: List<Offset>) = Path().apply { points.forEachIndexed { index, it -> if (index == 0) moveTo(it.x, it.y) else lineTo(it.x, it.y) } }
        fun dot(point: GraphPoint, radius: Dp, color: Color) = drawCircle(color, radius.toPx(), place(point.at, point.value))

        axis.middle?.let { drawLine(quiet.copy(alpha = quiet.alpha * 0.4f), place(0.0, it), place(LAST, it), 1.dp.toPx()) }
        smooth.firstOrNull().orEmpty().filter { it.size > 1 }.forEach { part ->
            val around = part.map { place(it.at, it.low) } + part.asReversed().map { place(it.at, it.high) }
            drawPath(path(around).apply { close() }, colors[0], alpha = 0.16f)
        }
        // The first one last, so it is over the others.
        for (index in smooth.indices.reversed()) {
            for (part in smooth[index]) {
                // A point alone between two gaps is a dot.
                if (part.size > 1) drawPath(path(part.map { place(it.at, it.value) }), colors[index], style = stroke(index))
                else dot(part.single(), strokeOf(index).first / 2, colors[index])
            }
            smooth[index].lastOrNull()?.last()?.takeIf { it.at == LAST }?.let { dot(it, if (index == 0) 3.75.dp else 3.dp, colors[index]) }
        }
    }
}

/** The numbers at the ends of the axis, and at its middle when that is dead ahead or astern. */
@Composable
private fun Ends(line: WidgetSlot.Line?, axis: GraphAxis, isAcross: Boolean) {
    if (line == null || axis.middle == null && line.text(axis.least) == line.text(axis.most)) return
    val values = listOfNotNull(axis.least, axis.middle, axis.most)
    val said: @Composable (Double) -> Unit = { value ->
        // An angle that has gone on past a full turn reads as what it is.
        val turn = 2 * PI
        val part = line.text(if (line.isAngle && !line.isSided) value - turn * floor(value / turn) else value)
        Sided(part, small * 0.92f, MaterialTheme.colorScheme.onSurfaceVariant) { Small(part.text, size = small * 0.92f) }
    }
    // Across it starts at the left, and up it starts at the bottom.
    if (isAcross) Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween) { (if (axis.isTurned) values.reversed() else values).forEach { said(it) } }
    else Column(Modifier.fillMaxHeight(), Arrangement.SpaceBetween, Alignment.End) { values.reversed().forEach { said(it) } }
}

/** A number with the chevron of its side right against it. */
@Composable
private fun Sided(part: ValuePart, size: Dp, color: Color, number: @Composable () -> Unit) = Row(verticalAlignment = Alignment.CenterVertically) {
    if (part.side == Side.PORT) Icon(painterResource(R.drawable.ic_port), contentDescription = null, Modifier.size(size), tint = color)
    number()
    if (part.side == Side.STARBOARD) Icon(painterResource(R.drawable.ic_starboard), contentDescription = null, Modifier.size(size), tint = color)
}

/** Each line's name and number beside where it ends, moved apart where two lines end together. */
@Composable
private fun Names(slots: List<WidgetSlot>, shape: GraphShape, height: Dp, modifier: Modifier) = Box(modifier.fillMaxHeight()) {
    val whole = small * 2.25f
    val tall = min(whole, height / slots.size)
    val axis = shape.axis
    val tops = slots.indices.map { index ->
        val newest = shape.lines.getOrNull(index)?.lastOrNull()?.lastOrNull() ?: return@map (height - whole) / 2
        val share = ((newest.value - axis.lower) / (axis.upper - axis.lower)).toFloat()
        height - EDGE - (height - EDGE * 2) * share - whole / 2
    }.toMutableList()
    val order = tops.indices.sortedBy { tops[it] }
    var free = 0.dp
    for (index in order) {
        tops[index] = tops[index].coerceAtLeast(free)
        free = tops[index] + tall
    }
    // What was moved past the bottom moves back up, and so does what it then touches.
    var floor = height
    for (index in order.reversed()) {
        tops[index] = tops[index].coerceAtMost(floor - tall)
        floor = tops[index]
    }
    slots.forEachIndexed { index, slot ->
        Column(Modifier.offset(y = tops[index]), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Small(slot.called, size = small * 0.92f)
            Newest(slot)
        }
    }
}

/** A line's newest number, in the color of an alarm zone it is in. */
@Composable
private fun Newest(slot: WidgetSlot) {
    val color = slot.level?.zoneColor ?: MaterialTheme.colorScheme.onSurface
    Sided(slot.number, small, color) {
        Text(slot.number.text, color = color, maxLines = 1, softWrap = false, style = WidgetFont.number(with(LocalDensity.current) { small.toSp() }))
    }
}

/** The lines of a graph besides its first, each as a piece of the line as it is drawn, its name and its newest number. */
@Composable
internal fun GraphKeys(slots: List<WidgetSlot>, hasNames: Boolean) {
    val quiet = MaterialTheme.colorScheme.onSurfaceVariant
    val measurer = rememberTextMeasurer()
    val small = small
    BoxWithConstraints {
        val room = maxWidth
        Column(Modifier.clearAndSetSemantics {}, verticalArrangement = Arrangement.spacedBy(2.dp)) {
            slots.forEachIndexed { index, slot ->
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Canvas(Modifier.size(14.dp, 8.dp)) {
                        val line = Path().apply { moveTo(1.dp.toPx(), center.y); lineTo(13.dp.toPx(), center.y) }
                        drawPath(line, quiet, style = stroke(index + 1))
                    }
                    // A narrow tile has room for the line and its number, and so does a wide one whose name is long.
                    val taken = 22.dp + small * (WidgetFont.widthOf(slot.number.text) + if (slot.number.side != null) 1.0 else 0.0).toFloat()
                    val name = measurer.measure(slot.called, WidgetFont.words, maxLines = 1, softWrap = false).size.width
                    if (hasNames && name <= with(LocalDensity.current) { (room - taken).toPx() }) Small(slot.called)
                    Newest(slot)
                }
            }
        }
    }
}
