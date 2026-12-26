package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.Notice
import io.openwaters.signalk.group
import io.openwaters.signalk.server.HousekeepingState
import io.openwaters.signalk.server.Restart
import io.openwaters.signalk.server.Session
import kotlinx.coroutines.launch
import java.io.IOException

/** What Signal K itself needs an admin for. Each leads to the web UI's page for it. */
fun LazyListScope.housekeeping(session: Session, state: HousekeepingState, isOpen: Boolean, title: String?, onOpen: (Screen) -> Unit) {
    val names = state.waitingForRestart
    // The restart comes first, since one finishes any number of changes.
    val rows = listOfNotNull(names?.let { null to it }) + state.notices.map { it to null }
    group(rows, title, key = { (notice) -> notice?.let { "notice ${it.id}" } ?: "restart" }) { (notice, waiting), index ->
        if (notice != null) NoticeRow(session, notice, index, rows.size) { onOpen(Screen.Web(notice.page)) }
        else RestartRow(session, waiting!!, state.restart, isOpen, index, rows.size)
    }
}

@Composable
private fun NoticeRow(session: Session, notice: Notice, index: Int, count: Int, onOpen: () -> Unit) {
    val scope = rememberCoroutineScope()
    var problem by remember { mutableStateOf<String?>(null) }
    val dismiss = SwipeAction("Dismiss", R.drawable.ic_close, isMain = false) {
        problem = null
        scope.launch {
            try {
                session.dismiss(notice)
            } catch (error: IOException) {
                problem = "Couldn’t dismiss it. ${error.message.orEmpty()}"
            }
        }
    }
    Swipeable(if (notice.canDismiss) listOf(dismiss) else emptyList()) {
        Row(notice.title, index, count, onOpen, icon = notice.icon, line = {
            Column {
                notice.line?.let { Text(it) }
                problem?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            }
        })
    }
}

private val Notice.icon get() = when (kind) {
    Notice.Kind.INSTALLS, Notice.Kind.FAILING -> R.drawable.ic_plugin
    Notice.Kind.UPDATES -> R.drawable.ic_update
    Notice.Kind.HISTORY -> R.drawable.ic_history
}

/** Asks before restarting, then says how that goes until Signal K is back. */
@Composable
private fun RestartRow(session: Session, names: String, restart: Restart?, isOpen: Boolean, index: Int, count: Int) {
    var isAsking by rememberSaveable { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    val line = @Composable { Text(names) }
    if (restart == Restart.Asking || restart == Restart.Waiting || restart == Restart.Slow) Row(
        if (restart == Restart.Asking) "Asking Signal K to restart…" else "Restarting Signal K…", index, count,
        leading = { CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp) }, line = line,
    )
    // Signal K refuses everyone while security is off.
    else if (isOpen) Row("Restart Signal K yourself to finish", index, count, icon = R.drawable.ic_restart, line = line)
    else Row("Restart Signal K to finish", index, count, { isAsking = true }, icon = R.drawable.ic_restart, line = line)
    if (isAsking) AlertDialog(
        onDismissRequest = { isAsking = false },
        title = { Text("Restart Signal K?") },
        text = { Text("Instruments, alarms and anything else that uses Signal K stop working until it’s back, usually in less than a minute.") },
        confirmButton = { TextButton({ isAsking = false; scope.launch { session.restartServer() } }) { Text("Restart") } },
        dismissButton = { TextButton({ isAsking = false }) { Text("Cancel") } },
    )
}

/** What someone has to know when a restart doesn't go by itself. */
@Composable
fun RestartDialogs(session: Session, restart: Restart?) {
    val (title, text) = when (restart) {
        Restart.Slow -> "Restarting Signal K…" to "This is taking longer than usual. If nothing on your boat starts Signal K automatically, start it by hand."
        Restart.Refused -> "Restart Signal K yourself" to "Signal K only restarts itself when security is enabled. Restart it the way you normally do."
        is Restart.Failed -> "Couldn’t restart Signal K" to restart.why
        Restart.Asking, Restart.Waiting, null -> return
    }
    AlertDialog(
        onDismissRequest = session::forgetRestart, title = { Text(title) }, text = { Text(text) },
        confirmButton = { TextButton(session::forgetRestart) { Text("Close") } },
    )
}
