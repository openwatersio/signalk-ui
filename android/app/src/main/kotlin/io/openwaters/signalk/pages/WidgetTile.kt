package io.openwaters.signalk.pages

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.coerceAtLeast
import androidx.compose.ui.unit.coerceAtMost
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import io.openwaters.signalk.R
import io.openwaters.signalk.core.BoatData
import io.openwaters.signalk.core.CellSize
import io.openwaters.signalk.core.Side
import io.openwaters.signalk.core.UrgentLevel
import io.openwaters.signalk.core.WidgetReading
import io.openwaters.signalk.core.placesOf
import io.openwaters.signalk.icon
import io.openwaters.signalk.label
import io.openwaters.signalk.steady
import io.openwaters.signalk.warning

/** Places what is on Home in columns, in order. A later thing moves up into a gap it fits, as on the web. */
@Composable
fun HomeGrid(sizes: List<CellSize>, columns: Int, rowHeight: Dp, spacing: Dp, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val places = placesOf(sizes, columns)
    Layout(content, modifier) { children, constraints ->
        val gap = spacing.roundToPx()
        val row = rowHeight.roundToPx()
        val width = (constraints.maxWidth - (columns - 1) * gap) / columns
        fun length(count: Int, cell: Int) = count * (cell + gap) - gap
        val placed = children.zip(sizes).map { (child, size) ->
            child.measure(Constraints.fixed(length(minOf(size.columns, columns), width), length(size.rows, row)))
        }
        val bottom = places.zip(sizes).maxOfOrNull { (cell, size) -> cell.row + size.rows } ?: 0
        layout(constraints.maxWidth, length(bottom, row).coerceAtLeast(0)) {
            placed.zip(places).forEach { (child, cell) -> child.placeRelative(cell.column * (width + gap), cell.row * (row + gap)) }
        }
    }
}

/** The typeface of the widgets, which is narrow, so that a number is large in a small tile. It is the web's. */
private val BARLOW = FontFamily(Font(R.font.barlow_medium, FontWeight.Medium), Font(R.font.barlow_semibold, FontWeight.SemiBold))
private val SMALL = TextStyle(fontFamily = BARLOW, fontWeight = FontWeight.Medium, fontSize = 13.sp, lineHeight = 16.sp)

