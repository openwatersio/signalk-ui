package io.openwaters.signalk.pages

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.minimumInteractiveComponentSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableDoubleStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.LineHeightStyle
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.coerceAtLeast
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.min
import androidx.compose.ui.unit.sp
import io.openwaters.signalk.R
import io.openwaters.signalk.core.CellSize
import io.openwaters.signalk.core.Side
import io.openwaters.signalk.core.UrgentLevel
import io.openwaters.signalk.core.WidgetDrawing
import io.openwaters.signalk.core.WidgetPart
import io.openwaters.signalk.core.WidgetSlot
import io.openwaters.signalk.server.ServerError
import io.openwaters.signalk.steady
import io.openwaters.signalk.warning
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.launch
import java.io.IOException
import kotlin.math.cos
import kotlin.math.sin
import kotlin.time.Duration.Companion.seconds

/** The typeface of the widgets, which is the web's. */
internal object WidgetFont {
    private val family = FontFamily(Font(R.font.roboto_flex_medium, FontWeight.Medium), Font(R.font.roboto_flex_semibold, FontWeight.SemiBold))
    // A line is as tall as it says, so that what is above and under a number stays where the web has it.
    private val base = TextStyle(fontFamily = family, lineHeightStyle = LineHeightStyle(LineHeightStyle.Alignment.Center, LineHeightStyle.Trim.None)).steady
    val words = base.copy(fontWeight = FontWeight.Medium, fontSize = 12.sp, lineHeight = 15.sp)

    fun number(size: TextUnit) = base.copy(fontWeight = FontWeight.SemiBold, fontSize = size, lineHeight = size, letterSpacing = (-0.025).em)

    /** Widths are the font's, less the letter spacing. */
    const val DIGIT = 0.54
    /** The room of the chevrons beside a number. */
    const val CHEVRONS = 1.2
    private val WIDTHS = mapOf('.' to 0.28, ',' to 0.28, '-' to 0.32, '%' to 0.9, '°' to 0.35)

    /** How wide a text is drawn, as a share of its size. Anything that isn't listed is about as wide as a digit. */
    fun widthOf(text: String) = text.sumOf { WIDTHS[it] ?: DIGIT }
}

/** How wide a slot's number gets, as a share of its size. */
private val WidgetSlot.room get() = WidgetFont.widthOf(widest) + if (number.isSided) WidgetFont.CHEVRONS else 0.0

private val WidgetPart.Align.alignment
    get() = when (this) {
        WidgetPart.Align.START -> Alignment.CenterStart
        WidgetPart.Align.CENTER -> Alignment.Center
        WidgetPart.Align.END -> Alignment.CenterEnd
    }
private val WidgetPart.Align.horizontal
    get() = when (this) {
        WidgetPart.Align.START -> Alignment.Start
        WidgetPart.Align.CENTER -> Alignment.CenterHorizontally
        WidgetPart.Align.END -> Alignment.End
    }

/** The color of something in an alarm zone, as on the web. The mark says which level it is. */
internal val UrgentLevel.zoneColor: Color
    @Composable get() = if (this < UrgentLevel.ALARM) MaterialTheme.warning else MaterialTheme.colorScheme.error

/** The small text of a widget, which grows with the text size someone chose. */
private val small: Dp @Composable get() = with(LocalDensity.current) { WidgetFont.words.fontSize.toDp() }

private class Known(val slot: WidgetSlot, val align: WidgetPart.Align, val label: String?)

/** The room of the longest, so that all come out one size. Usual ones are sized alike, so a digit more changes nothing. */
private val List<Known>.widest get() = maxOf(WidgetFont.widthOf("-88.8"), maxOfOrNull { it.slot.room } ?: 0.0)

/** What is in a widget: its values, laid out for its size. */
@Composable
fun WidgetBody(drawing: WidgetDrawing, size: CellSize, onSwitch: (suspend (String, Boolean) -> Unit)?) {
    drawing.part?.let { Part(it, drawing, size, onSwitch) }
}

