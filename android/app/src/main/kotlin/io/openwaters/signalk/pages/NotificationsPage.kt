package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.LevelIcon
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.Screen
import io.openwaters.signalk.group
import io.openwaters.signalk.rememberNow
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.single
import io.openwaters.signalk.standing

/** Everything on the boat that needs someone, the most urgent first. */
@Composable
fun NotificationsPage(session: Session, onOwnRequest: () -> Unit, onOpen: (Screen) -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    val saved by session.saved.collectAsStateWithLifecycle()
    val now by rememberNow()
    val notifications = state.notifications.ordered
    // Without Signal K there is no telling, so it doesn't say that all is well.
    val request = saved.request?.let { "Waiting for approval" to "To approve “${it.description}”" }
        ?: state.refusal?.let { it.text to "You can request access again." }
    val requests = state.requests.orEmpty()
    if (notifications.isEmpty() && request == null && requests.isEmpty() && state.requestsError == null) return Page({ Text("Notifications") }) { inside ->
        if (state.connection == Connection.OPEN && state.answersRequests && state.requests == null) Loading(Modifier.padding(inside))
        else if (state.connection == Connection.OPEN)
            Message("Nothing needs your attention", "Notifications show up here when something does.", Modifier.padding(inside))
        else Message("Waiting for Signal K", "Notifications show up here once it answers.", Modifier.padding(inside))
    }
    ListPage("Notifications") {
        group(notifications, key = { it.key }) { notification, index ->
            val answer = rememberAcknowledging(session)
            Answerable({ answer.send(notification) }.takeIf { state.canAcknowledge(notification) }) {
                Row(
                    state.titleOf(notification), index, notifications.size, { onOpen(Screen.Alarm(notification.key)) },
                    leading = { LevelIcon(notification.level, notification.isAcknowledged) },
                    line = {
                        Column {
                            Text(notification.standing(now))
                            answer.problem?.takeIf { state.canAcknowledge(notification) }?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                        }
                    },
                )
            }
        }
        val heading = "Access requests".takeIf { notifications.isNotEmpty() }
        state.requestsError?.let { why ->
            single(heading) {
                Row("Couldn’t load access requests", line = { Text(why) }, end = { TextButton(session::reloadRequests) { Text("Try again") } })
            }
        }
        group(requests, heading, key = { it.id }) { asking, index ->
            Row(asking.title, index, requests.size, { onOpen(Screen.Request(asking.id)) }, icon = asking.icon, line = { Text(asking.line) })
        }
        // This device's own, so it comes after what the boat says and isn't counted.
        if (request != null) single { Row(request.first, onClick = onOwnRequest, icon = R.drawable.ic_account, line = { Text(request.second) }) }
    }
}
