package io.openwaters.signalk.pages

import androidx.compose.animation.core.animate
import androidx.compose.foundation.gestures.AnchoredDraggableDefaults
import androidx.compose.foundation.gestures.AnchoredDraggableState
import androidx.compose.foundation.gestures.DraggableAnchors
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.ScrollScope
import androidx.compose.foundation.gestures.TargetedFlingBehavior
import androidx.compose.foundation.gestures.anchoredDraggable
import androidx.compose.foundation.gestures.animateTo
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.layout
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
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
import io.openwaters.signalk.core.UrgentLevel
import io.openwaters.signalk.icon
import io.openwaters.signalk.rememberNow
import io.openwaters.signalk.server.Answer
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.ServerError
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.standing
import java.io.IOException
import kotlin.math.roundToInt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Sends an answer for everyone, and says why when it couldn't. A yes needs no word: the boat tells every device. */
class Answering(private val session: Session, private val scope: CoroutineScope) {
    /** The one on its way. */
    var sending by mutableStateOf<Answer?>(null)
        private set
    /** Whether any didn't count, which stays so while another is on its way. */
    var hasFailed by mutableStateOf(false)
        private set
    private var failed by mutableStateOf<Pair<Answer, String>?>(null)

    /** Why the last one didn't count, while it can still be given. */
    fun problem(answers: List<Answer>) = failed?.takeIf { it.first in answers }?.second

    fun send(notification: BoatNotification, answer: Answer) {
        scope.launch { give(notification, answer) }
    }

    /** Sends it, and comes back once the boat has answered. */
    suspend fun give(notification: BoatNotification, answer: Answer) {
        if (sending != null) return
        sending = answer
        failed = null
        try {
            session.answer(notification, answer)
        } catch (error: IOException) {
            hasFailed = true
            failed = answer to "Couldn’t ${answer.label.lowercase()} it. ${whyNot(error)}"
        } finally {
            sending = null
        }
    }
}

/** Why the boat didn't take an answer. */
fun whyNot(error: IOException) = when ((error as? ServerError)?.status) {
        401, 403 -> "You don’t have permission to answer notifications."
        400, 404 -> "It may have ended, or been answered somewhere else."
        null -> "Can’t reach Signal K."
        else -> error.message.orEmpty()
}

val Answer.label get() = when (this) {
    Answer.ACKNOWLEDGE -> "Acknowledge"
    Answer.SILENCE -> "Silence"
    Answer.CLEAR -> "Clear"
}

private val Answer.icon get() = when (this) {
    Answer.ACKNOWLEDGE -> R.drawable.ic_check
    Answer.SILENCE -> R.drawable.ic_silence
    Answer.CLEAR -> R.drawable.ic_close
}

@Composable
fun rememberAnswering(session: Session): Answering {
    val scope = rememberCoroutineScope()
    return remember(session) { Answering(session, scope) }
}

