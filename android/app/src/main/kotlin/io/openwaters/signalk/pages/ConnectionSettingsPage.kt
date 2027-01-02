package io.openwaters.signalk.pages

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.AlertDialog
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
import io.openwaters.signalk.R
import io.openwaters.signalk.core.BoatConnection
import io.openwaters.signalk.core.ConnectionForm
import io.openwaters.signalk.core.holdsSameAs
import io.openwaters.signalk.core.withoutEmpty
import io.openwaters.signalk.covered
import io.openwaters.signalk.rowOf
import io.openwaters.signalk.schemaFormRows
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.hasCanboat
import io.openwaters.signalk.server.loadConnections
import io.openwaters.signalk.server.saveConnection
import io.openwaters.signalk.server.serialPorts
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonObject
import java.io.IOException

/**
 * A connection's settings. The web's are on the connection's own page, src/pages/ConnectionsPage.tsx.
 *
 * @param onRenamed is handed the connection's new ID before the page closes.
 */
@Composable
fun ConnectionSettingsPage(session: Session, id: String, onClose: () -> Unit, onRenamed: (String) -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    val connections by session.connections.collectAsStateWithLifecycle()
    var ports by remember { mutableStateOf(emptyList<String>()) }
    var hasCanboat by remember { mutableStateOf(false) }
    // The form stays while someone types, even once the connection is gone.
    var opened by remember(id) { mutableStateOf<BoatConnection?>(null) }
    val now = connections.list?.find { it.id == id && it.isEditable }
    if (now != null && now != opened) opened = now
    val canLoad = state.connection == Connection.OPEN && state.access?.isAdmin == true
    LaunchedEffect(session, canLoad) {
        if (!canLoad) return@LaunchedEffect
        launch { session.loadConnections() }
        // The form does without what can't be read: any port can be typed.
        launch { try { ports = session.serialPorts() } catch (_: IOException) {} }
        launch { try { hasCanboat = session.hasCanboat() } catch (_: IOException) {} }
    }
    var wasAdmin by remember { mutableStateOf(false) }
    LaunchedEffect(state.access, state.isClosed) {
        // Someone signed out, or may no longer change the boat's settings.
        val access = state.access
        if (state.isClosed || access?.isAdmin == false || access == null && wasAdmin) onClose()
        wasAdmin = access?.isAdmin == true
    }
    val list = connections.list
    val connection = opened
    when {
        connection != null -> ConnectionSettingsForm(connection, ports, hasCanboat, onClose) { settings ->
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

/**
 * @param latest the connection as the server last had it. The form follows it until someone changes something.
 * @param onSave is handed what makes the settings to send of the connection as it is by then, which someone else can have changed.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ConnectionSettingsForm(
    latest: BoatConnection, ports: List<String>, hasCanboat: Boolean, onClose: () -> Unit,
    onSave: suspend (settings: (now: BoatConnection) -> JsonObject) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    var connection by remember { mutableStateOf(latest) }
    val settings = remember(connection, ports, hasCanboat) { ConnectionForm(connection, ports, hasCanboat) }
    val basis = remember(connection) { settings.start().withoutEmpty() }
    // These have what someone emptied too, which then isn't filled in again.
    var values by remember { mutableStateOf(settings.start()) }
    val shown = values.withoutEmpty()
    val form = settings.form(shown)
    var errors by remember { mutableStateOf(emptyMap<String, String>()) }
    var isSaving by remember { mutableStateOf(false) }
    var isLeaving by remember { mutableStateOf(false) }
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
                    // Another type or way of connecting than the form shows can lack what was entered, which a save would drop.
                    // Nor may a token go to a server that whoever is saving hasn't seen it with.
                    if (listOf("type", "kind").any { merged[it] != shown[it] } || ConnectionForm.givesTokenAway(entered, moved, now)) throw Refused(moved, now)
                    // With what someone else saved, they can lack something, or not go together.
                    ConnectionForm(now, ports, hasCanboat).form(merged).errors(merged).let { if (it.isNotEmpty()) throw Refused(moved, now, it) }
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

    // A save that was sent goes on, so leaving waits for it.
    fun close() = if (isSaving) Unit else if (isChanged) isLeaving = true else onClose()

    BackHandler(isChanged || isSaving) { if (!isSaving) isLeaving = true }
    Scaffold(
        topBar = {
            TopAppBar(
                // A connection's name can be long, and the bar has one line beside the button.
                { Text(latest.id, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                navigationIcon = { IconButton(::close, enabled = !isSaving) { Icon(painterResource(R.drawable.ic_close), contentDescription = "Close") } },
                actions = { TextButton(::save, enabled = isChanged && !isSaving) { Text("Save") } },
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
        ) {
            schemaFormRows(form, shown, errors, isEnabled = !isSaving, suggestions = settings.suggestions) { path, value ->
                val name = path.single()
                values = settings.entering(value, name, values)
                // What was wrong was said about other settings.
                if (name == "type" || name == "kind") errors = emptyMap()
            }
        }
    }

    if (isLeaving) AlertDialog(
        onDismissRequest = { isLeaving = false },
        title = { Text("Leave without saving?") },
        confirmButton = { TextButton({ isLeaving = false; onClose() }) { Text("Leave", color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton({ isLeaving = false }) { Text("Keep editing") } },
    )
    failure.Dialog()
}

/** The settings on top of what the connection is by now, which aren't saved. Without errors, it has what the form did not show. */
private class Refused(val settings: JsonObject, val connection: BoatConnection, val errors: Map<String, String> = emptyMap()) : IOException("The connection has changed.")