@Composable
private fun Part(part: WidgetPart, drawing: WidgetDrawing, size: CellSize, onSwitch: (suspend (String, Boolean) -> Unit)?) {
    // Another value, or the same one from elsewhere or in another unit, is sized afresh.
    @Composable
    fun drawn(id: String, content: @Composable (WidgetSlot) -> Unit) = drawing.slots[id]?.let { key(it.path, it.source, it.unit) { content(it) } }
    fun known(numbers: List<WidgetPart.Number>) = numbers.mapNotNull { number -> drawing.slots[number.slot]?.let { Known(it, number.align, number.label) } }
    val each: @Composable (WidgetPart) -> Unit = { Part(it, drawing, size, onSwitch) }
    when (part) {
        is WidgetPart.Row -> Shares(part.parts, isRow = true, each)
        is WidgetPart.Column -> Shares(part.parts, isRow = false, each)
        is WidgetPart.Value -> drawn(part.slot) { slot ->
            val whole = part.of?.let(drawing.slots::get)
            // The whole says the unit of both, unless they differ.
            val note = listOfNotNull(part.label, slot.unit.takeIf { whole == null || whole.unit != slot.unit }, whole?.let { "of ${it.said}" })
            Stacked(slot, note.joinToString(" "), held(slot.room), whole?.level)
        }
        is WidgetPart.Inline -> drawn(part.slot) { slot ->
            val needed = held(slot.room)
            BoxWithConstraints(Modifier.fillMaxSize(), part.align.alignment) {
                Inline(slot, min(maxWidth * (if (slot.unit == null) 0.88f else 0.72f) / maxOf(needed, 4 * WidgetFont.DIGIT).toFloat(), maxHeight * 0.72f))
            }
        }
        is WidgetPart.Readings -> known(part.numbers).let { Readings(it, part.columns, held(it.widest)) }
        is WidgetPart.Equals -> known(part.numbers).let { numbers ->
            val widest = held(numbers.widest)
            Cells(part.columns, 16.dp, 8.dp) {
                numbers.forEach { Stacked(it.slot, listOfNotNull(it.label, it.slot.unit).joinToString(" "), widest) }
            }
        }
        is WidgetPart.Bar -> drawn(part.slot) { Bar(it) }
        is WidgetPart.Tower -> drawn(part.slot) { Tower(it) }
        is WidgetPart.Gauge -> drawn(part.slot) { Gauge(it, isSmall = size == CellSize.SMALL) }
        // What was asked of one path, or seen of it, says nothing about another.
        is WidgetPart.Control -> drawn(part.slot) { Control(it, size, onSwitch) }
        is WidgetPart.Portion -> Portion(part.slot?.let(drawing.slots::get), part.of?.let(drawing.slots::get), part.label, part.align)
    }
}

/** Shares the room of a row or a column between its parts, as each says. One that says nothing takes what it needs. */
@Composable
private fun Shares(parts: List<WidgetPart>, isRow: Boolean, each: @Composable (WidgetPart) -> Unit) =
    Layout({ parts.forEach { Box(propagateMinConstraints = true) { each(it) } } }, Modifier.fillMaxSize()) { children, constraints ->
        val gap = 8.dp.roundToPx()
        val across = if (isRow) constraints.maxHeight else constraints.maxWidth
        val along = if (isRow) constraints.maxWidth else constraints.maxHeight
        fun box(from: Int, to: Int) =
            if (isRow) Constraints(from, to, across, across) else Constraints(across, across, from, to)
        val needs = children.zip(parts).map { (child, part) -> if (part.grow == 0f) child.measure(box(0, along)) else null }
        // The gaps between the rows of a list are on top of its share.
        val extras = parts.map { if (it is WidgetPart.Readings) it.gaps * gap else 0 }
        val room = (along - extras.sum() - needs.sumOf { (if (isRow) it?.width else it?.height) ?: 0 } - gap * (children.size - 1)).coerceAtLeast(0)
        val total = parts.sumOf { it.grow.toDouble() }
        val placed = children.indices.map { at ->
            needs[at] ?: (extras[at] + (room * parts[at].grow / total).toInt()).let { children[at].measure(box(it, it)) }
        }
        layout(constraints.maxWidth, constraints.maxHeight) {
            var at = 0
            placed.forEach {
                if (isRow) it.placeRelative(at, 0) else it.placeRelative(0, at)
                at += (if (isRow) it.width else it.height) + gap
            }
        }
    }

/**
 * The room to size a number for: its own, or that of a longer one it was within the last half minute. A number that hovers where it
 * gains a digit then stays one size.
 */
