package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Column
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Row
import io.openwaters.signalk.core.BoatData
import io.openwaters.signalk.core.Item
import io.openwaters.signalk.core.Sources
import io.openwaters.signalk.core.reportedBy
import io.openwaters.signalk.core.timeOf
import io.openwaters.signalk.group
import io.openwaters.signalk.rememberNow
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.nameSource
import io.openwaters.signalk.single
import kotlinx.coroutines.launch
import java.io.IOException

/** What a device is, when it was last heard, and the way to its data. */
@Composable
fun DevicePage(session: Session, source: String, onBack: () -> Unit, onData: () -> Unit) {
    KeepConnections(session, onBack)
    val state by session.connections.collectAsStateWithLifecycle()
    val data by session.data.collectAsStateWithLifecycle()
    val now by rememberNow()
    val reported = remember(data.data, source) { data.data.reportedBy(source) }
    DeviceDetails(source, state.sources, reported.takeUnless { it.isEmpty() && data.isLoading }, now, onBack, onData) { session.nameSource(source, it) }
}

/** @param reported what it sends, or nothing before that is known. */
@Composable
internal fun DeviceDetails(source: String, sources: Sources, reported: List<Item>?, now: Long, onBack: () -> Unit, onData: () -> Unit, onName: suspend (String) -> Unit) {
    var isNaming by rememberSaveable { mutableStateOf(false) }
    val heard = when {
        reported == null -> "…"
        else -> reported.mapNotNull { it.reading.run { heardAt ?: timeOf(if (isTimedOut) lastTimestamp else timestamp) } }.maxOrNull()?.let { BoatData.ago((now - it).coerceAtLeast(0) / 1000.0) } ?: "Not since Signal K started"
    }
    val about = sources.detailsOf(source) + listOf("Source" to source, "Last heard" to heard)
    ListPage(sources.titleOf(source), onBack) {
        group(about, key = { it.first }) { (title, value), index ->
            Row(title, index, about.size, line = { Text(value, fontFamily = FontFamily.Monospace.takeIf { title == "Source" }) })
        }
        if (!reported.isNullOrEmpty()) single { Row("Data", onClick = onData, value = { Text("${reported.size}") }) }
        single { Row("Rename", onClick = { isNaming = true }, isAction = true) }
    }
    if (isNaming) Naming(sources.names[source].orEmpty(), sources.ownTitleOf(source), onName) { isNaming = false }
}

/** Names a device for everyone on the boat. Without a name it goes by its own. */
@Composable
private fun Naming(given: String, ownTitle: String, onName: suspend (String) -> Unit, onClose: () -> Unit) {
    val scope = rememberCoroutineScope()
    // Its name can still be on its way, and saving nothing in its place would take it away.
    var typed by rememberSaveable { mutableStateOf<String?>(null) }
    val name = typed ?: given
    var isSaving by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf<String?>(null) }
    AlertDialog(
        onDismissRequest = { if (!isSaving) onClose() },
        title = { Text("Rename") },
        text = {
            Column {
                OutlinedTextField(name, { typed = it }, label = { Text("Name") }, placeholder = { Text(ownTitle) }, singleLine = true, enabled = !isSaving)
                problem?.let {
                    Text("Couldn’t save. $it", Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = MaterialTheme.colorScheme.error)
                }
            }
        },
        confirmButton = {
            TextButton({
                if (name == given) return@TextButton onClose()
                isSaving = true
                problem = null
                scope.launch {
                    try {
                        onName(name)
                        onClose()
                    } catch (error: IOException) {
                        problem = wordsFor(error)
                    }
                    isSaving = false
                }
            }, enabled = !isSaving) { Text("Save") }
        },
        dismissButton = { TextButton(onClose, enabled = !isSaving) { Text("Cancel") } },
    )
}

/** Everything one device sends, as it says it, whichever source Signal K uses. */
@Composable
fun DeviceDataPage(session: Session, source: String, onBack: () -> Unit, onValue: (String) -> Unit) {
    KeepConnections(session, onBack)
    val data by session.data.collectAsStateWithLifecycle()
    val groups = remember(data.data, source) { data.data.reportedBy(source).groupBy { BoatData.groupName(BoatData.groupOf(it.path)) }.toSortedMap() }
    ListPage("Data", onBack) {
        for ((title, items) in groups) {
            val sorted = items.sortedWith(compareBy(String.CASE_INSENSITIVE_ORDER) { it.name })
            group(sorted, title, key = { it.path }) { item, index -> ValueRow(item, index, sorted.size, name = item.name) { onValue(item.path) } }
        }
    }
}
