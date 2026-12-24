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
import io.openwaters.signalk.core.UrgentLevel
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.Session
import kotlinx.coroutines.delay
import kotlin.time.Duration.Companion.seconds

/**
 * What stands above every page: an alarm the main menu can't show, and a connection that is gone.
 *
 * @return whether anything does, and so takes the place of the space behind the clock.
 */
@Composable
@Suppress("ComposableNaming") // It draws, and says whether it did.
fun Notices(servers: Servers, open: Session, isFullScreen: Boolean, onAlarm: (Session) -> Unit): Boolean {
    val sessions by servers.all.collectAsStateWithLifecycle()
    // The open boat's count is on the main menu, which a web app covers.
    val alarms = sessions.filter { it != open || isFullScreen }.mapNotNull { session ->
        val state by session.state.collectAsStateWithLifecycle()
        val saved by session.saved.collectAsStateWithLifecycle()
        state.notifications.mostUrgent?.takeIf { it.level >= UrgentLevel.ALARM }?.let { Triple(session, saved.name, it) }
    }.maxByOrNull { it.third.level }
    // A web app keeps its own connection, and says so itself.
    val isLost = isLost(open) && !isFullScreen
    if (alarms == null && !isLost) return false
    val scheme = MaterialTheme.colorScheme
    // The clock and battery keep the page's color behind them, since they can't be read on every bar's.
    Surface(color = scheme.background) {
        Column(Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top))) {
            alarms?.let { (session, name, notification) ->
                Notice("$name: ${notification.title}", scheme.error, scheme.onError, onClick = { onAlarm(session) }) {
                    Icon(painterResource(notification.level.icon), notification.level.label)
                }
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
private fun Notice(text: String, color: Color, onColor: Color, onClick: (() -> Unit)? = null, icon: @Composable () -> Unit) {
    val content: @Composable () -> Unit = {
        Row(
            Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal))
                .heightIn(min = 48.dp).padding(horizontal = 16.dp, vertical = 8.dp).semantics { liveRegion = LiveRegionMode.Polite },
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            icon()
            Text(text, style = MaterialTheme.typography.bodyMedium)
        }
    }
    if (onClick == null) Surface(color = color, contentColor = onColor, content = content)
    else Surface(onClick, color = color, contentColor = onColor, content = content)
}