@Composable
private fun held(room: Double): Double {
    var held by remember { mutableDoubleStateOf(room) }
    // The longest it was since the hold began, which is held in its turn.
    var longest by remember { mutableDoubleStateOf(room) }
    LaunchedEffect(room) {
        held = maxOf(held, room)
        longest = maxOf(longest, room)
    }
    LaunchedEffect(room < held, held) {
        if (room >= held) return@LaunchedEffect
        longest = room
        delay(30.seconds)
        held = longest
    }
    return maxOf(room, held)
}

/** Equal cells in rows, each filled. [extra] is how much wider each column is than its equal part, for the word in it. */
@Composable
private fun Cells(columns: Int, across: Dp, down: Dp, extra: List<Dp> = emptyList(), content: @Composable () -> Unit) =
    Layout(content, Modifier.fillMaxSize()) { children, constraints ->
        val rows = ((children.size + columns - 1) / columns).coerceAtLeast(1)
        val (gap, rowGap) = across.roundToPx() to down.roundToPx()
        val extras = List(columns) { extra.getOrNull(it)?.roundToPx() ?: 0 }
        val width = ((constraints.maxWidth - extras.sum() - gap * (columns - 1)) / columns).coerceAtLeast(0)
        val height = ((constraints.maxHeight - rowGap * (rows - 1)) / rows).coerceAtLeast(0)
        val placed = children.mapIndexed { index, child -> child.measure(Constraints.fixed(width + extras[index % columns], height)) }
        layout(constraints.maxWidth, constraints.maxHeight) {
            placed.forEachIndexed { index, child ->
                val column = index % columns
                child.placeRelative(extras.take(column).sum() + column * (width + gap), index / columns * (height + rowGap))
            }
        }
    }

/** A number in the widgets' typeface, with the chevron of the side it is on. */
@Composable
private fun Figure(slot: WidgetSlot, size: Dp, modifier: Modifier = Modifier) {
    val color = slot.level?.zoneColor ?: LocalContentColor.current
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        val isSided = slot.number.isSided
        if (isSided) Chevron(R.drawable.ic_port, slot.number.side == Side.PORT, size, color)
        // Its size comes from the tile, which has grown with the text already.
        Text(
            // Its box is as tall as its digits' size, without the room the typeface adds around them.
            slot.number.text, Modifier.alignByBaseline().height(size).wrapContentHeight(unbounded = true), color = color, maxLines = 1, softWrap = false, overflow = TextOverflow.Visible,
            style = WidgetFont.number(with(LocalDensity.current) { size.toSp() }),
        )
        if (isSided) Chevron(R.drawable.ic_starboard, slot.number.side == Side.STARBOARD, size, color)
    }
}

/** Both sides keep their room, so the number stays put when it changes sides. The icon has empty room around it. */
@Composable
private fun Chevron(icon: Int, isShown: Boolean, size: Dp, color: Color) = Icon(
    painterResource(icon), contentDescription = null,
    Modifier.size(size * WidgetFont.CHEVRONS.toFloat() / 2).scale(1.5f).alpha(if (isShown) 1f else 0f), tint = color,
)

@Composable
private fun Small(text: String, modifier: Modifier = Modifier, level: UrgentLevel? = null, size: Dp? = null) = Text(
    text, modifier, color = level?.zoneColor ?: MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, softWrap = false,
    overflow = TextOverflow.Ellipsis,
    style = if (size == null) WidgetFont.words else with(LocalDensity.current) { WidgetFont.words.copy(fontSize = size.toSp(), lineHeight = size.toSp()) },
)

/** A number with its unit after it. */
@Composable
private fun Inline(slot: WidgetSlot, size: Dp) = Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
    Figure(slot, size, Modifier.alignByBaseline())
    slot.unit?.let { Small(it, Modifier.alignByBaseline()) }
}

/** A number with its unit under it, as large as fits its box. */
@Composable
private fun Stacked(slot: WidgetSlot, note: String, needed: Double, noteLevel: UrgentLevel? = null) =
    BoxWithConstraints(Modifier.fillMaxSize(), Alignment.Center) {
        val size = min(maxWidth / maxOf(needed, 4 * WidgetFont.DIGIT).toFloat(), maxHeight * 0.64f)
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(maxHeight * 0.05f)) {
            Figure(slot, size)
            // Kept even when empty, so the number sits at the same height in every tile.
            Box(Modifier.height(small * 4 / 3).wrapContentHeight(unbounded = true)) { Small(note, level = noteLevel) }
        }
    }

