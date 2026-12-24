package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.LevelIcon
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.group
import io.openwaters.signalk.rememberNow
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.single
import io.openwaters.signalk.standing

/** Everything on the boat that needs someone, the most urgent first. */
@Composable
fun NotificationsPage(session: Session, onRequest: () -> Unit, onOpen: (String) -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    val saved by session.saved.collectAsStateWithLifecycle()
    val now by rememberNow()
    val notifications = state.notifications.ordered
    // Without Signal K there is no telling, so it doesn't say that all is well.
    val request = saved.request?.let { "Waiting for an admin" to "To approve “${it.description}”" }
        ?: state.refusal?.let { it.text to "You can request access again." }
    if (notifications.isEmpty() && request == null) return Page({ Text("Notifications") }) { inside ->
        if (state.connection == Connection.OPEN)
            Message("Nothing needs your attention", "Notifications show up here when something does.", Modifier.padding(inside))
        else Message("Waiting for Signal K", "Notifications show up here once it answers.", Modifier.padding(inside))
    }
    ListPage("Notifications") {
        group(notifications, key = { it.key }) { notification, index ->
            Row(
                state.titleOf(notification), index, notifications.size, { onOpen(notification.subject) },
                leading = { LevelIcon(notification.level, notification.isAcknowledged) }, line = { Text(notification.standing(now)) },
            )
        }
        // This device's own, so it comes after what the boat says and isn't counted.
        if (request != null) single { Row(request.first, onClick = onRequest, icon = R.drawable.ic_account, line = { Text(request.second) }) }
    }
}
