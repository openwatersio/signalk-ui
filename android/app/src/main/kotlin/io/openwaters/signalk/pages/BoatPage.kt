package io.openwaters.signalk.pages

import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalConfiguration
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.BoatConnection
import io.openwaters.signalk.core.BoatSettings
import io.openwaters.signalk.deviceName
import io.openwaters.signalk.group
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.HousekeepingState
import io.openwaters.signalk.server.SavedServer
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.SessionState
import io.openwaters.signalk.single
import kotlinx.coroutines.launch
import java.util.UUID

/** How someone stands with a boat, and what they can do about it. */
internal class SignIn(saved: SavedServer, state: SessionState) {
    private val access = state.access
    /** The boat has a sign-in that was never used at this address, and so isn't sent there. */
    private val isStrange = state.url != null && saved.tokenFor(state.url) == null
    private val signIn = saved.signIns[state.url ?: saved.addresses.first()] ?: saved.signIns.values.firstOrNull()
    val canSignIn = (signIn == null || isStrange) && (access?.canSignIn == true || state.connection == Connection.LOCKED)
    val hasSession = signIn != null && !isStrange
    val isWaiting = canSignIn && saved.request != null
    val canAsk = canSignIn && !isWaiting && access?.canAsk == true
    val who = when {
        hasSession -> signedInAs(access?.name ?: signIn!!.user)
        isWaiting -> "Waiting for approval"
        canSignIn -> "Not signed in"
        access != null -> "Security is disabled, so nobody signs in"
        else -> "Not connected"
    }
}

/** An approved device is known to the server by an ID, which says nothing to anyone. */
internal fun signedInAs(name: String) = if (runCatching { UUID.fromString(name) }.isSuccess) "Approved by an admin" else "Signed in as $name"

private class Way(val title: String, val icon: Int, val onClick: () -> Unit)

/** Who is signed in to the boat, the units its values are shown in and, for an admin, its settings. */
@Composable
fun BoatPage(session: Session, onBack: () -> Unit, onOpen: (Screen) -> Unit) {
    val saved by session.saved.collectAsStateWithLifecycle()
    val state by session.state.collectAsStateWithLifecycle()
    val home by session.home.collectAsStateWithLifecycle()
    val house by session.housekeeping.collectAsStateWithLifecycle()
    val units by session.units.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    // The boat asked about stays the same if another opens meanwhile.
    var signingOut by remember { mutableStateOf<Session?>(null) }
    val photos = session.photos.collectAsStateWithLifecycle().value.photos
    LaunchedEffect(session, state.url) { session.loadUnits() }
    LaunchedEffect(session, state.url) { session.loadPhotos() }
    val signIn = SignIn(saved, state)
    val ways = listOfNotNull(
        if (signIn.isWaiting) Way("See the request", R.drawable.ic_person_add) { onOpen(Screen.Join(Joining.CLOSED)) } else null,
        if (signIn.canAsk) Way("Request access", R.drawable.ic_person_add) { onOpen(Screen.Join(Joining.ASKED)) } else null,
        if (signIn.canSignIn && !signIn.isWaiting) Way(WITH_PASSWORD, R.drawable.ic_key) { onOpen(Screen.SignIn) } else null,
        if (signIn.hasSession) Way("Sign out", R.drawable.ic_sign_out) { signingOut = session } else null,
    )
    ListPage(saved.name, onBack) {
        group(listOf(null) + ways) { way, index ->
            if (way == null) Row(signIn.who, index, ways.size + 1, icon = R.drawable.ic_account)
            else Row(way.title, index, ways.size + 1, way.onClick, way.icon)
        }
        units.choice?.currentName?.let { current ->
            single { Row("Preferred units", onClick = { onOpen(Screen.Units) }.takeIf { units.choice?.canChange == true }, icon = R.drawable.ic_units, line = { Text(current) }) }
        }
        // Without the plugin's photos there is nothing to choose between.
        home.background?.takeIf { photos.all.isNotEmpty() }?.let { background ->
            val name = nameOf(background.own, photos, hasDefault = state.access?.isOpen == false)
            single { Row("Background", onClick = { onOpen(Screen.Background) }, icon = R.drawable.ic_background, line = { Text(name) }) }
        }
        if (state.access?.isAdmin == true) when (home.hasWebUI) {
            true -> settings(session, state, home.serverVersion, house, hasPhotos = photos.all.isNotEmpty(), onOpen)
            false -> {
                // The pages the app draws itself need nothing installed on the boat.
                val drawn = BoatSettings.groups(isSecure = state.access?.isOpen != true, home.serverVersion).flatMap { it.pages }
                    .map { it.title to settingsScreen(it.address) }.filter { (_, screen) -> screen is Screen.Form }
                val rows = drawn + ("Standard admin UI" to Screen.StandardAdmin)
                group(rows) { (title, screen), index -> Row(title, index, rows.size, { onOpen(screen) }) }
            }
            null -> Unit
        }
    }
    signingOut?.let { leaving ->
        val name = leaving.saved.collectAsStateWithLifecycle().value.name
        AlertDialog(
            onDismissRequest = { signingOut = null },
            title = { Text("Sign out of $name?") },
            text = { Text("The boat stays in your list. What its web apps saved on this ${LocalConfiguration.current.deviceName} goes too.") },
            confirmButton = {
                TextButton({
                    signingOut = null
                    scope.launch { leaving.signOut() }
                }) { Text("Sign out", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton({ signingOut = null }) { Text("Cancel") } },
        )
    }
}

private fun LazyListScope.settings(session: Session, state: SessionState, version: String?, house: HousekeepingState, hasPhotos: Boolean, onOpen: (Screen) -> Unit) {
    val isSecure = state.access?.isOpen != true
    for (settings in BoatSettings.groups(isSecure, version)) {
        val first = if (settings.hasVersion) listOfNotNull(VERSION, RESTART.takeIf { isSecure }) else emptyList()
        // Without the plugin's photos there is no background to choose.
        val rows = first + settings.pages.filter { it.address != BACKGROUND || hasPhotos }
        group(rows, settings.title) { page, index ->
            val open = {
                onOpen(when (page.address) {
                    BACKGROUND -> Screen.DefaultBackground
                    "/settings/users" -> Screen.Users
                    "/settings/devices" -> Screen.AccessDevices
                    "/settings/priority" -> Screen.SourcePriority
                    "/settings/units" -> Screen.UnitPresets
                    BoatConnection.LIST_PAGE -> Screen.Connections
                    else -> settingsScreen(page.address)
                })
            }
            when (page) {
                VERSION -> Row(listOfNotNull(page.title, version).joinToString(" "), index, rows.size, open, line = house.housekeeping.serverLine?.let { { Text(it) } })
                RESTART -> RestartSignalK(session, page.title, house, isConnected = state.url != null, index, rows.size)
                // Someone's own has a row on this page too.
                else -> Row(page.title, index, rows.size, open, line = if (page.address == BACKGROUND) ({ Text("The default") }) else null)
            }
        }
    }
}

private const val BACKGROUND = "/settings/background"
private val VERSION = BoatSettings.Page("Signal K", BoatSettings.VERSION_PAGE)
/** Has no page. */
private val RESTART = BoatSettings.Page("Restart Signal K", "")
