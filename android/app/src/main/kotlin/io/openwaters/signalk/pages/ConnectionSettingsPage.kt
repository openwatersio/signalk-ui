package io.openwaters.signalk.pages

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.BackButton
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.core.BoatConnection
import io.openwaters.signalk.core.ConnectionForm
import io.openwaters.signalk.core.holdsSameAs
import io.openwaters.signalk.core.withoutEmpty
import io.openwaters.signalk.covered
import io.openwaters.signalk.group
import io.openwaters.signalk.rowOf
import io.openwaters.signalk.schemaFormRows
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.addConnection
import io.openwaters.signalk.server.hasCanboat
import io.openwaters.signalk.server.loadConnections
import io.openwaters.signalk.server.saveConnection
import io.openwaters.signalk.server.searchForConnections
import io.openwaters.signalk.server.serialPorts
import io.openwaters.signalk.single
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import java.io.IOException
import kotlin.time.Duration.Companion.milliseconds

/**
 * A connection's settings. The web's are on the connection's own page, src/pages/ConnectionsPage.tsx.
 *
 * @param onRenamed is handed the connection's new ID before the page closes.
 */
@Composable
fun ConnectionSettingsPage(session: Session, id: String, onClose: () -> Unit, onRenamed: (String) -> Unit) {
    val connections by session.connections.collectAsStateWithLifecycle()
    val computer = rememberComputer(session, onClose)
    // The form stays while someone types, even once the connection is gone.
    var opened by remember(id) { mutableStateOf<BoatConnection?>(null) }
    val now = connections.list?.find { it.id == id && it.isEditable }
    if (now != null && now != opened) opened = now
    val list = connections.list
    val connection = opened
    when {
        connection != null -> ConnectionSettingsForm(connection, computer, onClose) { settings ->
            // An alarm can open over the page before the answer comes, and the way back still needs the new name.
            withContext(NonCancellable) {
                val saved = session.saveConnection(id, settings)
                if (saved != id) onRenamed(saved)
            }
        }
        list == null -> Unread(session, id, connections.error, onClose)
        else -> WithoutSettings(id, list.find { it.id == id }, onClose)
    }
}

/** What the forms say about the computer Signal K runs on. */
internal data class Computer(val ports: List<String> = emptyList(), val hasCanboat: Boolean = false)

/** Reads what a connection's form needs each time the boat is back, and leaves once this device may no longer change it. */
@Composable
private fun rememberComputer(session: Session, onClose: () -> Unit): Computer {
    val state by session.state.collectAsStateWithLifecycle()
    var computer by remember { mutableStateOf(Computer()) }
    val canLoad = state.connection == Connection.OPEN && state.access?.isAdmin == true
    LaunchedEffect(session, canLoad) {
        if (!canLoad) return@LaunchedEffect
        launch { session.loadConnections() }
        // The form does without what can't be read: any port can be typed.
        launch { try { session.serialPorts().let { computer = computer.copy(ports = it) } } catch (_: IOException) {} }
        launch { try { session.hasCanboat().let { computer = computer.copy(hasCanboat = it) } } catch (_: IOException) {} }
    }
    var wasAdmin by remember { mutableStateOf(false) }
    LaunchedEffect(state.access, state.isClosed) {
        // Someone signed out, or may no longer change the boat's settings.
        val access = state.access
        if (state.isClosed || access?.isAdmin == false || access == null && wasAdmin) onClose()
        wasAdmin = access?.isAdmin == true
    }
    return computer
}

/**
 * @param latest the connection as the server last had it. The form follows it until someone changes something.
 * @param onSave is handed what makes the settings to send of the connection as it is by then, which someone else can have changed.
 */
