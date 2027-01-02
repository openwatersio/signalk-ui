package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.Row
import io.openwaters.signalk.core.Plugin
import io.openwaters.signalk.core.ServerLog
import io.openwaters.signalk.core.about
import io.openwaters.signalk.core.bool
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import io.openwaters.signalk.group
import io.openwaters.signalk.server.PluginRecording
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.keepsPluginLogs
import io.openwaters.signalk.server.serverLog
import io.openwaters.signalk.server.setPluginRecording
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.IOException

/** What the server logs about one plugin, and what it records for it. The web's is src/pages/LogPage.tsx. */
@Composable
fun PluginLogPage(session: Session, id: String, onBack: () -> Unit) {
    AdminsOnly(session, onBack)
    val state by session.plugins.collectAsStateWithLifecycle()
    val log by remember(session) { session.serverLog() }.collectAsStateWithLifecycle(ServerLog())
    // The server keeps no plugin's data log while this is off, so the switch waits for the answer.
    val keepsLogs by produceState<Boolean?>(null, session) {
        while (value == null) {
            try { value = session.keepsPluginLogs() } catch (_: IOException) { delay(ASK_AGAIN_MS) }
        }
    }
    PluginLog(state.plugins.all.find { it.id == id }, state.plugins.isPending, state.error, log, keepsLogs, onBack) { pluginId, recording, isOn ->
        session.setPluginRecording(pluginId, recording, isOn)
    }
}

private const val ASK_AGAIN_MS = 5_000L

/** @param keepsLogs whether the server keeps any plugin's data log, and nothing until it has said. */
@Composable
internal fun PluginLog(
    plugin: Plugin?, isPending: Boolean, error: String?, log: ServerLog, keepsLogs: Boolean?, onBack: () -> Unit,
    onRecord: suspend (pluginId: String, recording: PluginRecording, isOn: Boolean) -> Unit,
) {
    val installed = plugin?.installed ?: return Page({}, onBack) {
        when {
            isPending && error != null -> Message("Couldn’t load your plugins", error, Modifier.padding(it))
            isPending -> Loading(Modifier.padding(it))
            else -> Message("Not installed", null, Modifier.padding(it))
        }
    }
    val failure = remember { Failure() }
    val scope = rememberCoroutineScope()
    var everything by rememberSaveable { mutableStateOf(false) }
    val lines = remember(log.lines, everything, plugin.id, installed.pluginId) { if (everything) log.lines else log.lines.about(plugin.id, installed.pluginId) }
    // A plugin that can't run here has no options to save.
    val running = installed.plugin.takeUnless { installed.cantRun }
    val pluginId = installed.pluginId
    // A save replaces all of a plugin's options, so neither switch changes while one saves.
    var saving by remember { mutableStateOf<Pair<PluginRecording, Boolean>?>(null) }
    @Composable fun Recording(recording: PluginRecording, label: String, isOn: Boolean, isEnabled: Boolean = true) = Switch(
        saving?.takeIf { it.first == recording }?.second ?: isOn, enabled = isEnabled && saving == null, modifier = Modifier.semantics { contentDescription = label },
        onCheckedChange = {
            saving = recording to it
            scope.launch {
                failure.whenFailing("Couldn’t save") { onRecord(pluginId!!, recording, it) }
                saving = null
            }
        },
    )
    val rows = listOfNotNull<@Composable (Int, Int) -> Unit>(
        { index, count -> Row("Show the whole server log", index, count, end = { Switch(everything, { everything = it }, Modifier.semantics { contentDescription = "Show the whole server log" }) }) },
        if (running == null || pluginId == null) null else { index, count ->
            Row("Debug logging", index, count, line = { Text("Useful when reporting a problem") }, end = {
                Recording(PluginRecording.DEBUG, "Debug logging", running["data"]["enableDebug"].bool == true)
            })
        },
        // Signal K keeps no data log for a WebAssembly plugin, and takes the switch without saying so.
        if (running == null || pluginId == null || running["type"].string == "wasm") null else { index, count ->
            Row("Keep a data log", index, count, line = { Text(if (keepsLogs == false) "Disabled in Settings › Data logs" else "Hourly files that can fill the disk") }, end = {
                Recording(PluginRecording.DATA_LOG, "Keep a data log", keepsLogs != false && running["data"]["enableLogging"].bool == true, isEnabled = keepsLogs == true)
            })
        },
    )
    ListPage("${plugin.name} log", onBack) {
        group(rows) { row, index -> row(index, rows.size) }
        when {
            // Without a connection, having no lines says nothing about the log.
            lines.isEmpty() && !log.isLive -> item { Loading() }
            lines.isEmpty() -> item { Message("Nothing logged lately", "New messages appear here as they happen.", Modifier.fillParentMaxHeight(0.5f)) }
            // The newest is first, where someone looks without scrolling. The keys hold the place of someone who reads further down.
            else -> items(lines.size, key = { lines[lines.lastIndex - it].id }) { index ->
                val line = lines[lines.lastIndex - index]
                Text(
                    buildAnnotatedString {
                        withStyle(SpanStyle(color = MaterialTheme.colorScheme.onSurfaceVariant)) { append(line.time) }
                        append("  ")
                        append(line.text)
                    },
                    Modifier.padding(start = 16.dp, end = 16.dp, top = if (index == 0) 16.dp else 4.dp),
                    color = if (line.isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
                    fontFamily = FontFamily.Monospace, style = MaterialTheme.typography.bodySmall,
                )
            }
        }
    }
    failure.Dialog()
}