/** Several values that matter alike, each with its word when it has one, in numbers of one size. */
@Composable
private fun Readings(numbers: List<Known>, columns: Int, widest: Double) = BoxWithConstraints(Modifier.fillMaxSize()) {
    val small = small
    val line = small * 14 / 12
    // About how wide a word or a unit is, with the gap beside it.
    fun widthOf(text: String?, gap: Dp) = if (text.isNullOrEmpty()) 0.dp else small * (text.length * WidgetFont.DIGIT).toFloat() + gap
    val words = (0 until columns).map { column -> numbers.filterIndexed { index, _ -> index % columns == column }.maxOfOrNull { widthOf(it.label, 8.dp) } ?: 0.dp }
    val unit = numbers.maxOfOrNull { widthOf(it.slot.unit, 4.dp) } ?: 0.dp
    val taken = words.fold(20.dp * (columns - 1), Dp::plus)
    // With too little room for a word beside a number that can be read, the word goes under it.
    val isUnder = words.any { it > 0.dp } && maxWidth < taken + (unit + line * widest.toFloat()) * columns
    Cells(columns, if (isUnder) 8.dp else 20.dp, if (isUnder) 4.dp else 8.dp, if (isUnder) emptyList() else words) {
        numbers.forEachIndexed { index, number ->
            BoxWithConstraints(contentAlignment = number.align.alignment) {
                val (wide, tall) = maxWidth to maxHeight
                if (isUnder) Column(horizontalAlignment = number.align.horizontal) {
                    Figure(number.slot, min(min(wide / widest.toFloat(), tall - line), small * 2).coerceAtLeast(1.dp))
                    Box(Modifier.height(line).wrapContentHeight(unbounded = true)) { Small(listOfNotNull(number.label, number.slot.unit).joinToString(" ")) }
                } else Row {
                    number.label?.let {
                        Small(it, Modifier.alignByBaseline())
                        Spacer(Modifier.weight(1f))
                    }
                    val size = min((wide - words[index % columns] - unit) / widest.toFloat(), tall * 0.72f).coerceAtLeast(1.dp)
                    Figure(number.slot, size, Modifier.alignByBaseline())
                    number.slot.unit?.let { Small(it, Modifier.padding(start = 4.dp).alignByBaseline()) }
                }
            }
        }
    }
}

/** The color a level is drawn in. */
private val WidgetSlot.fill: Color @Composable get() = level?.zoneColor ?: MaterialTheme.colorScheme.primary
/** What a level is drawn on. */
private val track: Color @Composable get() = MaterialTheme.colorScheme.surfaceContainerHighest

/** A level that lies down, with where the alarm zones are under it. */
@Composable
private fun Bar(slot: WidgetSlot) {
    if (slot.ends == null) return
    Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(4.dp)) {
        Box(Modifier.fillMaxWidth().height(12.dp).clip(CircleShape).background(track)) {
            Box(Modifier.fillMaxWidth((slot.share ?: 0.0).toFloat()).fillMaxHeight().background(slot.fill, CircleShape))
        }
        if (slot.bands.isNotEmpty()) BoxWithConstraints(Modifier.fillMaxWidth().height(4.dp)) {
            slot.bands.forEach {
                Box(Modifier.offset(x = maxWidth * it.from.toFloat()).width(maxWidth * (it.to - it.from).toFloat()).fillMaxHeight().background(it.level.zoneColor, CircleShape))
            }
        }
    }
}

/** A level that stands up. */
@Composable
private fun Tower(slot: WidgetSlot) = Box(Modifier.fillMaxSize(), Alignment.Center) {
    if (slot.ends != null) Box(Modifier.fillMaxWidth(1 / 3f).fillMaxHeight().clip(CircleShape).background(track), Alignment.BottomCenter) {
        Box(Modifier.fillMaxWidth().fillMaxHeight((slot.share ?: 0.0).toFloat()).background(slot.fill, CircleShape))
    }
}

