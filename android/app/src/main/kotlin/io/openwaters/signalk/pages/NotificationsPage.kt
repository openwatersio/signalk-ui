package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.Box
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.LevelIcon
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.AccessRequest
import io.openwaters.signalk.core.BoatNotification
import io.openwaters.signalk.core.Notice
import io.openwaters.signalk.group
import io.openwaters.signalk.rememberNow
import io.openwaters.signalk.server.Answer
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.single
import io.openwaters.signalk.standing
import kotlinx.coroutines.launch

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
    val house by session.housekeeping.collectAsStateWithLifecycle()
    val hasAccess = requests.isNotEmpty() || state.requestsError != null
    if (notifications.isEmpty() && request == null && !hasAccess && house.count == 0) return Page({ Text("Notifications") }) { inside ->
        val isChecking = state.answersRequests && state.requests == null || state.access?.isAdmin == true && house.housekeeping.isPending
        val checked = house.housekeeping.checking
        val scope = rememberCoroutineScope()
        when {
            state.connection != Connection.OPEN -> Message("Waiting for Signal K", "Notifications show up here once it answers.", Modifier.padding(inside))
            house.error != null -> Message("Couldn’t check the plugins", house.error, Modifier.padding(inside)) {
                Button({ scope.launch { session.reloadHousekeeping() } }) { Text("Try again") }
            }
            isChecking -> Loading(Modifier.padding(inside))
            checked != null -> Message("Checking $checked", "An error shows up here if it lasts a minute.", Modifier.padding(inside))
            else -> Message("Nothing needs your attention", "Notifications show up here when something does.", Modifier.padding(inside))
        }
    }
    // Each row says what it is, so the kinds share a group and have no headings.
    val entries = notifications.map(Entry::Boat) + listOfNotNull(state.requestsError?.let(Entry::NoRequests)) + requests.map(Entry::Asking) + house.rows.map(Entry::Own)
    val scope = rememberCoroutineScope()
    var isClearing by remember { mutableStateOf(false) }
    // Why Clear all left some.
    var uncleared by remember { mutableStateOf<String?>(null) }
    val clearable = state.clearable
    val clearAll = {
        isClearing = true
        uncleared = null
        scope.launch {
            val errors = session.clear(clearable)
            isClearing = false
            if (errors.isEmpty()) return@launch
            val reasons = errors.map(::whyNot).distinct()
            val what = if (errors.size == 1) "Couldn’t clear it" else "Couldn’t clear ${errors.size} notifications"
            uncleared = if (reasons.size == 1) "$what. ${reasons.single()}" else what
        }
    }
    ListPage("Notifications", actions = {
        // Only while something can be cleared.
        if (clearable.isNotEmpty()) Box {
            var isOpen by remember { mutableStateOf(false) }
            IconButton({ isOpen = true }) { Icon(painterResource(R.drawable.ic_more), "More") }
            DropdownMenu(isOpen, { isOpen = false }) {
                DropdownMenuItem({ Text("Clear all") }, { isOpen = false; clearAll() }, enabled = !isClearing)
            }
        }
    }) {
        group(entries, key = { it.key }) { entry, index ->
            when (entry) {
                is Entry.Boat -> {
                    val notification = entry.notification
                    val answering = rememberAnswering(session)
                    val answers = state.answersTo(notification)
                    Answerable(notification, answers, { answering.send(notification, it) }, { answering.give(notification, Answer.CLEAR) }) {
                        Row(
                            state.titleOf(notification), index, entries.size, { onOpen(Screen.Alarm(notification.key)) },
                            leading = { LevelIcon(notification.level, notification.isAcknowledged) },
                            line = {
                                Column {
                                    Text(notification.standing(now))
                                    answering.problem(answers)?.let { Text(it, color = MaterialTheme.colorScheme.error) }
                                }
                            },
                        )
                    }
                }
                is Entry.NoRequests -> Row("Couldn’t load access requests", index, entries.size, line = { Text(entry.why) }, end = { TextButton(session::reloadRequests) { Text("Try again") } })
                is Entry.Asking -> Row(entry.request.title, index, entries.size, { onOpen(Screen.Request(entry.request.id)) }, icon = entry.request.icon, line = { Text(entry.request.line) })
                is Entry.Own -> HousekeepingRow(session, house, entry.notice, isOpen = state.access?.isOpen == true, index, entries.size, onOpen)
            }
        }
        uncleared?.let { item { Text(it, Modifier.padding(horizontal = 16.dp, vertical = 6.dp), color = MaterialTheme.colorScheme.error) } }
        // This device's own, so it comes after what the boat says and isn't counted.
        if (request != null) single { Row(request.first, onClick = onOwnRequest, icon = R.drawable.ic_account, line = { Text(request.second) }) }
    }
}

/** A row of the list: the boat's, then access requests, then Signal K's own. */
private sealed interface Entry {
    val key: Any

    data class Boat(val notification: BoatNotification) : Entry { override val key get() = notification.key }
    data class NoRequests(val why: String) : Entry { override val key get() = "no requests" }
    data class Asking(val request: AccessRequest) : Entry { override val key get() = request.id }
    data class Own(val notice: Notice?) : Entry { override val key get() = notice?.let { "notice ${it.id}" } ?: "restart" }
}
