package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.Row
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.Trouble

/** The boats, to go from one to another. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ServerSwitcher(servers: Servers, open: Session, onServer: (Session) -> Unit, onServers: () -> Unit, onClose: () -> Unit) {
    val all by servers.all.collectAsStateWithLifecycle()
    ModalBottomSheet(onClose, containerColor = MaterialTheme.colorScheme.background) {
        Column(
            Modifier.selectableGroup().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
        ) {
            all.forEachIndexed { index, session ->
                val saved by session.saved.collectAsStateWithLifecycle()
                Row(
                    saved.name, index, all.size, { onClose(); onServer(session) }, line = { ServerStatus(session, all) },
                    leading = { RadioButton(session == open, onClick = null) }, isSelected = session == open,
                )
            }
            TextButton({ onClose(); onServers() }, Modifier.padding(top = 8.dp)) { Text("Edit servers") }
        }
    }
}

/**
 * Where a boat stands, in one line.
 *
 * @param all the boats it's listed with. Two that go by the same name say their addresses too.
 */
@Composable
fun ServerStatus(session: Session, all: List<Session>) = Column {
    val saved by session.saved.collectAsStateWithLifecycle()
    val isShared = all.filter { it != session }.map { it.saved.collectAsStateWithLifecycle().value.name }.any { it.equals(saved.name, ignoreCase = true) }
    val state by session.state.collectAsStateWithLifecycle()
    val urgent = state.notifications.mostUrgent
    val isWrong = state.trouble != null || state.connection == Connection.LOST || state.connection == Connection.LOCKED
    // The demo connects only while it's open, and its alarms are nobody's to answer.
    val isResting = saved.isDemo && !isWrong
    if (isShared || isResting) Text(saved.addresses.first().substringAfter("://"))
    if (!isResting) Text(
        when {
            state.trouble == Trouble.AnotherBoat -> "Another boat answered"
            state.trouble != null -> "The certificate changed".takeIf { (state.trouble as Trouble.Certificate).isChanged } ?: "Can’t be reached"
            state.connection == Connection.LOCKED -> when {
                saved.request != null -> "Waiting for approval"
                state.wasSignedOut -> "Sign in again"
                else -> "Not signed in"
            }
            state.connection == Connection.LOST -> "Can’t be reached"
            state.connection == Connection.CONNECTING -> "Connecting…"
            else -> urgent?.let(state::titleOf) ?: "Connected"
        },
        color = if (isWrong) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
    )
}