/** A value on a dial, with its alarm zones around it. */
@Composable
private fun Gauge(slot: WidgetSlot, isSmall: Boolean) {
    val needed = held(slot.room)
    BoxWithConstraints(Modifier.fillMaxSize(), Alignment.Center) {
        val dial = slot.dial
        val tall = if (dial.isAngle) 100f else 92f
        val unit = min(maxWidth / 100, maxHeight / tall)
        val down = unit * (50 - tall / 2)
        val fits = min(
            maxWidth * (if (dial.isAngle) 0.6f else 0.46f) / maxOf(needed, 4 * WidgetFont.DIGIT).toFloat(), maxHeight * if (isSmall) 0.3f else 0.26f,
        )
        val short = min(maxWidth, maxHeight)
        // A long number in the smallest tile comes closer to the dial instead of being too small to read.
        val size = maxOf(min(small, maxWidth / needed.toFloat()), min(fits, short * 0.6f / needed.toFloat()))
        val bands = slot.bands.map { it to it.level.zoneColor }
        val (track, fill, tile) = Triple(track, slot.fill, MaterialTheme.colorScheme.surfaceContainer)
        Canvas(Modifier.fillMaxSize()) {
            val u = unit.toPx()
            val center = Offset(this.size.width / 2, this.size.height / 2 + down.toPx())
            fun arc(color: Color, radius: Float, from: Double, to: Double, width: Float, cap: StrokeCap) = drawArc(
                color, (dial.start + dial.sweep * from - 90).toFloat(), (dial.sweep * (to - from)).toFloat(), useCenter = false,
                center - Offset(radius * u, radius * u), Size(2 * radius * u, 2 * radius * u), style = Stroke(width * u, cap = cap),
            )
            arc(track, 40f, 0.0, 1.0, 7f, StrokeCap.Round)
            bands.forEach { (band, color) -> arc(color, 47f, band.from, band.to, 2f, StrokeCap.Butt) }
            val share = slot.share ?: return@Canvas
            if (!dial.isAngle) {
                if (share > 0) arc(fill, 40f, 0.0, share, 7f, StrokeCap.Round)
                return@Canvas
            }
            val angle = Math.toRadians(dial.start + dial.sweep * share - 90)
            val at = center + Offset((40 * u * cos(angle)).toFloat(), (40 * u * sin(angle)).toFloat())
            drawCircle(tile, 7.25f * u, at)
            drawCircle(fill, 4.75f * u, at)
        }
        // Left out where the dial is too small for them to be read.
        slot.ends?.takeIf { !dial.isAngle && short > 104.dp }?.let { (lower, upper) ->
            Small(lower, Modifier.offset(-unit * 28, down + unit * 37.5f), size = unit * 7)
            Small(upper, Modifier.offset(unit * 28, down + unit * 37.5f), size = unit * 7)
        }
        Column(
            Modifier.padding(top = if (dial.isAngle) 0.dp else maxHeight * 0.07f),
            horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(maxHeight * 0.03f),
        ) {
            Figure(slot, size)
            if (slot.unit != null || !dial.isAngle) Box(Modifier.height(small).wrapContentHeight(unbounded = true)) { Small(slot.unit.orEmpty()) }
        }
    }
}

/** How long a write that worked waits for the boat to report it. */
private val REPORT_WAIT = 3.seconds

/**
 * A switch that sets a value on the boat, with the word for how it stands. A touch moves it at once, drawn fainter until the boat
 * reports what was asked for, and it goes back when the write fails or the boat never says so.
 */