/** A widget on Home: its name, one number, and a mark when that number is in an alarm zone. */
@Composable
fun WidgetTile(reading: WidgetReading, size: CellSize, onValue: (String) -> Unit, modifier: Modifier = Modifier) {
    val quiet = MaterialTheme.colorScheme.onSurfaceVariant
    val spoken = spokenOf(reading)
    Surface(modifier, shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.surfaceContainer) {
        val opens = reading.opens
        Box(if (opens == null) Modifier else Modifier.clickable(role = Role.Button) { onValue(opens) }) {
            Column(
                // What the boat stopped hearing no longer reads as now.
                Modifier.fillMaxSize().padding(10.dp).alpha(if (reading.isStale) 0.55f else 1f).clearAndSetSemantics { contentDescription = spoken },
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Name(reading, size.rows, quiet, Modifier.weight(1f))
                    reading.level?.let { Icon(painterResource(it.icon), contentDescription = null, Modifier.size(16.dp), tint = it.zoneColor) }
                }
                val note = reading.note
                if (note == null) Figure(reading, quiet, Modifier.weight(1f))
                else Box(Modifier.weight(1f).fillMaxWidth(), Alignment.Center) {
                    Text(note, style = SMALL.copy(fontSize = 12.sp, lineHeight = 14.sp), color = quiet, textAlign = TextAlign.Center, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}

/** The color of a number in an alarm zone, as on the web. The mark says which level it is. */
private val UrgentLevel.zoneColor: Color
    @Composable get() = if (this < UrgentLevel.ALARM) MaterialTheme.warning else MaterialTheme.colorScheme.error

private fun spokenOf(reading: WidgetReading): String {
    val value = reading.note ?: listOfNotNull(
        reading.word, if (reading.hasValue) BoatData.text(listOf(reading.number)) else "No value", reading.unit.takeIf { reading.hasValue },
    ).joinToString(" ")
    val level = reading.level?.label
    return listOfNotNull(reading.title, value, level, reading.message.takeIf { level != null }, "Not heard lately".takeIf { reading.isStale }).joinToString()
}

/** The smallest a name gets before it is cut short, as a share of its size. */
private const val SMALLEST = 0.75f

/** The whole name where it fits on a line, and its short one where it doesn't. A tall tile has room for a second line. */
@Composable
private fun Name(reading: WidgetReading, rows: Int, color: Color, modifier: Modifier) = BoxWithConstraints(modifier) {
    val measurer = rememberTextMeasurer()
    fun widthOf(text: String) = measurer.measure(text, SMALL, maxLines = 1, softWrap = false).size.width
    val short = reading.short ?: reading.title
    val isWhole = when (reading.called) {
        WidgetReading.Called.FULL -> true
        WidgetReading.Called.SHORT -> false
        null -> widthOf(reading.title) <= constraints.maxWidth
    }
    val text = if (isWhole) reading.title else short
    val lines = if (reading.called == WidgetReading.Called.FULL) 2 else rows
    val scale = if (lines > 1) 1f else (constraints.maxWidth / widthOf(text).coerceAtLeast(1).toFloat()).coerceIn(SMALLEST, 1f)
    Text(text, style = SMALL.copy(fontSize = SMALL.fontSize * scale), color = color, maxLines = lines, overflow = TextOverflow.Ellipsis)
}

private const val DIGIT = 0.57f
private const val CHEVRON = 0.6f
/** The icon has empty room around it. */
private const val CHEVRON_SCALE = 1.5f
private val WIDTHS = mapOf('.' to 0.25f, ',' to 0.25f, ':' to 0.25f, '-' to 0.38f, '%' to 0.81f, '°' to 0.35f)

/** The number, as large as its tile allows, with its unit under it. */
@Composable
private fun Figure(reading: WidgetReading, quiet: Color, modifier: Modifier) = BoxWithConstraints(modifier.fillMaxWidth(), Alignment.Center) {
    val number = reading.number
    // As a share of its size. Up to four digits it is sized alike, so a speed passing 10 stays as it was.
    val across = number.text.map { WIDTHS[it] ?: DIGIT }.sum() + if (number.isSided) 2 * CHEVRON else 0f
    // The line under the number keeps its room when it is empty, so that numbers sit at one height in a row of tiles.
    val line = with(LocalDensity.current) { SMALL.lineHeight.toDp() }
    val size = minOf(maxWidth / maxOf(across, 4 * DIGIT), (maxHeight - line) * 0.9f).coerceAtMost(72.dp).coerceAtLeast(8.dp)
    val color = reading.level?.zoneColor ?: LocalContentColor.current
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Row(Modifier.height(size), verticalAlignment = Alignment.CenterVertically) {
            // Both sides keep their room, so the number stays put when it changes sides.
            if (number.isSided) Chevron(R.drawable.ic_port, number.side == Side.PORT, size, color)
            // Its size comes from the tile, which has grown with the text already.
            val text = with(LocalDensity.current) { size.toSp() }
            Text(
                // Its digits have no tails, and the room left for those would bring them down onto the unit.
                number.text, Modifier.offset(y = -size * 0.08f), color = color, maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis,
                style = TextStyle(fontFamily = BARLOW, fontWeight = FontWeight.SemiBold, fontSize = text, lineHeight = text).steady,
            )
            if (number.isSided) Chevron(R.drawable.ic_starboard, number.side == Side.STARBOARD, size, color)
        }
        Box(Modifier.height(line)) {
            Text(listOfNotNull(reading.word, reading.unit).joinToString(" "), style = SMALL, color = quiet, maxLines = 1)
        }
    }
}

@Composable
private fun Chevron(icon: Int, isShown: Boolean, size: Dp, color: Color) =
    Icon(painterResource(icon), contentDescription = null, Modifier.size(size * CHEVRON).offset(y = -size * 0.08f).scale(CHEVRON_SCALE).alpha(if (isShown) 1f else 0f), tint = color)
