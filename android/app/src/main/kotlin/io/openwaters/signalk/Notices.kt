package io.openwaters.signalk

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.Shape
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

/** The alarms to say something about, the most urgent first, and whether the boat is gone. */
private class Standings(val alarms: List<Standing>, val isLost: Boolean)

/**
 * @param hasOwn whether the open boat's alarms count, where nothing else on the page says that there are any.
 * @param saysWhenLost whether the page says so itself when the connection is gone.
 */
@Composable
private fun standingsOf(servers: Servers, open: Session, hasOwn: Boolean, saysWhenLost: Boolean): Standings {
    val sessions by servers.all.collectAsStateWithLifecycle()
    val alarms = sessions.flatMap { session ->
        val state by session.state.collectAsStateWithLifecycle()
        val saved by session.saved.collectAsStateWithLifecycle()
        if (session == open && !hasOwn || session != open && saved.isDemo) return@flatMap emptyList()
        state.notifications.ordered.filter { !it.isAcknowledged && it.level >= UrgentLevel.ALARM && !state.notifications.isClosed(it) }
            .map { Standing(session, saved.name, state.titleOf(it), it) }
    }.sortedByDescending { it.notification.level }
    return Standings(alarms, isLost = isLost(open) && !saysWhenLost)
}

/**
 * What stands above every page beside the main menu: an alarm the menu can't show, and a connection that is gone. The open
 * boat's count is on the menu, which is little to go by for someone who looks at a web app.
 *
 * @return whether anything does, and so takes the place of the space behind the clock.
 */
@Composable
@Suppress("ComposableNaming") // It draws, and says whether it did.
fun Notices(servers: Servers, open: Session, isAppOpen: Boolean, saysWhenLost: Boolean = isAppOpen, onAlarm: (Session, BoatNotification) -> Unit): Boolean {
    val now = standingsOf(servers, open, hasOwn = isAppOpen, saysWhenLost)
    if (now.alarms.isEmpty() && !now.isLost) return false
    // The clock and battery keep the page's color behind them, since they can't be read on every bar's.
    Surface(color = MaterialTheme.colorScheme.background) {
        Column(Modifier.windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Top))) {
            AlarmNotice(now.alarms, RectangleShape, onAlarm)
            if (now.isLost) LostNotice(RectangleShape)
        }
    }
    return true
}

/** The same at the foot of a phone's page, one line at a time. */
@Composable
fun PhoneNotice(servers: Servers, open: Session, hasOwn: Boolean, saysWhenLost: Boolean, isOverRow: Boolean, onAlarm: (Session, BoatNotification) -> Unit) {
    val now = standingsOf(servers, open, hasOwn, saysWhenLost)
    if (now.alarms.isEmpty() && !now.isLost) return
    val shape = MaterialTheme.shapes.large
    val inside = WindowInsets.safeDrawing.only(if (isOverRow) WindowInsetsSides.Horizontal else WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom)
    Box(Modifier.windowInsetsPadding(inside).padding(start = 12.dp, end = 12.dp, top = 4.dp, bottom = 8.dp)) {
        if (now.alarms.isEmpty()) LostNotice(shape) else AlarmNotice(now.alarms, shape, onAlarm)
    }
}

@Composable
private fun AlarmNotice(alarms: List<Standing>, shape: Shape, onAlarm: (Session, BoatNotification) -> Unit) {
    val alarm = alarms.firstOrNull() ?: return
    val level = alarm.notification.level
    Notice(
        "${alarm.boat}: ${alarm.title}", MaterialTheme.colorScheme.error, MaterialTheme.colorScheme.onError, shape, more = alarms.size - 1,
        onClick = { onAlarm(alarm.session, alarm.notification) },
        // One at a time, so an alarm that hasn't been read isn't closed with the one that has.
        onClose = { alarm.session.close(alarm.notification) },
    ) { Icon(painterResource(level.icon), level.label) }
}

@Composable
private fun LostNotice(shape: Shape) =
    Notice("Can’t reach Signal K. Trying again…", MaterialTheme.colorScheme.surfaceContainerHighest, MaterialTheme.colorScheme.onSurface, shape) {
        CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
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
    text: String, color: Color, onColor: Color, shape: Shape, more: Int = 0, onClick: (() -> Unit)? = null, onClose: (() -> Unit)? = null,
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
    if (onClick == null) Surface(shape = shape, color = color, contentColor = onColor, content = content)
    else Surface(onClick, shape = shape, color = color, contentColor = onColor, content = content)
}