@Composable
private fun Control(slot: WidgetSlot, size: CellSize, onSwitch: (suspend (String, Boolean) -> Unit)?) {
    // What was asked for. The boat reporting it is the answer, and nothing else is.
    var asked by remember { mutableStateOf<Boolean?>(null) }
    var failure by remember { mutableStateOf<String?>(null) }
    var going by remember { mutableStateOf<Job?>(null) }
    val scope = rememberCoroutineScope()
    // What a value last was is no report of it.
    val isWaiting = asked != null && (slot.isStale || asked != slot.isOn)
    LaunchedEffect(isWaiting) { if (!isWaiting) asked = null }
    val isUsable = onSwitch != null && slot.canSwitch
    val word = asked?.let { if (it) "On" else "Off" } ?: if (slot.isStale) "Not heard lately" else slot.number.text
    fun ask(isOn: Boolean) {
        if (!isUsable || isWaiting) return
        asked = isOn
        // One before it that is still going has been reported, and has nothing more to say.
        going?.cancel()
        going = scope.launch {
            try {
                onSwitch(slot.path, isOn)
                // The report is on its way. Something that never reports isn't waited on for good.
                delay(REPORT_WAIT)
            } catch (error: IOException) {
                // A call that is cut off fails as well.
                ensureActive()
                failure = if (error is ServerError) error.message.orEmpty() else "Can’t reach Signal K."
            }
            asked = null
        }
    }
    // The words are longer than the one they stand in for.
    val isLong = asked == null && slot.isStale
    val text = when (size) {
        CellSize.SMALL -> if (isLong) 14 else 18
        CellSize.WIDE -> if (isLong) 18 else 30
        else -> if (isLong) 20 else 30
    }.sp
    val said: @Composable (Modifier) -> Unit = {
        Text(
            word, it.clearAndSetSemantics {}.alpha(if (isWaiting) 0.55f else 1f), maxLines = 2, overflow = TextOverflow.Ellipsis,
            style = WidgetFont.number(text).copy(lineHeight = 1.1.em),
        )
    }
    val control = @Composable {
        // One that can't be moved still keeps its touches from the tile, which opens the value.
        Box(Modifier.pointerInput(Unit) { detectTapGestures {} }.alpha(if (isWaiting) 0.6f else if (isUsable) 1f else 0.5f)) {
            val words = Modifier.semantics {
                contentDescription = slot.name
                // As the boat reports it, whatever was asked.
                stateDescription = if (slot.isStale) "Not heard lately" else slot.number.text
            }
            val shown = asked ?: slot.isOn
            if (shown != null) Switch(shown, ::ask, words, enabled = isUsable)
            // Neither on nor off, which the system's switch can't show.
            else Box(words.minimumInteractiveComponentSize().size(52.dp, 32.dp).clip(CircleShape).background(track).clickable(isUsable, role = Role.Switch) { ask(false) }, Alignment.Center) {
                Box(Modifier.size(20.dp).background(MaterialTheme.colorScheme.outline, CircleShape))
            }
        }
    }
    if (size == CellSize.WIDE) Row(Modifier.fillMaxSize(), Arrangement.spacedBy(8.dp), Alignment.CenterVertically) {
        said(Modifier.weight(1f))
        control()
    } else Column(
        // The switch has room for a finger above and under it, which goes into the gap and the tile's edge.
        Modifier.fillMaxSize().offset(y = 8.dp), Arrangement.Bottom,
    ) {
        said(Modifier)
        control()
    }
    failure?.let {
        AlertDialog(
            onDismissRequest = { failure = null }, title = { Text("Couldn’t change it") }, text = if (it.isEmpty()) null else ({ Text(it) }),
            confirmButton = { TextButton({ failure = null }) { Text("Close") } },
        )
    }
}

/** How much there is of a whole, as small text on one line: "124 L of 200 L", or as much of that as fits. */
@Composable
private fun Portion(slot: WidgetSlot?, whole: WidgetSlot?, label: String?, align: WidgetPart.Align) = BoxWithConstraints(Modifier.fillMaxWidth(), align.alignment) {
    // A little of the tile's edge on both sides, so that "124 of 200 L" fits in one column.
    val room = maxWidth + if (align == WidgetPart.Align.CENTER) 6.dp else 0.dp
    val measurer = rememberTextMeasurer()
    val wide = with(LocalDensity.current) { room.toPx() }
    val ofWhole = whole?.let { "of ${it.said}" }
    val wordings = when {
        slot == null -> listOfNotNull(whole?.let { listOfNotNull(label, it.said).joinToString(" ") }, ofWhole)
        whole == null -> listOfNotNull(label?.let { "$it ${slot.said}" }, slot.said)
        else -> {
            val isWholeWorse = whole.level != null && (slot.level?.let { it < whole.level!! } ?: true)
            listOfNotNull(
                label?.let { "$it ${slot.said} $ofWhole" }, "${slot.said} $ofWhole",
                "${slot.number.text} $ofWhole".takeIf { slot.unit == whole.unit }, if (isWholeWorse) ofWhole else slot.said,
            )
        }
    }
    val text = wordings.find { measurer.measure(it, WidgetFont.words, maxLines = 1, softWrap = false).size.width <= wide } ?: wordings.lastOrNull() ?: return@BoxWithConstraints
    Box(if (align == WidgetPart.Align.CENTER) Modifier.requiredWidth(room) else Modifier, align.alignment) {
        Small(text, level = listOfNotNull(slot?.level, whole?.level).maxOrNull())
    }
}
