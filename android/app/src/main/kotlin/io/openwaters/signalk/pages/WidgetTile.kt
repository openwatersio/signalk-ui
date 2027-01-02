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
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.luminance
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
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import io.openwaters.signalk.LocalPhoto
import io.openwaters.signalk.core.CellSize
import io.openwaters.signalk.core.DashboardPlace
import io.openwaters.signalk.core.WidgetDrawing
import io.openwaters.signalk.icon
import io.openwaters.signalk.label
import kotlin.math.roundToInt

/** Whether what is on a dashboard touches, so nothing has corners of its own, nor a surface except over a photo. */
val LocalTouching = compositionLocalOf { false }

/** What a thing on a dashboard is on. */
@Composable
fun TileSurface(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val isTouching = LocalTouching.current
    Surface(
        modifier, shape = if (isTouching) RectangleShape else MaterialTheme.shapes.large,
        color = if (isTouching && LocalPhoto.current == null) Color.Transparent else MaterialTheme.colorScheme.surfaceContainer,
        content = content,
    )
}

/**
 * Draws each thing on a dashboard where it is on the grid, with half the space between two around it.
 *
 * @param lined the places that have a line around them when things touch. There is one between two, and none at the sides of the screen.
 */
@Composable
fun Board(
    places: List<DashboardPlace>, lined: List<DashboardPlace>, columns: Int, rows: Int, rowHeight: Dp, spacing: Dp, modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val isPhoto = LocalPhoto.current != null
    val outline = MaterialTheme.colorScheme.outlineVariant
    // Fainter over a photo and on a dark page, where the theme's stands out.
    val line = if (isPhoto) Color.White.copy(alpha = 0.14f) else if (MaterialTheme.colorScheme.surface.luminance() < 0.5f) outline.copy(alpha = 0.5f) else outline
    val edges = remember(lined, columns) { edgesOf(lined, columns) }
    val lines = if (spacing > 0.dp) Modifier else Modifier.drawWithContent {
        drawContent()
        val stroke = 1.dp.toPx()
        edges.forEach { (column, row, isUpright) ->
            val from = Offset(edge(column, columns, size.width.toInt(), layoutDirection).toFloat(), (row * rowHeight.toPx()).roundToInt().toFloat())
            val to = if (isUpright) Offset(from.x, ((row + 1) * rowHeight.toPx()).roundToInt().toFloat())
            else Offset(edge(column + 1, columns, size.width.toInt(), layoutDirection).toFloat(), from.y)
            drawLine(line, from, to, stroke)
        }
    }
    Layout(content, modifier.then(lines)) { children, constraints ->
        val inset = (spacing / 2).roundToPx()
        fun down(row: Int) = (row * rowHeight.toPx()).roundToInt()
        fun across(column: Int) = (column * constraints.maxWidth.toFloat() / columns).roundToInt()
        val placed = children.zip(places).map { (child, place) ->
            val width = across(place.column + place.width) - across(place.column) - 2 * inset
            val height = down(place.row + place.height) - down(place.row) - 2 * inset
            val (w, h) = width.coerceAtLeast(0) to height.coerceAtLeast(0)
            // A place can be saved with hundreds of rows, which is taller than Compose can measure.
            child.measure(Constraints.fitPrioritizingWidth(w, w, h, h))
        }
        layout(constraints.maxWidth, down(rows)) {
            placed.zip(places).forEach { (child, place) -> child.placeRelative(across(place.column) + inset, down(place.row) + inset) }
        }
    }
}

private fun edge(column: Int, columns: Int, width: Int, direction: LayoutDirection): Int {
    val across = (column * width.toFloat() / columns).roundToInt()
    return if (direction == LayoutDirection.Rtl) width - across else across
}

/** One side of one cell: to the left of it when upright, and above it otherwise. */
internal data class Edge(val column: Int, val row: Int, val isUpright: Boolean)

internal fun edgesOf(places: List<DashboardPlace>, columns: Int): Set<Edge> = places.flatMap { place ->
    val upright = (place.row until place.row + place.height).flatMap { row ->
        listOf(place.column, place.column + place.width).filter { it in 1 until columns }.map { Edge(it, row, isUpright = true) }
    }
    val level = (place.column until place.column + place.width).flatMap { column ->
        listOf(place.row, place.row + place.height).map { Edge(column, it, isUpright = false) }
    }
    upright + level
}.toSet()

/**
 * A widget on Home: its name with a mark when something in it is in an alarm zone, and its values. A touch opens the first of them.
 *
 * @param onSwitch writes on or off to a path, and comes back when that is done. Missing for someone who may only look.
 */
@Composable
fun WidgetTile(
    drawing: WidgetDrawing, size: CellSize, onValue: (String) -> Unit, modifier: Modifier = Modifier, onSwitch: (suspend (String, Boolean) -> Unit)? = null,
) {
    val quiet = MaterialTheme.colorScheme.onSurfaceVariant
    TileSurface(modifier) {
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
                    if (note == null) WidgetBody(drawing, size, onSwitch)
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