@Composable
internal fun ConnectionSettingsForm(
    latest: BoatConnection, computer: Computer, onClose: () -> Unit,
    onSave: suspend (settings: (now: BoatConnection) -> JsonObject) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    var connection by remember { mutableStateOf(latest) }
    val settings = remember(connection, computer) { ConnectionForm(connection, computer.ports, computer.hasCanboat) }
    val basis = remember(connection) { settings.start().withoutEmpty() }
    // These have what someone emptied too, which then isn't filled in again.
    var values by remember { mutableStateOf(settings.start()) }
    val shown = values.withoutEmpty()
    val form = settings.form(shown)
    var errors by remember { mutableStateOf(emptyMap<String, String>()) }
    var isSaving by remember { mutableStateOf(false) }
    val failure = remember { Failure() }
    // A number typed again as it was is no change, though it is written another way.
    val isChanged = !basis.holdsSameAs(shown)
    if (latest != connection && !isChanged && !isSaving) {
        connection = latest
        values = ConnectionForm(latest).start()
    }

    fun save() {
        if (isSaving) return
        errors = form.errors(shown)
        val first = errors.keys.firstOrNull()?.let { form.rowOf(it, shown) }
        // The first thing that is wrong may be off the screen.
        if (first != null) return scope.launch { list.animateScrollToItem(first) }.let {}
        isSaving = true
        val entered = values
        val from = connection
        scope.launch {
            try {
                onSave { now ->
                    // Only what was changed here goes onto what the connection is by then.
                    val moved = ConnectionForm.moved(entered, from, now)
                    val merged = moved.withoutEmpty()
                    // A secret can't go to a server that whoever is saving hasn't seen it with. Its dots don't show which one it
                    // is, so it has to be entered again.
                    if (ConnectionForm.givesSecretAway(entered, moved, now)) throw Refused(ConnectionForm.withoutSecrets(moved), now)
                    // Another type or way of connecting than the form shows can lack what was entered, which a save would drop.
                    if (listOf("type", "kind").any { merged[it] != shown[it] }) throw Refused(moved, now)
                    // With what someone else saved, they can lack something, or not go together.
                    ConnectionForm(now, computer.ports, computer.hasCanboat).form(merged).errors(merged).let { if (it.isNotEmpty()) throw Refused(moved, now, it) }
                    ConnectionForm.body(merged, now)
                }
                onClose()
            } catch (refused: Refused) {
                // Nothing was saved. The form goes on from what the connection is by now, and shows what is wrong with that.
                connection = refused.connection
                values = refused.settings
                errors = refused.errors
                val first = refused.errors.keys.firstOrNull()
                if (first == null) failure.say("Couldn’t save", refused.message.orEmpty())
                else refused.settings.withoutEmpty().let { ConnectionForm(refused.connection).form(it).rowOf(first, it) }?.let { list.animateScrollToItem(it) }
            } catch (error: IOException) {
                failure.say("Couldn’t save", wordsFor(error))
            }
            isSaving = false
        }
    }

    ConnectionFormPage(latest.id, isChanged, isSaving, canSave = isChanged, list, failure, onClose, { save() }) {
        schemaFormRows(form, shown, errors, isEnabled = !isSaving, suggestions = settings.suggestions) { path, value ->
            val name = path.single()
            values = settings.entering(value, name, values)
            // What was wrong was said about other settings.
            if (name == "type" || name == "kind") errors = emptyMap()
        }
    }
}

/**
 * The page around a connection's form.
 *
 * @param isNext whether the page before it is a form too, which Back leads to.
 * @param rows are handed what goes on with something that leaves the form, which asks first when that loses changes.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ConnectionFormPage(
    title: String, isChanged: Boolean, isSaving: Boolean, canSave: Boolean, list: LazyListState, failure: Failure, onClose: () -> Unit, onSave: () -> Unit,
    isNext: Boolean = false, rows: LazyListScope.(leave: (() -> Unit) -> Unit) -> Unit,
) {
    var leaving by remember { mutableStateOf<(() -> Unit)?>(null) }
    // A save that was sent goes on, so leaving waits for it. A reference to a function would stay equal once there are
    // changes, and a row that isn't drawn again would leave without asking.
    val leave = { goOn: () -> Unit -> if (isSaving) Unit else if (isChanged) leaving = goOn else goOn() }

    BackHandler(isChanged || isSaving) { leave(onClose) }
    Scaffold(
        topBar = {
            TopAppBar(
                // A connection's name can be long, and the bar has one line beside the button.
                { Text(title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                navigationIcon = {
                    if (isNext) BackButton { leave(onClose) }
                    else IconButton({ leave(onClose) }, enabled = !isSaving) { Icon(painterResource(R.drawable.ic_close), contentDescription = "Close") }
                },
                actions = { TextButton(onSave, enabled = canSave && !isSaving) { Text("Save") } },
            )
        },
        contentWindowInsets = covered,
    ) { inside ->
        val direction = LocalLayoutDirection.current
        LazyColumn(
            Modifier.fillMaxSize().imePadding(), list,
            contentPadding = PaddingValues(
                start = inside.calculateStartPadding(direction) + 16.dp, end = inside.calculateEndPadding(direction) + 16.dp,
                top = inside.calculateTopPadding(), bottom = inside.calculateBottomPadding() + 24.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
        ) { rows(leave) }
    }

    leaving?.let { goOn ->
        AlertDialog(
            onDismissRequest = { leaving = null },
            title = { Text("Leave without saving?") },
            confirmButton = { TextButton({ leaving = null; goOn() }) { Text("Leave", color = MaterialTheme.colorScheme.error) } },
            dismissButton = { TextButton({ leaving = null }) { Text("Keep editing") } },
        )
    }
    failure.Dialog()
}

/**
 * A new connection, with what Signal K finds on the network over the form. The web's is in src/pages/ConnectionsPage.tsx.
 *
 * @param foundId the one of those that the form is filled in for, which then shows no others.
 * @param onFound opens that form.
 * @param onAdded closes the page, and the one it was opened from.
 */
