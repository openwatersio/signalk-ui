package io.openwaters.signalk.pages

import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.R
import io.openwaters.signalk.ReadingText
import io.openwaters.signalk.Row
import io.openwaters.signalk.core.BoatData
import io.openwaters.signalk.core.Item
import io.openwaters.signalk.group
import io.openwaters.signalk.rememberNow
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.shownLength

@DrawableRes
private fun iconOf(group: String) = when (group) {
    "navigation" -> R.drawable.ic_navigation
    "environment" -> R.drawable.ic_environment
    "electrical" -> R.drawable.ic_electrical
    "propulsion" -> R.drawable.ic_propulsion
    "tanks" -> R.drawable.ic_tanks
    "steering" -> R.drawable.ic_steering
    "performance" -> R.drawable.ic_performance
    "communication" -> R.drawable.ic_communication
    "design" -> R.drawable.ic_design
    "sensors" -> R.drawable.ic_sensors
    "notifications" -> R.drawable.ic_notifications
    "providers" -> R.drawable.ic_providers
    else -> R.drawable.ic_folder
}

/** One level of the boat's data, or one value, whichever the path leads to. */
@Composable
fun DataPage(session: Session, path: String, onBack: (() -> Unit)?, onOpen: (String) -> Unit) {
    val state by session.data.collectAsStateWithLifecycle()
    val now by rememberNow()
    val data = state.data
    val boat by session.state.collectAsStateWithLifecycle()
    val notifications = boat.notifications.ordered.filter { path.isNotEmpty() && it.subject == path }
    // One can be about nothing the boat reports, such as a man overboard, and can't wait for the rest.
    if (data.items.isEmpty() && notifications.isNotEmpty()) return ValuePage(session, path, null, onBack)
    if (data.items.isEmpty()) {
        val error = state.error
        return Page({ Text(BoatData.levelName(path)) }, onBack) { inside ->
            when {
                error != null -> Message("Couldn’t load the boat’s data", error, Modifier.padding(inside)) {
                    Button(session::reloadData) { Text("Try again") }
                }
                state.isLoading -> Loading(Modifier.padding(inside))
                else -> Message("No data yet", "Data shows up here as connections and plugins send it.", Modifier.padding(inside))
            }
        }
    }
    val level = remember(data, path) { data.levelAt(path) }
    if (path.isNotEmpty() && level.levels.isEmpty() && level.values.isEmpty()) return ValuePage(session, path, level.own, onBack)
    val values = listOfNotNull(level.own) + level.values
    ListPage(BoatData.levelName(path), onBack) {
        about(notifications, boat::titleOf) { now }
        group(level.levels, key = { "level $it" }) { below, index ->
            Row(BoatData.levelName(below), index, level.levels.size, { onOpen(below) }, icon = if (path.isEmpty()) iconOf(below) else null)
        }
        group(values, key = { it.path }) { item, index ->
            // A value with levels below it can't open: this page is the one its path leads to.
            ValueRow(item, index, values.size, onClick = if (item.path == path) null else ({ onOpen(item.path) }))
        }
    }
}

@Composable
internal fun ValueRow(item: Item, index: Int, count: Int, name: String = item.leafName, onClick: (() -> Unit)?) {
    val parts = item.partsOf(item.reading)
    Row(
        name, index, count, onClick,
        line = if (item.reading.isTimedOut) ({ Text("Timed out", color = MaterialTheme.colorScheme.error) }) else null,
        value = { ReadingText(parts, MaterialTheme.typography.bodyLarge) },
        stacks = parts.shownLength > LONG,
    )
}

/** Past this many characters a value and its name can't share a line on a phone. */
private const val LONG = 16
