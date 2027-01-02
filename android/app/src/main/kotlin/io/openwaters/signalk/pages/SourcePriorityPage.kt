package io.openwaters.signalk.pages

import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.Heading
import io.openwaters.signalk.Message
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.RowIcon
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.Priorities
import io.openwaters.signalk.core.SourceGroup
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.ignoreInstrumentCourses
import io.openwaters.signalk.server.ignoresInstrumentCourses
import io.openwaters.signalk.server.priorities
import io.openwaters.signalk.server.savePriorities
import io.openwaters.signalk.server.sourceGroups
import io.openwaters.signalk.server.sourceNames
import io.openwaters.signalk.steady
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import java.io.IOException
import kotlin.math.abs

private const val TITLE = "Source priority"

private class Sources(val saved: JsonObject, val groups: List<SourceGroup>, val names: Map<String, String>)

/** Which source to prefer when several report the same thing. */
@Composable
fun SourcePriorityPage(session: Session, onBack: () -> Unit, onOpen: (Screen) -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    AdminsOnly(session, onBack)
    var answer by remember(session) { mutableStateOf<Answer<Sources>?>(null) }
    /** What it was reading last, in the words for when that fails. */
    var what by remember { mutableStateOf("") }
    var ignoresInstruments by remember(session) { mutableStateOf<Boolean?>(null) }
    var tries by remember { mutableIntStateOf(0) }
    val isConnecting = state.url == null && state.connection == Connection.CONNECTING
    LaunchedEffect(session, state.url, isConnecting, tries) {
        // What someone is changing stays as it was read, also when the connection drops and comes back.
        if (isConnecting || answer is Answer.Known) return@LaunchedEffect
        try {
            what = "the priorities"
            val saved = session.priorities()
            what = "the sources"
            val groups = session.sourceGroups()
            val names = session.sourceNames()
            try {
                ignoresInstruments = session.ignoresInstrumentCourses()
            } catch (_: IOException) {
                // The rest of the page works without it.
            }
            answer = Answer.Known(Sources(saved, groups, names))
        } catch (error: IOException) {
            answer = Answer.Failed(error.words)
        }
    }
    val shown = answer
    if (shown is Answer.Known) SourcePriorityForm(
        shown.value.saved, shown.value.groups, shown.value.names, ignoresInstruments, onBack, onOpen, onSave = { change -> session.savePriorities(change(session.priorities())) },
        onIgnore = { session.ignoreInstrumentCourses(it); ignoresInstruments = it },
    ) else ClosablePage(TITLE, onBack) { Unready(shown, what, onRetry = { answer = null; tries++ }, onEnable = {}, it) }
}

/** The groups someone changed, by ID. Each is kept as its ID, whether its order is set aside, and its sources. */
private fun editsSaver(found: List<SourceGroup>) = listSaver<Map<String, SourceGroup>, ArrayList<String>>(
    save = { edits -> edits.values.map { arrayListOf(it.id, it.isInactive.toString()).apply { addAll(it.sources) } } },
    restore = { kept ->
        kept.mapNotNull { edit -> found.find { it.id == edit[0] }?.copy(isInactive = edit[1].toBoolean(), sources = edit.drop(2)) }.associateBy { it.id }
    },
)

/**
 * @param saved the priorities as the server keeps them.
 * @param onSave saves what it is given makes of the priorities the server has by then. Saving replaces all of them.
 * @param ignoresInstruments whether only apps can set the course, or null when that isn't known.
 * @param onIgnore changes that right away, apart from the rest.
 */
