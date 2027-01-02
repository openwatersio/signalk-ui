package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row as Line
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.VerticalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.BoatConnection
import io.openwaters.signalk.core.Sources
import io.openwaters.signalk.core.healthOf
import io.openwaters.signalk.core.sourcesOn
import io.openwaters.signalk.group
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.ServerError
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.loadConnections
import io.openwaters.signalk.server.removeConnection
import io.openwaters.signalk.server.setEnabled
import io.openwaters.signalk.single
import io.openwaters.signalk.steady
import kotlinx.coroutines.launch
import java.io.IOException
import java.util.UUID

/** The ways instruments reach Signal K. */
@Composable
fun ConnectionsPage(session: Session, onBack: () -> Unit, onOpen: (Screen) -> Unit) {
    KeepConnections(session, onBack)
    val state by session.connections.collectAsStateWithLifecycle()
    val house by session.housekeeping.collectAsStateWithLifecycle()
    // Two quick touches open one form.
    val form = remember { UUID.randomUUID().toString() }
    val list = state.list ?: return Unread(session, "Connections", state.error, onBack)
    ConnectionList(
        list, { house.housekeeping.healthOf(it, state.rates[it.id]) }, onBack, onAdd = { onOpen(Screen.NewConnection(form)) },
        onOpen = { onOpen(Screen.Connection(it.id)) }, onEnable = { connection, isEnabled -> session.setEnabled(connection.id, isEnabled) },
    )
}

@Composable
internal fun ConnectionList(
    list: List<BoatConnection>, healthOf: (BoatConnection) -> BoatConnection.Health, onBack: () -> Unit, onAdd: () -> Unit,
    onOpen: (BoatConnection) -> Unit, onEnable: suspend (BoatConnection, Boolean) -> Unit,
) {
    val failure = remember { Failure() }
    val add = @Composable {
        ExtendedFloatingActionButton(
            // A screen reader is told the icon's words, and never the label's.
            { Text("Add connection") }, { Icon(painterResource(R.drawable.ic_add), contentDescription = "Add connection") }, onAdd,
        )
    }
    if (list.isEmpty()) return Page({ Text("Connections") }, onBack, floatingButton = add) {
        Message("No connections yet", "Add one for each way instruments reach Signal K, such as an NMEA 2000 gateway.", Modifier.padding(it))
    }
    ListPage("Connections", onBack, floatingButton = add) {
        group(list) { connection, index ->
            Row(
                connection.id, index, list.size, { onOpen(connection) }, line = { HealthText(healthOf(connection)) },
                end = if (!connection.isEditable) null else ({
                    // The switch is touched on its own, so a line sets it apart from the row.
                    Line(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                        VerticalDivider(Modifier.height(32.dp))
                        EnabledSwitch(connection, failure, Modifier.semantics { contentDescription = "${connection.id} enabled" }, onEnable)
                    }
                }),
            )
        }
    }
    failure.Dialog()
}

/** Saves at once, and shows what it is being changed to until that is done. */
@Composable
private fun EnabledSwitch(connection: BoatConnection, failure: Failure, modifier: Modifier = Modifier, onEnable: suspend (BoatConnection, Boolean) -> Unit) {
    val scope = rememberCoroutineScope()
    var saving by remember { mutableStateOf<Boolean?>(null) }
    Switch(
        saving ?: connection.isEnabled, enabled = saving == null, modifier = modifier,
        onCheckedChange = {
            saving = it
            scope.launch {
                failure.whenFailing("Couldn’t change it") { onEnable(connection, it) }
                saving = null
            }
        },
    )
}

@Composable
private fun HealthText(health: BoatConnection.Health) = Text(
    health.text, color = if (health.isProblem) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
    style = MaterialTheme.typography.bodyMedium.steady,
)

/** How one connection is doing, whether it is enabled, the devices behind it, and the way to its settings. */
@Composable
fun ConnectionPage(session: Session, id: String, onBack: () -> Unit, onOpen: (Screen) -> Unit) {
    KeepConnections(session, onBack)
    val state by session.connections.collectAsStateWithLifecycle()
    val house by session.housekeeping.collectAsStateWithLifecycle()
    val data by session.data.collectAsStateWithLifecycle()
    val home by session.home.collectAsStateWithLifecycle()
    val list = state.list ?: return Unread(session, id, state.error, onBack)
    val connection = list.find { it.id == id }
    ConnectionDetails(
        id, connection, connection?.let { house.housekeeping.healthOf(it, state.rates[id]) }, remember(data.data, id) { data.data.sourcesOn(id) },
        state.sources, onBack, onOpen, asksForAccess = connection?.lacksAccess == true && home.hasWebUI == true, onEnable = { session.setEnabled(id, it) }, onRemove = { session.removeConnection(id) },
    )
}

