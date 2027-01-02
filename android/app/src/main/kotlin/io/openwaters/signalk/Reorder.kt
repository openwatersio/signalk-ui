package io.openwaters.signalk

import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.zIndex
import kotlin.math.abs

/**
 * Rows of a column that someone puts in order, by dragging one past the others or from its handle's menu.
 *
 * @param gap the space between two rows.
 * @param order the rows as they are at that moment. A drag can pass several rows before the page is drawn again.
 * @param move moves a row one place up, which is -1, or down.
 */
class RowOrder<K : Any> internal constructor(private val gap: Float, private val order: () -> List<K>, private val move: (K, Int) -> Unit) {
    private val heights = mutableMapOf<K, Int>()

    /** The row someone has hold of. */
    var dragged by mutableStateOf<K?>(null)
        private set

    /** How far the finger has the dragged row from its place in the list. */
    private var offset by mutableFloatStateOf(0f)

    /** The ways a row can go from where it is, by what the app calls them. */
    fun moves(row: K): List<Pair<String, () -> Unit>> {
        val rows = order()
        val index = rows.indexOf(row)
        return listOfNotNull(
            if (index > 0) "Move up" to { move(row, -1) } else null,
            if (index in 0 until rows.lastIndex) "Move down" to { move(row, 1) } else null,
        )
    }

    /** For the row itself: it follows the finger, above the rows it passes. */
    fun Modifier.movedAs(row: K): Modifier = zIndex(if (dragged == row) 1f else 0f).onSizeChanged { heights[row] = it.height }
        .graphicsLayer { translationY = if (dragged == row) offset else 0f }

    /** For the row's handle: dragging it moves the row. */
    fun Modifier.moving(row: K, enabled: Boolean = true): Modifier = if (!enabled) this else pointerInput(row) {
        detectVerticalDragGestures(onDragStart = { dragged = row; offset = 0f }, onDragEnd = { dragged = null }, onDragCancel = { dragged = null }) { touch, distance ->
            touch.consume()
            drag(row, distance)
        }
    }

    /** Lets go of a row whose handle is gone or was turned off with the finger still on it. */
    internal fun release(row: K) {
        if (dragged == row) dragged = null
    }

    private fun drag(row: K, distance: Float) {
        if (dragged != row) return
        offset += distance
        while (true) {
            val by = if (offset > 0) 1 else -1
            val rows = order()
            val height = rows.getOrNull(rows.indexOf(row) + by)?.let(heights::get) ?: return
            if (abs(offset) <= gap + height / 2f) return
            move(row, by)
            offset -= by * (height + gap)
        }
    }
}

@Composable
fun <K : Any> rememberRowOrder(order: () -> List<K>, gap: Dp = ListItemDefaults.SegmentedGap, move: (K, Int) -> Unit): RowOrder<K> {
    val latest by rememberUpdatedState(order)
    val moves by rememberUpdatedState(move)
    val space = with(LocalDensity.current) { gap.toPx() }
    return remember(space) { RowOrder(space, { latest() }) { row, by -> moves(row, by) } }
}

/**
 * Moves a row by dragging it, or from a menu for someone who can't.
 *
 * @param label what a screen reader calls it. Without one it passes the handle by, for a row that has the moves as its own actions.
 */
@Composable
fun <K : Any> MoveHandle(order: RowOrder<K>, row: K, label: String? = null, enabled: Boolean = true) = Box {
    var isOpen by remember { mutableStateOf(false) }
    DisposableEffect(order, row, enabled) { onDispose { order.release(row) } }
    val button = @Composable { IconButton({ isOpen = true }, with(order) { Modifier.moving(row, enabled) }, enabled = enabled) { RowIcon(R.drawable.ic_drag_handle, label) } }
    if (label == null) Box(Modifier.clearAndSetSemantics {}) { button() } else button()
    // A menu that was open when the handle went off, as for a save, would still move the row.
    LaunchedEffect(enabled) { if (!enabled) isOpen = false }
    DropdownMenu(isOpen && enabled, { isOpen = false }) {
        for ((words, move) in order.moves(row)) DropdownMenuItem({ Text(words) }, { isOpen = false; move() })
    }
}
