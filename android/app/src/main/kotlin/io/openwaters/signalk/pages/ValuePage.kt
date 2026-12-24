package io.openwaters.signalk.pages

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.LevelIcon
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.R
import io.openwaters.signalk.ReadingText
import io.openwaters.signalk.Row
import io.openwaters.signalk.ago
import io.openwaters.signalk.core.BoatData
import io.openwaters.signalk.core.BoatNotification
import io.openwaters.signalk.core.Item
import io.openwaters.signalk.core.Reading
import io.openwaters.signalk.group
import io.openwaters.signalk.rememberNow
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.shownLength
import io.openwaters.signalk.single
import io.openwaters.signalk.standing
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * One value, and everything about it.
 *
 * @param item null when nothing reports it, which some notifications are about, such as a man overboard.
 */
@Composable
fun ValuePage(session: Session, path: String, item: Item?, onBack: (() -> Unit)?) {
    val state by session.state.collectAsStateWithLifecycle()
    val now by rememberNow()
    val notifications = state.notifications.ordered.filter { it.subject == path }
    val title = item?.name ?: notifications.firstOrNull()?.let(state::subjectNameOf) ?: BoatData.levelName(path)
    if (item == null && notifications.isEmpty()) return Page({ Text(title) }, onBack) {
        Message("Nothing is reporting this", "It may have stopped, or never started.", Modifier.padding(it))
    }
    ListPage(title, onBack) {
        if (item != null) item { Reading(item, now) }
        about(notifications, state::titleOf) { now }
        if (item == null) return@ListPage
        val sources = item.values.entries.sortedWith(compareBy({ it.key != item.source }, { it.key }))
        group(
            sources, title = if (sources.size == 1) "Source" else "Sources",
            footer = "Signal K uses one at a time.".takeIf { sources.size > 1 }, key = { it.key },
        ) { (source, reading), index ->
            val parts = item.partsOf(reading)
            Row(
                source, index, sources.size, stacks = parts.shownLength > 12 || source.length > 18,
                line = { Standing(reading, now, isInUse = source == item.source && sources.size > 1) },
                value = { ReadingText(parts, MaterialTheme.typography.bodyLarge, MaterialTheme.colorScheme.onSurface) },
            )
        }
        single { RawData(item) }
    }
}

@Composable
private fun Reading(item: Item, now: Long) = Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp)) {
    ReadingText(item.partsOf(item.reading), MaterialTheme.typography.displaySmall)
    if (item.reading.isTimedOut) TimedOut(item.reading, now)
    item.meta?.description?.let {
        Text(it, Modifier.padding(top = 8.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** What is wrong with the thing a page is about. */
fun LazyListScope.about(notifications: List<BoatNotification>, titleOf: (BoatNotification) -> String, now: () -> Long) =
    group(notifications, key = { it.key }) { notification, index ->
        Row(
            titleOf(notification), index, notifications.size, leading = { LevelIcon(notification.level, notification.isAcknowledged) },
            line = { Text(notification.standing(now())) },
        )
    }

@Composable
private fun TimedOut(reading: Reading, now: Long) = Text(
    listOfNotNull("Timed out", reading.lastHeard(now)?.let { "last heard $it" }).joinToString(" · "), color = MaterialTheme.colorScheme.error,
)

@Composable
private fun Standing(reading: Reading, now: Long, isInUse: Boolean) =
    if (reading.isTimedOut) TimedOut(reading, now)
    else Text(listOfNotNull("In use".takeIf { isInUse }, reading.lastHeard(now)).joinToString(" · "))

/** When it arrived here, or what its own time says until it has. */
private fun Reading.lastHeard(now: Long) = heardAt?.let { BoatData.ago((now - it).coerceAtLeast(0) / 1000.0) } ?: ago(if (isTimedOut) lastTimestamp else timestamp, now)

@Composable
private fun RawData(item: Item) {
    var isOpen by rememberSaveable { mutableStateOf(false) }
    Row(
        "Raw data", onClick = { isOpen = !isOpen },
        end = {
            Icon(painterResource(R.drawable.ic_expand), if (isOpen) "Close" else "Open", Modifier.rotate(if (isOpen) 180f else 0f))
        },
        line = if (!isOpen) null else ({
            SelectionContainer {
                Text(rawData(item), Modifier.horizontalScroll(rememberScrollState()).padding(top = 8.dp), fontFamily = FontFamily.Monospace)
            }
        }),
    )
}

private val pretty = Json {
    prettyPrint = true
    @OptIn(kotlinx.serialization.ExperimentalSerializationApi::class)
    prettyPrintIndent = "  "
}

private fun rawData(item: Item): String {
    fun JsonObject.withText(key: String, text: String?) = if (text == null) this else JsonObject(this + (key to JsonPrimitive(text)))
    fun json(reading: Reading) = JsonObject(mapOf("value" to reading.value)).withText("timestamp", reading.timestamp)
    var raw = JsonObject(mapOf("path" to JsonPrimitive(item.path), "value" to item.value))
        .withText("\$source", item.source).withText("timestamp", item.reading.timestamp)
    item.meta?.let { raw = JsonObject(raw + ("meta" to it.fields)) }
    return pretty.encodeToString(JsonObject.serializer(), JsonObject(raw + ("values" to JsonObject(item.values.mapValues { json(it.value) }))))
}
