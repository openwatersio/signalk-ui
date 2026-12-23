package io.openwaters.signalk.pages

import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalConfiguration
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.Appearance
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.RowIcon
import io.openwaters.signalk.Screen
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.deviceName
import io.openwaters.signalk.group
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.single
import kotlinx.coroutines.launch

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
    val isAlerting by alerts.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var isSwitching by remember { mutableStateOf(false) }
    val access = state.access
    // It has a sign-in that was never used at this address, and so isn't sent there.
    val isStrange = saved.token != null && state.url != null && saved.tokenFor(state.url) == null
    val canSignIn = (saved.token == null || isStrange) && (access?.canSignIn == true || state.connection == Connection.LOCKED)
    val hasSession = saved.token != null && !isStrange
    ListPage("Account") {
        val rows = 2 + if (canSignIn || hasSession) 1 else 0
        single {
            Row(
                saved.name, count = rows, onClick = { isSwitching = true }.takeIf { all.size > 1 }, icon = R.drawable.ic_design,
                line = {
                    Text(
                        when {
                            hasSession -> "Signed in as ${access?.name.takeIf { saved.user?.startsWith("Signal K on") != true } ?: saved.user}"
                            canSignIn -> "Not signed in"
                            access != null -> "Security is off, so nobody signs in"
                            else -> "Not connected"
                        },
                    )
                },
                end = if (all.size > 1) ({ RowIcon(R.drawable.ic_swap) }) else null,
            )
        }
        item { Row("Servers", 1, rows, { onOpen(Screen.Servers) }, R.drawable.ic_providers) }
        if (canSignIn) item { Row("Sign in", 2, rows, { onOpen(Screen.SignIn) }, R.drawable.ic_account) }
        if (hasSession) item { Row("Sign out", 2, rows, { scope.launch { session.signOut() } }, R.drawable.ic_account) }
        single(title = "This device") {
            Row(
                "Alerts on this ${LocalConfiguration.current.deviceName}", onClick = { onOpen(Screen.Alerts) }, icon = R.drawable.ic_alerts,
                line = { Text(if (isAlerting) "On" else "Off") },
            )
        }
        group(
            Appearance.entries, title = "Appearance", footer = "Automatic follows the boat, then this device.",
        ) { option, index ->
            Row(
                option.label, index, Appearance.entries.size, { onAppearance(option) },
                end = { RadioButton(option == appearance, onClick = null) },
            )
        }
    }
    if (isSwitching) ServerSwitcher(servers, session, onServer, onServers = { onOpen(Screen.Servers) }) { isSwitching = false }
}