@Composable
internal fun SourcePriorityForm(
    saved: JsonObject, found: List<SourceGroup>, names: Map<String, String>, ignoresInstruments: Boolean?, onBack: () -> Unit, onOpen: (Screen) -> Unit,
    onSave: suspend (change: (JsonObject) -> JsonObject) -> Unit, onIgnore: suspend (Boolean) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var edits by rememberSaveable(stateSaver = editsSaver(found)) { mutableStateOf(emptyMap()) }
    // As it was when the form opened, and kept with the field: against a later read, an untouched field would pass for a change.
    val delayBefore = rememberSaveable { Priorities.delayOf(saved) }
    var delay by rememberSaveable { mutableStateOf(Priorities.seconds(delayBefore)) }
    var delayProblem by rememberSaveable { mutableStateOf<String?>(null) }
    var courseProblem by rememberSaveable { mutableStateOf<String?>(null) }
    val delayField = remember { BringIntoViewRequester() }
    // A change to a group counts while it still has the sources it was made to, and while it differs from what was found.
    fun now(group: SourceGroup) = edits[group.id]?.takeIf { it.sources.toSet() == group.sources.toSet() } ?: group
    val changed = found.filter { now(it) != it }.map { it.id }.toSet()

    FormPage(
        TITLE, "Save", "Couldn’t save.", isChanged = changed.isNotEmpty() || Priorities.delay(delay) != delayBefore, onBack,
        onSend = { onSave { latest -> Priorities.toServer(latest, found.map(::now), changed, Priorities.delay(delay).takeIf { it != delayBefore }) } },
        isValid = {
            delayProblem = if (Priorities.delay(delay) == null) "The delay needs to be more than 0" else null
            // It is under the groups, which can fill the screen.
            if (delayProblem != null) scope.launch { delayField.bringIntoView() }
            delayProblem == null
        },
        otherProblem = courseProblem,
    ) {
        // A message fills and scrolls the page it is on, and this page scrolls by itself.
        if (found.isEmpty()) Message("Nothing to choose between", "Data shows up here when more than one source reports it.", Modifier.height(IntrinsicSize.Min))
        for (group in found) key(group.id) { Group(names, now = { now(group) }) { edits = edits + (it.id to it) } }
        Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Heading("Switching")
            Box(Modifier.bringIntoViewRequester(delayField)) {
                WordsField(
                    "Delay (seconds)", delay, { delay = it; delayProblem = null }, delayProblem,
                    KeyboardOptions(keyboardType = KeyboardType.Decimal, imeAction = ImeAction.Done), hint = "Before using the next source",
                )
            }
            val overrides = Priorities.overridesOf(saved)
            if (overrides > 0) Row(
                "$overrides ${if (overrides == 1) "value has" else "values have"} an order of their own", onClick = { onOpen(Screen.StandardAdmin) },
                line = { Text("Change them in the standard admin UI") },
            )
        }
        if (ignoresInstruments != null) Courses(ignoresInstruments, onIgnore) { courseProblem = it }
    }
}

/** Whether instruments can set the course, or only apps. */
@Composable
private fun Courses(ignores: Boolean, onIgnore: suspend (Boolean) -> Unit, onProblem: (String?) -> Unit) {
    val scope = rememberCoroutineScope()
    var isBusy by remember { mutableStateOf(false) }
    var isAsking by rememberSaveable { mutableStateOf(false) }
    fun set(ignores: Boolean) {
        isBusy = true
        onProblem(null)
        scope.launch {
            try {
                onIgnore(ignores)
            } catch (error: IOException) {
                onProblem("Couldn’t change it. ${error.words}")
            } finally {
                isBusy = false
            }
        }
    }
    Column {
        Heading("Courses")
        SwitchRow("Ignore courses from instruments", ignores, line = "Only apps can set one, not a chart plotter", enabled = !isBusy) { if (it) isAsking = true else set(false) }
    }
    if (isAsking) Ask(
        "Ignore courses from instruments?",
        "If a chart plotter or other instrument set the course the boat is on now, it’s cleared right away. An autopilot following it through Signal K loses it.",
        "Ignore courses", "Cancel", onClose = { isAsking = false },
    ) { set(true) }
}

@Composable
internal fun SwitchRow(
    title: String, isOn: Boolean, index: Int = 0, count: Int = 1, line: String? = null, enabled: Boolean = true, font: FontFamily? = null, onChange: (Boolean) -> Unit,
) =
    Item(
        title, index, count, Modifier.clip(ListItemDefaults.segmentedShapes(index, count).shape).toggleable(isOn, enabled, Role.Switch, onValueChange = onChange), line, font = font,
    ) { Switch(isOn, onCheckedChange = null, enabled = enabled) }