@Composable
fun NewConnectionPage(session: Session, foundId: String?, onClose: () -> Unit, onFound: (String) -> Unit = {}, onAdded: () -> Unit) {
    val connections by session.connections.collectAsStateWithLifecycle()
    val computer = rememberComputer(session, onClose)
    // The form stays while someone types, even if the list is gone for a moment.
    var known by remember { mutableStateOf<List<BoatConnection>?>(null) }
    if (connections.list != null && connections.list != known) known = connections.list
    val existing = known ?: return Unread(session, "Add connection", connections.error, onClose)
    val start = remember {
        if (foundId == null) ConnectionForm().start()
        else connections.found.find { it.id == foundId }?.let { ConnectionForm().filled(ConnectionForm.valuesOfFound(it, existing)) }
    }
    // What was found isn't kept when the app is closed, and the page before this one searches again.
    if (start == null) return LaunchedEffect(Unit) { onClose() }
    var isOver by remember { mutableStateOf(foundId != null) }
    if (foundId == null) LaunchedEffect(session, connections.canSearch) {
        if (!connections.canSearch) return@LaunchedEffect
        try {
            delay(session.searchForConnections().milliseconds)
        } catch (_: IOException) {
            // The form does without what can't be searched for.
        }
        isOver = true
    }
    val found = if (foundId != null) emptyList() else remember(connections.found, existing) { ConnectionForm.describe(ConnectionForm.notAdded(connections.found, existing)) }
    NewConnectionForm(start, computer, found, isSearching = !isOver, isNext = foundId != null, onClose, onFound) {
        // An alarm can open over the page before the answer comes, and the way back shouldn't lead to a form that was sent.
        withContext(NonCancellable) {
            session.addConnection(it)
            onAdded()
        }
    }
}

/** @param start what the form is filled in with. */
@Composable
private fun NewConnectionForm(
    start: JsonObject, computer: Computer, found: List<ConnectionForm.Found>, isSearching: Boolean, isNext: Boolean, onClose: () -> Unit, onFound: (String) -> Unit,
    onAdd: suspend (JsonObject) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    val settings = remember(computer) { ConnectionForm(null, computer.ports, computer.hasCanboat) }
    var values by remember { mutableStateOf(start) }
    val shown = values.withoutEmpty()
    val form = settings.form(shown)
    var errors by remember { mutableStateOf(emptyMap<String, String>()) }
    var isSaving by remember { mutableStateOf(false) }
    val failure = remember { Failure() }
    // The rows over the form, with their heading.
    val above = if (found.isNotEmpty()) 1 + found.size else if (isSearching) 2 else 0

    fun save() {
        if (isSaving) return
        errors = form.errors(shown)
        val first = errors.keys.firstOrNull()?.let { form.rowOf(it, shown) }
        // The first thing that is wrong may be off the screen.
        if (first != null) return scope.launch { list.animateScrollToItem(above + first) }.let {}
        isSaving = true
        scope.launch {
            failure.whenFailing("Couldn’t save") { onAdd(ConnectionForm.body(shown)) }
            isSaving = false
        }
    }

    ConnectionFormPage(
        "Add connection", isChanged = !start.withoutEmpty().holdsSameAs(shown), isSaving, canSave = true, list, failure, onClose, { save() }, isNext,
    ) { leave ->
        group(found, "Discovered connections", key = { "found ${it.connection.id}" }) { one, index ->
            Row(one.name, index, found.size, { leave { onFound(one.connection.id) } }, line = { Text(one.line) })
        }
        if (found.isEmpty() && isSearching) single("Discovered connections") {
            CircularProgressIndicator(Modifier.fillMaxWidth().padding(8.dp).wrapContentSize())
        }
        schemaFormRows(form, shown, errors, isEnabled = !isSaving, suggestions = settings.suggestions) { path, value ->
            val name = path.single()
            values = settings.entering(value, name, values)
            // What was wrong was said about other settings.
            if (name == "type" || name == "kind") errors = emptyMap()
        }
    }
}

/** The settings on top of what the connection is by now, which aren't saved. Without errors, it has what the form did not show. */
private class Refused(val settings: JsonObject, val connection: BoatConnection, val errors: Map<String, String> = emptyMap()) : IOException("The connection has changed.")