/** One notification and its answers. Someone who isn't signed in has nothing to answer, and sees what it's about instead. */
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
    val answering = rememberAnswering(session)
    val answers = state.answersTo(notification)
    val canSound = notification.level == UrgentLevel.WARN || notification.level == UrgentLevel.ALARM
    CenteredPage(
        state.titleOf(notification), onBack = onBack,
        picture = { Icon(painterResource(notification.level.icon), null, Modifier.padding(bottom = 16.dp).size(72.dp), tint = notification.level.color) },
        below = {
            Column(Modifier.padding(horizontal = 24.dp).widthIn(max = 400.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                answering.problem(answers)?.let {
                    Text(it, Modifier.padding(bottom = 4.dp), color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center)
                }
                // Each keeps its room once it has been touched, or everything above would jump.
                if (Answer.CLEAR in answers) {
                    // It takes the place of Acknowledge, so it takes no press at first. A second touch meant for Acknowledge would end it for everyone.
                    var takesIt by remember(notification.acknowledgedAt) { mutableStateOf(false) }
                    LaunchedEffect(notification.acknowledgedAt) {
                        delay(CLEAR_WAITS)
                        takesIt = true
                    }
                    FilledTonalButton({ if (takesIt) answering.send(notification, Answer.CLEAR) }, Modifier.fillMaxWidth().heightIn(min = 48.dp), enabled = answering.sending == null) {
                        Text(Answer.CLEAR.label)
                    }
                } else Box(Modifier.hiddenUnless(Answer.ACKNOWLEDGE in answers)) {
                    MainButton(Answer.ACKNOWLEDGE.label, { if (Answer.ACKNOWLEDGE in answers) answering.send(notification, Answer.ACKNOWLEDGE) }, answering.sending == Answer.ACKNOWLEDGE, enabled = answering.sending == null)
                }
                if (canSound) Box(Modifier.hiddenUnless(Answer.SILENCE in answers)) {
                    SilenceButton({ if (Answer.SILENCE in answers) answering.send(notification, Answer.SILENCE) }, isBusy = answering.sending != null)
                }
            }
        },
    ) {
        if (item != null && !data.isOld && !item.reading.isTimedOut) ReadingText(item.partsOf(item.reading), MaterialTheme.typography.displayMedium)
        Text(notification.standing(now), color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (item != null) TextButton({ onData(notification.subject) }, Modifier.padding(top = 8.dp)) { Text(state.subjectNameOf(notification)) }
    }
}

private fun Modifier.hiddenUnless(isOffered: Boolean) = if (isOffered) this else alpha(0f).clearAndSetSemantics {}

@Composable
fun SilenceButton(onClick: () -> Unit, isBusy: Boolean) =
    FilledTonalButton(onClick, Modifier.fillMaxWidth().heightIn(min = 48.dp), enabled = !isBusy) { Text(Answer.SILENCE.label) }

/** How long Clear takes no press after it appears, in milliseconds. */
private const val CLEAR_WAITS = 1000L

private enum class Side { CLOSED, OPEN, WHOLE }

/** Something a swipe on a row offers. */
class SwipeAction(val label: String, val icon: Int, val isMain: Boolean, val onClick: () -> Unit)

/**
 * A row that a swipe answers too. The swipe only shows the buttons, since an answer is for everyone.
 *
 * @param answers what can be said to it. A row without any stays where it is.
 * @param onClear clears it, for one where that is the only answer. A swipe past half the row does so, since it can't be a touch
 * meant for something else.
 */
@Composable
fun Answerable(
    notification: BoatNotification, answers: List<Answer>, onAnswer: (Answer) -> Unit, onClear: suspend () -> Unit, row: @Composable () -> Unit,
) {
    val isCleared = answers == listOf(Answer.CLEAR)
    // A swipe is for the one it began on. Another at the same path, or the same one at another level or acknowledged again,
    // starts closed.
    key(notification.id, notification.level, notification.acknowledgedAt, isCleared) {
        Swipeable(
            answers.map { SwipeAction(it.label, it.icon, isMain = it == Answer.ACKNOWLEDGE) { onAnswer(it) } },
            onWhole = onClear.takeIf { isCleared },
            row = row,
        )
    }
}

/**
 * A row with something to do about it behind a swipe, which only shows the buttons. The row stays whole beside them.
 *
 * @param onWhole what a swipe does that ends past half the row with the one finger lifted. The row stays aside until it is done.
 * Where the buttons go under the words, a swipe only shows them.
 */
@Composable
fun Swipeable(actions: List<SwipeAction>, onWhole: (suspend () -> Unit)? = null, row: @Composable () -> Unit) {
    val state = remember { AnchoredDraggableState(Side.CLOSED) }
    val scope = rememberCoroutineScope()
    val density = LocalDensity.current
    val scale = density.fontScale.coerceIn(1f, 1.5f)
    val width = (if (actions.size > 1) NARROW_BUTTON else BUTTON_WIDTH) * scale
    // Two buttons become one when someone silences it.
    val beside = (width + BUTTON_GAP) * actions.size.coerceAtLeast(1)
    var whole by remember { mutableStateOf(Dp.Unspecified) }
    // A small screen or large text leaves no room for the words beside the buttons, so the buttons go under them.
    val isUnder = whole != Dp.Unspecified && whole - beside < LEAST_WORDS * scale
    val room = if (isUnder) whole / 2 else beside
    SideEffect {
        state.updateAnchors(DraggableAnchors {
            Side.CLOSED at 0f
            Side.OPEN at with(density) { -room.toPx() }
            if (onWhole != null && whole != Dp.Unspecified && !isUnder) Side.WHOLE at with(density) { -whole.toPx() }
        })
    }
    // The system can take a touch away, and a second finger makes it something else. Neither is a swipe that was finished.
    val finger = remember { object { var isLifted = false; var isMeant = false } }
    val whenWhole by rememberUpdatedState(onWhole)
    LaunchedEffect(state.settledValue) {
        if (state.settledValue != Side.WHOLE) return@LaunchedEffect
        val isMeant = finger.isMeant
        finger.isMeant = false
        if (isMeant) whenWhole?.invoke()
        state.animateTo(Side.CLOSED)
    }
    val settle = AnchoredDraggableDefaults.flingBehavior(state)
    val fast = with(density) { FAST.toPx() }
    val byPlace = remember(settle, fast) {
        object : TargetedFlingBehavior {
            override suspend fun ScrollScope.performFling(initialVelocity: Float, onRemainingDistanceUpdated: (Float) -> Unit): Float {
                val anchors = state.anchors
                if (!anchors.hasPositionFor(Side.WHOLE)) return with(settle) { performFling(initialVelocity, onRemainingDistanceUpdated) }
                val from = state.requireOffset()
                val open = anchors.positionOf(Side.OPEN)
                val all = anchors.positionOf(Side.WHOLE)
                // How fast the finger went doesn't count towards the whole of it, only how far.
                finger.isMeant = finger.isLifted && from <= all / 2
                val to = when {
                    finger.isMeant -> all
                    initialVelocity <= -fast -> open
                    initialVelocity >= fast -> 0f
                    else -> if (from <= open / 2) open else 0f
                }
                var last = from
                animate(from, to) { value, _ ->
                    scrollBy(value - last)
                    last = value
                    onRemainingDistanceUpdated(to - value)
                }
                return 0f
            }
        }
    }
    val lifts = Modifier.pointerInput(Unit) {
        awaitEachGesture {
            awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
            finger.isLifted = false
            var isAlone = true
            var isTaken: Boolean
            do {
                val event = awaitPointerEvent(PointerEventPass.Initial)
                if (event.changes.size > 1) isAlone = false
                // A touch that is taken away ends as one that something else already used.
                isTaken = event.changes.any { it.isConsumed }
            } while (event.changes.any { it.pressed })
            finger.isLifted = isAlone && !isTaken
        }
    }
    // Answered somewhere else, it has nothing to show any more.
    LaunchedEffect(actions.isEmpty()) { if (actions.isEmpty()) state.animateTo(Side.CLOSED) }
    fun choose(action: SwipeAction) {
        scope.launch { state.animateTo(Side.CLOSED) }
        action.onClick()
    }
    val isMirrored = LocalLayoutDirection.current == LayoutDirection.Rtl
    Box(
        if (actions.isEmpty()) Modifier else Modifier.onSizeChanged { whole = with(density) { it.width.toDp() } }.then(if (onWhole == null) Modifier else lifts)
            .anchoredDraggable(state, isMirrored, Orientation.Horizontal, flingBehavior = if (onWhole == null) settle else byPlace)
            .semantics(mergeDescendants = true) { customActions = actions.map { CustomAccessibilityAction(it.label) { choose(it); true } } },
    ) {
        val moved = state.offset.takeIf { !it.isNaN() } ?: 0f
        val button = @Composable { one: SwipeAction, modifier: Modifier ->
            Button(
                { choose(one) }, modifier, shape = MaterialTheme.shapes.large, contentPadding = PaddingValues(4.dp),
                colors = if (one.isMain) ButtonDefaults.buttonColors() else ButtonDefaults.filledTonalButtonColors(),
            ) {
                Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally) {
                    if (!isUnder) Icon(painterResource(one.icon), null)
                    Text(one.label, maxLines = 1)
                }
            }
        }
        if (isUnder) Column {
            row()
            val shown = with(density) { (-moved / room.toPx()).coerceIn(0f, 1f) }
            if (moved < 0f) Row(Modifier.padding(top = BUTTON_GAP).height(TOUCH_HEIGHT * shown), Arrangement.spacedBy(BUTTON_GAP)) {
                for (one in actions.reversed()) button(one, Modifier.weight(1f).fillMaxHeight())
            }
            return@Box
        }
        if (moved < 0f) Box(Modifier.matchParentSize(), contentAlignment = Alignment.CenterEnd) {
            Row(horizontalArrangement = Arrangement.spacedBy(BUTTON_GAP)) {
                // The main one is at the edge, as on an alarm's page it is the filled one.
                // One that a whole swipe does grows with the swipe.
                val aside = with(density) { (-moved).toDp() } - BUTTON_GAP
                for (one in actions.reversed()) button(one, Modifier.width(if (onWhole == null) width else maxOf(width, aside)).fillMaxHeight())
            }
        }
        // Narrower instead of moved, so its words wrap and can all be read.
        Box(Modifier.layout { measurable, constraints ->
            val left = (constraints.maxWidth + moved.roundToInt()).coerceAtLeast(0)
            val placed = measurable.measure(constraints.copy(minWidth = left, maxWidth = left))
            layout(constraints.maxWidth, placed.height) { placed.placeRelative(0, 0) }
        }) { row() }
    }
}

private val BUTTON_WIDTH = 112.dp
private val NARROW_BUTTON = 96.dp
private val BUTTON_GAP = 4.dp
private val LEAST_WORDS = 140.dp
private val TOUCH_HEIGHT = 48.dp
private val FAST = 125.dp
