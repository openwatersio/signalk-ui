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
import io.openwaters.signalk.Row
import io.openwaters.signalk.group
import io.openwaters.signalk.rememberNow
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.standing

/** Everything on the boat that needs someone, the most urgent first. */
@Composable
fun NotificationsPage(session: Session, onOpen: (String) -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    val now by rememberNow()
    val notifications = state.notifications.ordered
    // Without Signal K there is no telling, so it doesn't say that all is well.
    if (notifications.isEmpty()) return Page({ Text("Notifications") }) { inside ->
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
    }
}
