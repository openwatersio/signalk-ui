package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.Heading
import io.openwaters.signalk.Message
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.RowIcon
import io.openwaters.signalk.core.SettingsFile
import io.openwaters.signalk.group
import io.openwaters.signalk.server.ALL_DATA_LOGS
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.dataLog
import io.openwaters.signalk.server.dataLogs
import java.io.IOException

/** Files that connections and plugins record, and how they're kept. */
@Composable
fun DataLogsPage(session: Session, file: SettingsFile, onClose: () -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    var answer by remember(session) { mutableStateOf<Answer<List<String>>?>(null) }
    var reads by remember { mutableIntStateOf(0) }
    val isConnecting = state.url == null && state.connection == Connection.CONNECTING
    LaunchedEffect(session, state.url, isConnecting, reads) {
        // The list stays while the boat is away.
        if (isConnecting || state.url == null && answer is Answer.Known) return@LaunchedEffect
        answer = try {
            Answer.Known(session.dataLogs())
        } catch (error: IOException) {
            Answer.Failed(error.words)
        }
    }

    /** The server changes folders as soon as the form is saved, so what was in the last one goes. */
    fun readAgain() {
        answer = null
        reads++
    }

    val saver = rememberFileSaver(session, "data-log")
    SettingsFormPage(
        session, file, onSaved = ::readAgain,
        under = {
            dataLogFiles(
                answer, { saver.saving == (if (it == null) ALL_DATA_LOGS else session.dataLog(it)) }, canSave = saver.saving == null,
                onRetry = ::readAgain, onAll = { saver.save(ALL_DATA_LOGS, "sk-logs.zip") },
            ) { saver.save(session.dataLog(it), it) }
        },
        onClose = onClose,
    )
    saver.Problem()
}

/** @param isSaving whether the one with this name is on its way, or all of them for none. */
private fun LazyListScope.dataLogFiles(
    answer: Answer<List<String>>?, isSaving: (String?) -> Boolean, canSave: Boolean, onRetry: () -> Unit, onAll: () -> Unit, onSave: (String) -> Unit,
) {
    val files = (answer as? Answer.Known)?.value.orEmpty()
    if (files.isEmpty()) {
        item { Heading("Files") }
        // A message fills and scrolls the page it is on, and this page scrolls by itself.
        val modifier = Modifier.height(IntrinsicSize.Min)
        item {
            if (answer is Answer.Known) Message("No data logs", "Enable “Keep a data log” for a connection or a plugin to record one.", modifier)
            else Unready(answer, "the data logs", onRetry, onEnable = {}, modifier)
        }
        return
    }
    val rows = listOf(null) + files
    group(rows, title = "Files") { name, index ->
        if (name == null) Row("Download all", index, rows.size, { if (canSave) onAll() }, end = { End(isSaving(null)) { RowIcon(R.drawable.ic_download) } })
        else Row(name, index, rows.size, end = {
            End(isSaving(name)) { IconButton({ onSave(name) }, enabled = canSave) { RowIcon(R.drawable.ic_download, "Download $name") } }
        })
    }
}
