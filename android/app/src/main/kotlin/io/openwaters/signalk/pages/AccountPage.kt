package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalUriHandler
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.Appearance
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.RowIcon
import io.openwaters.signalk.Screen
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.deviceName
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.single
import kotlinx.coroutines.launch
import java.util.UUID

/** The open boat and who is signed in to it, and what is set for this device. */
@Composable
fun AccountPage(
    servers: Servers,
    session: Session,
    alerts: Alerts,
    onServer: (Session) -> Unit,
    onOpen: (Screen) -> Unit,
    appearance: Appearance,
    onAppearance: (Appearance) -> Unit,
) {
    val all by servers.all.collectAsStateWithLifecycle()
    val saved by session.saved.collectAsStateWithLifecycle()
    val state by session.state.collectAsStateWithLifecycle()
    val home by session.home.collectAsStateWithLifecycle()
    val units by session.units.collectAsStateWithLifecycle()
    val isAlerting by alerts.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val browser = LocalUriHandler.current
    // The boat asked about stays the same if another opens meanwhile.
    var signingOut by remember { mutableStateOf<Session?>(null) }
    var isSwitching by remember { mutableStateOf(false) }
    LaunchedEffect(session, state.url) { session.loadUnits() }
    val access = state.access
    // It has a sign-in that was never used at this address, and so isn't sent there.
    val isStrange = state.url != null && saved.tokenFor(state.url) == null
    val signIn = saved.signIns[state.url ?: saved.addresses.first()] ?: saved.signIns.values.firstOrNull()
    val canSignIn = (signIn == null || isStrange) && (access?.canSignIn == true || state.connection == Connection.LOCKED)
    val hasSession = signIn != null && !isStrange
    ListPage("Account") {
        val isWaiting = canSignIn && saved.request != null
        val canAsk = canSignIn && !isWaiting && access?.canAsk == true
        val hasSettings = access?.isAdmin == true && state.url != null && home.settings != null
        val current = units.choice?.currentName
        // Where the next row goes, after the boat's own and Servers.
        val next = if (current == null) 2 else 3
        val rows = next + (if (hasSettings) 1 else 0) + (if (canSignIn || hasSession) 1 else 0) + if (canAsk) 1 else 0
        single {
            Row(
                saved.name, count = rows, onClick = { isSwitching = true }.takeIf { all.size > 1 }, icon = R.drawable.ic_design,
                line = {
                    Text(
                        when {
                            hasSession -> signedInAs(access?.name ?: signIn.user)
                            isWaiting -> "Waiting for approval"
                            canSignIn -> "Not signed in"
                            access != null -> "Security is disabled, so nobody signs in"
                            else -> "Not connected"
                        },
                    )
                },
                end = if (all.size > 1) ({ RowIcon(R.drawable.ic_swap) }) else null,
            )
        }
        item { Row("Servers", 1, rows, { onOpen(Screen.Servers) }, R.drawable.ic_providers) }
        if (current != null) item {
            Row("Units", 2, rows, { onOpen(Screen.Units) }.takeIf { units.choice?.canChange == true }, R.drawable.ic_units, line = { Text(current) })
        }
        if (hasSettings) item { Row("Settings", next, rows, { onOpen(Screen.Settings) }, R.drawable.ic_settings) }
        if (isWaiting) item { Row("See the request", next, rows, { onOpen(Screen.Join(Joining.CLOSED)) }, R.drawable.ic_account) }
        else if (canSignIn) {
            if (canAsk) item { Row("Request access", next, rows, { onOpen(Screen.Join(Joining.ASKED)) }, R.drawable.ic_account) }
            item { Row(WITH_PASSWORD, rows - 1, rows, { onOpen(Screen.SignIn) }, R.drawable.ic_key) }
        }
        if (hasSession) item { Row("Sign out", rows - 1, rows, { signingOut = session }, R.drawable.ic_account) }
        single(title = "This device") {
            Row(
                "Alerts on this ${LocalConfiguration.current.deviceName}", onClick = { onOpen(Screen.Alerts) }, icon = R.drawable.ic_alerts,
                line = { Text(if (isAlerting) "On" else "Off") },
            )
        }
        single(title = "Appearance", footer = "Automatic follows the boat, then this device.") {
            Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap)) {
                Appearance.entries.forEachIndexed { index, option ->
                    Row(
                        option.label, index, Appearance.entries.size, { onAppearance(option) },
                        end = { RadioButton(option == appearance, onClick = null) }, isSelected = option == appearance,
                    )
                }
            }
        }
        single {
            Row(
                "Privacy policy", end = { RowIcon(R.drawable.ic_external, "Opens in the browser") },
                // A device without a browser has nowhere to open it.
                onClick = { try { browser.openUri(PRIVACY_POLICY) } catch (_: IllegalArgumentException) {} },
            )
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
    if (isSwitching) ServerSwitcher(servers, session, onServer, onServers = { onOpen(Screen.Servers) }) { isSwitching = false }
}

private const val PRIVACY_POLICY = "https://github.com/openwatersio/signalk-ui/blob/main/PRIVACY.md"

/** An approved device is known to the server by an ID, which says nothing to anyone. */
internal fun signedInAs(name: String) = if (runCatching { UUID.fromString(name) }.isSuccess) "Approved by an admin" else "Signed in as $name"