/**
 * A row that does more than open something.
 *
 * @param isLifted sets it apart from the rows it is dragged over.
 * @param modifier goes on the row itself, which a screen reader reads as one. What is around it would be a second thing to stop at.
 */
@Composable
private fun Item(
    title: String, index: Int, count: Int, modifier: Modifier, line: String?, isLifted: Boolean = false, leading: (@Composable () -> Unit)? = null, font: FontFamily? = null,
    end: @Composable () -> Unit,
) = SegmentedListItem(
    ListItemDefaults.segmentedShapes(index, count), modifier,
    colors = ListItemDefaults.segmentedColors(containerColor = MaterialTheme.colorScheme.run { if (isLifted) surfaceContainerHighest else surfaceContainer }),
    leadingContent = leading, trailingContent = end, supportingContent = line?.let { { Text(it) } },
) { Text(title, fontFamily = font) }

/**
 * Sources that report the same values, first the one to prefer.
 *
 * @param now the group as it is at that moment. A drag can pass several rows before the page is drawn again.
 */
@Composable
private fun Group(names: Map<String, String>, now: () -> SourceGroup, onChange: (SourceGroup) -> Unit) {
    val group = now()
    val latest by rememberUpdatedState(now)
    val change by rememberUpdatedState(onChange)
    val gap = with(LocalDensity.current) { ListItemDefaults.SegmentedGap.toPx() }
    val heights = remember { mutableMapOf<String, Int>() }
    var dragged by remember { mutableStateOf<String?>(null) }
    /** How far the finger has the dragged row from its place in the list. */
    var offset by remember { mutableFloatStateOf(0f) }

    fun move(source: String, by: Int) = latest().let { change(it.copy(sources = Priorities.move(it.sources, it.sources.indexOf(source), by))) }

    fun drag(source: String, distance: Float) {
        if (dragged != source) return
        offset += distance
        while (true) {
            val by = if (offset > 0) 1 else -1
            val sources = latest().sources
            val height = sources.getOrNull(sources.indexOf(source) + by)?.let(heights::get) ?: return
            if (abs(offset) <= gap + height / 2f) return
            move(source, by)
            offset -= by * (height + gap)
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap)) {
        Heading(group.title)
        val count = group.sources.size + 1
        SwitchRow("Enabled", !group.isInactive, 0, count) { change(latest().copy(isInactive = !it)) }
        group.sources.forEachIndexed { index, source ->
            key(source) {
                val moves = listOfNotNull(
                    if (index > 0) "Move up" to { move(source, -1) } else null,
                    if (index < group.sources.lastIndex) "Move down" to { move(source, 1) } else null,
                )
                val isDragged = dragged == source
                Item(
                    names[source] ?: source, index + 1, count,
                    Modifier.zIndex(if (isDragged) 1f else 0f).onSizeChanged { heights[source] = it.height }
                        .graphicsLayer { translationY = if (isDragged) offset else 0f }
                        .alpha(if (group.isInactive) 0.6f else 1f)
                        .semantics { customActions = moves.map { (label, move) -> CustomAccessibilityAction(label) { move(); true } } },
                    line = source.takeIf { it in names }, isLifted = isDragged,
                    leading = { Text("${index + 1}", color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.titleMedium.steady) },
                ) {
                    Handle(moves, Modifier.pointerInput(source) {
                        detectVerticalDragGestures(
                            onDragStart = { dragged = source; offset = 0f }, onDragEnd = { dragged = null }, onDragCancel = { dragged = null },
                        ) { touch, distance ->
                            touch.consume()
                            drag(source, distance)
                        }
                    })
                }
            }
        }
    }
}

/** Moves a row by dragging it, or from a menu for someone who can't. A screen reader has the row's own actions, so it passes this by. */
@Composable
private fun Handle(moves: List<Pair<String, () -> Unit>>, modifier: Modifier) = Box {
    var isOpen by remember { mutableStateOf(false) }
    Box(Modifier.clearAndSetSemantics {}) { IconButton({ isOpen = true }, modifier) { RowIcon(R.drawable.ic_drag_handle) } }
    DropdownMenu(isOpen, { isOpen = false }) {
        for ((label, move) in moves) DropdownMenuItem({ Text(label) }, { isOpen = false; move() })
    }
}
