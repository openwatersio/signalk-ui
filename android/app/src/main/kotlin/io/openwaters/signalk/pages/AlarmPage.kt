package io.openwaters.signalk.pages

import androidx.compose.foundation.gestures.AnchoredDraggableState
import androidx.compose.foundation.gestures.DraggableAnchors
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.anchoredDraggable
import androidx.compose.foundation.gestures.animateTo
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.CenteredPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.MainButton
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.R
import io.openwaters.signalk.ReadingText
import io.openwaters.signalk.color
import io.openwaters.signalk.core.BoatNotification
import io.openwaters.signalk.icon
import io.openwaters.signalk.rememberNow
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.ServerError
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.standing
import java.io.IOException
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** Sends an answer for everyone, and says why when it couldn't. A yes needs no word: the boat tells every device. */
class Acknowledging(private val session: Session, private val scope: CoroutineScope) {
    var isBusy by mutableStateOf(false)
        private set
    var problem by mutableStateOf<String?>(null)
        private set

    fun send(notification: BoatNotification) {
        if (isBusy) return
        isBusy = true
        problem = null
        scope.launch {
            try {
                session.acknowledge(notification)
            } catch (error: IOException) {
                problem = "Couldn’t acknowledge it. ${whyNot(error)}"
            } finally {
                isBusy = false
            }
        }
    }

    private fun whyNot(error: IOException) = when ((error as? ServerError)?.status) {
        401, 403 -> "You don’t have permission to answer notifications."
        400, 404 -> "It may have ended, or been answered somewhere else."
        null -> "Can’t reach Signal K."
        else -> error.message.orEmpty()
    }
}

@Composable
fun rememberAcknowledging(session: Session): Acknowledging {
    val scope = rememberCoroutineScope()
    return remember(session) { Acknowledging(session, scope) }
}

/** One notification and its answer. Someone who isn't signed in has nothing to answer, and sees what it's about instead. */
@Composable
fun AlarmPage(session: Session, key: String, onBack: () -> Unit, onData: (String) -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    val notification = state.notifications.ordered.find { it.key == key } ?: return Page({}, onBack) { inside ->
        // Right after a touch on an alert, the boat may still have to say what it raises.
        if (state.connection == Connection.OPEN && !state.isCatchingUp) Message("This has ended", null, Modifier.padding(inside)) else Loading(Modifier.padding(inside))
    }
    if (state.access?.canSignIn == true) return DataPage(session, notification.subject, onBack, onData)
    val data by session.data.collectAsStateWithLifecycle()
    val now by rememberNow()
    val item = data.data.items[notification.subject]
    val answer = rememberAcknowledging(session)
    val isOpen = state.canAcknowledge(notification)
    CenteredPage(
        state.titleOf(notification), onBack = onBack,
        picture = { Icon(painterResource(notification.level.icon), null, Modifier.padding(bottom = 16.dp).size(72.dp), tint = notification.level.color) },
        below = {
            Column(Modifier.padding(horizontal = 24.dp).widthIn(max = 400.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                answer.problem?.takeIf { isOpen }?.let {
                    Text(it, Modifier.padding(bottom = 12.dp), color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center)
                }
                // It keeps its room once it has been touched, or everything above would jump.
                Box(if (isOpen) Modifier else Modifier.alpha(0f).clearAndSetSemantics {}) {
                    MainButton("Acknowledge", { if (isOpen) answer.send(notification) }, answer.isBusy)
                }
            }
        },
    ) {
        if (item != null && !data.isOld && !item.reading.isTimedOut) ReadingText(item.partsOf(item.reading), MaterialTheme.typography.displayMedium)
        Text(notification.standing(now), color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (item != null) TextButton({ onData(notification.subject) }, Modifier.padding(top = 8.dp)) { Text(state.subjectNameOf(notification)) }
    }
}

private enum class Side { CLOSED, OPEN }

/**
 * A row that a swipe answers too. The swipe only shows the button, since the answer is for everyone.
 *
 * @param onAnswer null for one that can't be answered, which stays where it is.
 */
@Composable
fun Answerable(onAnswer: (() -> Unit)?, row: @Composable () -> Unit) {
    val state = remember { AnchoredDraggableState(Side.CLOSED) }
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    val width = BUTTON_WIDTH * density.fontScale.coerceIn(1f, 1.5f)
    SideEffect {
        state.updateAnchors(DraggableAnchors {
            Side.CLOSED at 0f
            Side.OPEN at with(density) { -(width + BUTTON_GAP).toPx() }
        })
    }
    // Answered somewhere else, it has nothing to show any more.
    LaunchedEffect(onAnswer == null) { if (onAnswer == null) state.animateTo(Side.CLOSED) }
    val answer = {
        scope.launch { state.animateTo(Side.CLOSED) }
        onAnswer?.invoke()
    }
    val isMirrored = LocalLayoutDirection.current == LayoutDirection.Rtl
    Box(
        if (onAnswer == null) Modifier else Modifier.anchoredDraggable(state, isMirrored, Orientation.Horizontal)
            .semantics(mergeDescendants = true) { customActions = listOf(CustomAccessibilityAction("Acknowledge") { answer(); true }) },
    ) {
        val moved = state.offset.takeIf { !it.isNaN() } ?: 0f
        if (moved < 0f) Box(Modifier.matchParentSize(), contentAlignment = Alignment.CenterEnd) {
            Button({ answer() }, Modifier.width(width).fillMaxHeight(), shape = MaterialTheme.shapes.large, contentPadding = PaddingValues(4.dp)) {
                Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(painterResource(R.drawable.ic_check), null)
                    Text("Acknowledge", maxLines = 1)
                }
            }
        }
        Box(Modifier.offset { IntOffset(moved.roundToInt(), 0) }) { row() }
    }
}

private val BUTTON_WIDTH = 112.dp
private val BUTTON_GAP = 4.dp
