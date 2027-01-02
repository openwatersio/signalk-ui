package io.openwaters.signalk

import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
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
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.zIndex
import kotlin.math.abs

/** Rows that are put in order by their handles, each known by a key. */
class Reordering internal constructor(private val gap: Float, private val keys: () -> List<String>, private val onMove: (String, Int) -> Unit) {
    private val heights = mutableMapOf<String, Int>()
    private var dragged by mutableStateOf<String?>(null)
    /** How far the finger has the dragged row from its place in the list. */
    private var offset by mutableFloatStateOf(0f)

    fun isDragged(key: String) = dragged == key

    /** The ways a row can go, for its menu and for a screen reader. */
    private fun moves(key: String) = keys().let { all ->
        listOfNotNull(
            if (all.first() != key) "Move up" to { onMove(key, -1) } else null,
            if (all.last() != key) "Move down" to { onMove(key, 1) } else null,
        )
    }

    /** Goes on the row itself, which a screen reader reads as one. */
    fun row(key: String): Modifier = Modifier.zIndex(if (isDragged(key)) 1f else 0f).onSizeChanged { heights[key] = it.height }
        .graphicsLayer { translationY = if (isDragged(key)) offset else 0f }
        .semantics { customActions = moves(key).map { (label, move) -> CustomAccessibilityAction(label) { move(); true } } }

    /** Moves a row by dragging it, or from a menu for someone who can't. A screen reader has the row's own actions, so it passes this by. */
    @Composable
    fun Handle(key: String) = Box {
        var isOpen by remember { mutableStateOf(false) }
        Box(Modifier.clearAndSetSemantics {}) {
            IconButton({ isOpen = true }, Modifier.pointerInput(key, this@Reordering) {
                detectVerticalDragGestures(
                    onDragStart = { dragged = key; offset = 0f }, onDragEnd = { dragged = null }, onDragCancel = { dragged = null },
                ) { touch, distance ->
                    touch.consume()
                    drag(key, distance)
                }
            }) { RowIcon(R.drawable.ic_drag_handle) }
        }
        DropdownMenu(isOpen, { isOpen = false }) {
            for ((label, move) in moves(key)) DropdownMenuItem({ Text(label) }, { isOpen = false; move() })
        }
    }

    private fun drag(key: String, distance: Float) {
        if (dragged != key) return
        offset += distance
        while (true) {
            val by = if (offset > 0) 1 else -1
            val now = keys()
            val height = now.getOrNull(now.indexOf(key) + by)?.let(heights::get) ?: return
            if (abs(offset) <= gap + height / 2f) return
            onMove(key, by)
            offset -= by * (height + gap)
        }
    }
}

/**
 * @param gap what is between two rows.
 * @param keys the rows as they are at that moment. A drag can pass several before the page is drawn again.
 */
@Composable
fun rememberReordering(gap: Float, keys: () -> List<String>, onMove: (key: String, by: Int) -> Unit): Reordering {
    val latest by rememberUpdatedState(keys)
    val move by rememberUpdatedState(onMove)
    return remember(gap) { Reordering(gap, { latest() }) { key, by -> move(key, by) } }
}
