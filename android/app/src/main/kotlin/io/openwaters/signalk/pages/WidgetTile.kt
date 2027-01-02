package io.openwaters.signalk.pages

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.requiredSize
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import io.openwaters.signalk.core.CellSize
import io.openwaters.signalk.core.WidgetDrawing
import io.openwaters.signalk.core.placesOf
import io.openwaters.signalk.icon
import io.openwaters.signalk.label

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

/**
 * A widget on Home: its name with a mark when something in it is in an alarm zone, and its values. A touch opens the first of them.
 *
 * @param onSwitch writes on or off to a path, and comes back when that is done. Missing for someone who may only look.
 * @param past where a graph finds what its lines were. Without one it has only what they are now.
 */
@Composable
fun WidgetTile(
    drawing: WidgetDrawing, size: CellSize, onValue: (String) -> Unit, modifier: Modifier = Modifier, onSwitch: (suspend (String, Boolean) -> Unit)? = null,
    past: Past? = null,
) {
    val quiet = MaterialTheme.colorScheme.onSurfaceVariant
    Surface(modifier, shape = MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.surfaceContainer) {
        val opens = drawing.opens
        // A control in it has words of its own, which a screen reader finds inside the tile.
        val said = listOfNotNull(drawing.title, drawing.note ?: drawing.spoken, drawing.level?.label, drawing.message).filter { it.isNotEmpty() }.joinToString()
        val words = if (drawing.hasControl) Modifier.semantics { contentDescription = drawing.title } else Modifier.clearAndSetSemantics { contentDescription = said }
        Box(if (opens == null) Modifier else Modifier.clickable(role = Role.Button) { onValue(opens) }) {
            Column(
                // What the boat stopped hearing no longer reads as now.
                words.fillMaxSize().padding(10.dp).alpha(if (drawing.isStale) 0.55f else 1f), verticalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Name(drawing, quiet, Modifier.weight(1f))
                    drawing.level?.let { Icon(painterResource(it.icon), contentDescription = null, Modifier.size(15.dp).requiredSize(18.dp), tint = it.zoneColor) }
                }
                Box(Modifier.weight(1f).fillMaxWidth(), Alignment.Center) {
                    val note = drawing.note
                    if (note == null) WidgetBody(drawing, size, onSwitch, past)
                    else Text(note, style = WidgetFont.words, color = quiet, textAlign = TextAlign.Center, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}

/** The whole name where it fits on a line, and its short one where it doesn't. */
@Composable
private fun Name(drawing: WidgetDrawing, color: Color, modifier: Modifier) = BoxWithConstraints(modifier.clearAndSetSemantics {}) {
    val measurer = rememberTextMeasurer()
    val isWhole = when (drawing.called) {
        WidgetDrawing.Called.FULL -> true
        WidgetDrawing.Called.SHORT -> false
        null -> measurer.measure(drawing.title, WidgetFont.words, maxLines = 1, softWrap = false).size.width <= constraints.maxWidth
    }
    Text(
        if (isWhole) drawing.title else drawing.short ?: drawing.title, style = WidgetFont.words, color = color,
        maxLines = if (drawing.called == WidgetDrawing.Called.FULL) 2 else 1, overflow = TextOverflow.Ellipsis,
    )
}
