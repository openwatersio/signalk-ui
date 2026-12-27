package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.CenteredPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.MainButton
import io.openwaters.signalk.Page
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
        if (notice != null) NoticeRow(session, notice, state.undismissed[notice.id], index, rows.size) { onOpen(if (notice.canDismiss) Screen.Notice(notice.id) else Screen.Web(notice.page)) }
        else RestartRow(session, waiting!!, state.restart, isOpen, index, rows.size)
    }
}

@Composable
private fun NoticeRow(session: Session, notice: Notice, problem: String?, index: Int, count: Int, onOpen: () -> Unit) {
    val scope = rememberCoroutineScope()
    val dismiss = SwipeAction("Dismiss", R.drawable.ic_close, isMain = false) {
        scope.launch {
            try {
                session.dismiss(notice)
            } catch (_: IOException) {
                // The row says why once it is back.
            }
        }
    }
    Swipeable(if (notice.canDismiss) listOf(dismiss) else emptyList()) {
        Row(notice.title, index, count, onOpen, icon = notice.icon, line = {
            Column {
                notice.line?.let { Text(it) }
                problem?.let { Text("Couldn’t dismiss it. $it", color = MaterialTheme.colorScheme.error) }
            }
        })
    }
}

/** What the web's menu calls the place a page of it is in. */
fun webPlace(page: String) = if (page.startsWith("/plugins")) "Plugins" else "Settings"

/** A notice that can be dismissed, as an alarm has a page with its answers. It closes once the problem is gone, here or anywhere. */
@Composable
fun NoticePage(session: Session, id: String, onBack: () -> Unit, onWeb: (String) -> Unit) {
    val state by session.housekeeping.collectAsStateWithLifecycle()
    val current = state.notices.find { it.id == id }
    // What it said stays while the page closes.
    var last by remember { mutableStateOf(current) }
    if (current != null) last = current
    var isBusy by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    // Its row is gone while the server is asked, and comes back when that fails.
    val isOver = current == null && !isBusy && !state.housekeeping.isPending
    LaunchedEffect(isOver) { if (isOver) onBack() }
    val notice = last ?: return Page({}, onBack) { inside -> Loading(Modifier.padding(inside)) }
    CenteredPage(
        notice.title, notice.line, onBack,
        picture = { Icon(painterResource(notice.icon), null, Modifier.padding(bottom = 16.dp).size(72.dp), tint = MaterialTheme.colorScheme.primary) },
        below = {
            Column(Modifier.padding(horizontal = 24.dp).widthIn(max = 400.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                state.undismissed[id]?.takeIf { !isBusy }?.let {
                    Text("Couldn’t dismiss it. $it", Modifier.padding(bottom = 4.dp), color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center)
                }
                MainButton("Dismiss", {
                    isBusy = true
                    scope.launch {
                        try {
                            session.dismiss(notice)
                        } catch (_: IOException) {
                            // The page says why.
                        } finally {
                            isBusy = false
                        }
                    }
                }, isBusy)
            }
        },
    ) { TextButton({ onWeb(notice.page) }) { Text(webPlace(notice.page)) } }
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
    val line = @Composable { Text(names) }
    val progress = restart.progress
    if (progress != null) Row(progress, index, count, leading = { RestartSpinner() }, line = line)
    // Signal K refuses everyone while security is off.
    else if (isOpen) Row("Restart Signal K yourself to finish", index, count, icon = R.drawable.ic_restart, line = line)
    else Row("Restart Signal K to finish", index, count, { isAsking = true }, icon = R.drawable.ic_restart, line = line)
    if (isAsking) RestartQuestion(session) { isAsking = false }
}

/** Restarts Signal K at any time, unless that would cut off something being installed. */
@Composable
fun RestartSignalK(session: Session, title: String, house: HousekeepingState, isConnected: Boolean, index: Int, count: Int) {
    var isAsking by rememberSaveable { mutableStateOf(false) }
    val progress = house.restart.progress
    if (progress != null) Row(progress, index, count, end = { RestartSpinner() })
    else Row(title, index, count, { isAsking = true }.takeIf { isConnected && !house.housekeeping.isChanging })
    if (isAsking) RestartQuestion(session) { isAsking = false }
}

/** What a restart that may still come back by itself says. */
private val Restart?.progress get() = when (this) {
    Restart.Asking -> "Asking Signal K to restart…"
    Restart.Waiting, Restart.Slow -> "Restarting Signal K…"
    Restart.Refused, is Restart.Failed, null -> null
}

@Composable
private fun RestartSpinner() = CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp)

@Composable
private fun RestartQuestion(session: Session, onClose: () -> Unit) {
    val scope = rememberCoroutineScope()
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text("Restart Signal K?") },
        text = { Text("Instruments, alarms and anything else that uses Signal K stop working until it’s back, usually in less than a minute.") },
        confirmButton = { TextButton({ onClose(); scope.launch { session.restartServer() } }) { Text("Restart") } },
        dismissButton = { TextButton(onClose) { Text("Cancel") } },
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