/** @param asksForAccess whether to lead to the web UI to ask another Signal K server for access. */
@Composable
internal fun ConnectionDetails(
    id: String, connection: BoatConnection?, health: BoatConnection.Health?, devices: List<String>, sources: Sources, onBack: () -> Unit,
    onOpen: (Screen) -> Unit, asksForAccess: Boolean = false, onEnable: suspend (Boolean) -> Unit, onRemove: suspend () -> Unit,
) {
    val scope = rememberCoroutineScope()
    val failure = remember { Failure() }
    // An answer closes the form it is for, and not one of the same name on another boat.
    val form = remember { UUID.randomUUID().toString() }
    var isAsking by remember { mutableStateOf(false) }
    var isRemoving by remember { mutableStateOf(false) }
    var wasThere by remember { mutableStateOf(connection != null) }
    LaunchedEffect(connection == null) {
        // Someone removed it, or gave it another name somewhere else.
        if (connection == null && wasThere && !isRemoving) onBack()
        wasThere = connection != null
    }
    val menu: @Composable () -> Unit = { if (connection != null && !isRemoving) More { isAsking = true } }
    when {
        isRemoving -> Page({ Text(id) }, onBack) { Loading(Modifier.padding(it)) }
        connection == null || health == null || !connection.isEditable -> WithoutSettings(id, connection, onBack) { menu() }
        else -> ListPage(id, onBack, actions = { menu() }) {
            group(listOf(false, true)) { isSwitch, index ->
                if (isSwitch) Row("Enabled", index, 2, end = {
                    EnabledSwitch(connection, failure, Modifier.semantics { contentDescription = "Enabled" }) { _, isEnabled -> onEnable(isEnabled) }
                }) else SegmentedListItem(
                    ListItemDefaults.segmentedShapes(index, 2),
                    colors = ListItemDefaults.segmentedColors(containerColor = MaterialTheme.colorScheme.surfaceContainer),
                ) { HealthText(health) }
            }
            group(devices, title = "Devices", key = { it }) { source, index ->
                Row(sources.titleOf(source), index, devices.size, { onOpen(Screen.Device(source)) }, line = sources.lineOf(source)?.let { { Text(it) } })
            }
            single { Row("Settings", onClick = { onOpen(Screen.ConnectionSettings(form, id)) }) }
            if (asksForAccess) single { Row("Request access", onClick = { onOpen(Screen.Web(connection.page)) }) }
        }
    }
    if (isAsking) AlertDialog(
        onDismissRequest = { isAsking = false },
        title = { Text("Remove $id?") },
        text = { Text("Data that only comes from this connection stops arriving.") },
        confirmButton = {
            TextButton({
                isAsking = false
                isRemoving = true
                scope.launch {
                    if (failure.whenFailing("Couldn’t remove it") { onRemove() }) onBack() else isRemoving = false
                }
            }) { Text("Remove", color = MaterialTheme.colorScheme.error) }
        },
        dismissButton = { TextButton({ isAsking = false }) { Text("Cancel") } },
    )
    failure.Dialog()
}

/** Says why there is nothing to set. */
@Composable
internal fun WithoutSettings(id: String, connection: BoatConnection?, onBack: () -> Unit, menu: @Composable () -> Unit = {}) = Page({ Text(id) }, onBack, actions = { menu() }) {
    if (connection == null) Message("There’s no such connection", "It may have been removed.", Modifier.padding(it))
    else Message(
        "This connection is set up by hand",
        "Its settings are more than this page can show. Change it in the settings file, or in the standard admin UI.", Modifier.padding(it),
    )
}

@Composable
private fun More(onRemove: () -> Unit) = Box {
    var isOpen by remember { mutableStateOf(false) }
    IconButton({ isOpen = true }) { Icon(painterResource(R.drawable.ic_more), "More") }
    DropdownMenu(isOpen, { isOpen = false }) { DropdownMenuItem({ Text("Remove connection") }, { isOpen = false; onRemove() }) }
}

/** What went wrong with a change, until someone has read it. Several are read one after another. */
internal class Failure {
    private var all by mutableStateOf(emptyList<Pair<String, String>>())

    fun say(title: String, why: String) {
        // The same thing said twice is closed once.
        if (title to why !in all) all = all + (title to why)
    }

    /** Whether it went well. */
    suspend fun whenFailing(title: String, change: suspend () -> Unit): Boolean {
        try {
            change()
            return true
        } catch (error: IOException) {
            say(title, wordsFor(error))
            return false
        }
    }

    @Composable
    fun Dialog() = all.firstOrNull()?.let { (title, why) ->
        AlertDialog(
            onDismissRequest = { all = all.drop(1) }, title = { Text(title) }, text = { Text(why) },
            confirmButton = { TextButton({ all = all.drop(1) }) { Text("Close") } },
        )
    }
}

internal fun wordsFor(error: IOException) = (error as? ServerError)?.message ?: "Can’t reach Signal K."

/** Reads the connections each time the page opens and the boat is back, and leaves once this device may no longer see them. */
@Composable
internal fun KeepConnections(session: Session, onBack: () -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    val isOver = state.access?.isAdmin == false || state.connection == Connection.LOCKED || state.trouble != null
    val canLoad = state.connection == Connection.OPEN && state.access?.isAdmin == true
    LaunchedEffect(session, canLoad) { if (canLoad) session.loadConnections() }
    LaunchedEffect(isOver) { if (isOver) onBack() }
}

@Composable
internal fun Unread(session: Session, title: String, error: String?, onBack: () -> Unit) {
    val scope = rememberCoroutineScope()
    Page({ Text(title) }, onBack) {
        if (error == null) Loading(Modifier.padding(it))
        else Message("Couldn’t load the connections", error, Modifier.padding(it)) { Button({ scope.launch { session.loadConnections() } }) { Text("Try again") } }
    }
}
