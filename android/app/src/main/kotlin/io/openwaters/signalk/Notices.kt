package io.openwaters.signalk

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.core.BoatNotification
import io.openwaters.signalk.core.UrgentLevel
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.Session
import kotlinx.coroutines.delay
import kotlin.time.Duration.Companion.seconds

/** An alarm that nobody has acknowledged, and the boat it's on. */
private class Standing(val session: Session, val boat: String, val title: String, val notification: BoatNotification)

/**
 * What stands above every page: an alarm the main menu can't show, and a connection that is gone.
 *
 * @return whether anything does, and so takes the place of the space behind the clock.
 */
@Composable
@Suppress("ComposableNaming") // It draws, and says whether it did.
fun Notices(servers: Servers, open: Session, isAppOpen: Boolean, saysWhenLost: Boolean = isAppOpen, onAlarm: (Session, BoatNotification) -> Unit): Boolean {
    val sessions by servers.all.collectAsStateWithLifecycle()
    val alarms = sessions.flatMap { session ->
        val state by session.state.collectAsStateWithLifecycle()
        val saved by session.saved.collectAsStateWithLifecycle()
        // The open boat's count is on the main menu, which is little to go by for someone who looks at a web app.
        if (session == open && !isAppOpen || session != open && saved.isDemo) return@flatMap emptyList()
        state.notifications.ordered.filter { !it.isAcknowledged && it.level >= UrgentLevel.ALARM && !state.notifications.isClosed(it) }
            .map { Standing(session, saved.name, state.titleOf(it), it) }
    }.sortedByDescending { it.notification.level }
    // A web app keeps its own connection, and says so itself.
    val isLost = isLost(open) && !saysWhenLost
    if (alarms.isEmpty() && !isLost) return false
    val scheme = MaterialTheme.colorScheme
    // The clock and battery keep the page's color behind them, since they can't be read on every bar's.
    Surface(color = scheme.background) {
        Column(Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top))) {
            alarms.firstOrNull()?.let { alarm ->
                val level = alarm.notification.level
                Notice(
                    "${alarm.boat}: ${alarm.title}", scheme.error, scheme.onError, more = alarms.size - 1,
                    onClick = { onAlarm(alarm.session, alarm.notification) },
                    // One at a time, so an alarm that hasn't been read isn't closed with the one that has.
                    onClose = { alarm.session.close(alarm.notification) },
                ) { Icon(painterResource(level.icon), level.label) }
            }
            if (isLost) Notice("Can’t reach Signal K. Trying again…", scheme.surfaceContainerHighest, scheme.onSurface) {
                CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
            }
        }
    }
    return true
}

/** A connection that comes back within a moment isn't worth a word. */
@Composable
private fun isLost(session: Session): Boolean {
    val state by session.state.collectAsStateWithLifecycle()
    val isAway = state.connection != Connection.OPEN && state.connection != Connection.LOCKED && state.trouble == null
    var isLost by remember(session) { mutableStateOf(false) }
    LaunchedEffect(session, isAway) {
        if (isAway) delay(3.seconds)
        isLost = isAway
    }
    return isLost
}

@Composable
private fun Notice(
    text: String, color: Color, onColor: Color, more: Int = 0, onClick: (() -> Unit)? = null, onClose: (() -> Unit)? = null,
    icon: @Composable () -> Unit,
) {
    val content: @Composable () -> Unit = {
        Row(
            Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))
                .heightIn(min = 48.dp).padding(start = 16.dp, end = if (onClose == null) 16.dp else 4.dp).semantics { liveRegion = LiveRegionMode.Polite },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            icon()
            Column(Modifier.weight(1f).padding(vertical = 8.dp)) {
                Text(text, style = MaterialTheme.typography.bodyMedium)
                if (more > 0) Text("and $more more", style = MaterialTheme.typography.bodySmall)
            }
            if (onClose != null) IconButton(onClose) { Icon(painterResource(R.drawable.ic_close), contentDescription = "Close") }
        }
    }
    if (onClick == null) Surface(color = color, contentColor = onColor, content = content)
    else Surface(onClick, color = color, contentColor = onColor, content = content)
}
