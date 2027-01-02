package io.openwaters.signalk.pages

import android.app.Activity
import android.content.ActivityNotFoundException
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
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
import io.openwaters.signalk.server.dispositionOf
import io.openwaters.signalk.server.download
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.io.IOException
import kotlin.time.Duration.Companion.seconds

/** Files that connections and plugins record, and how they're kept. */
@Composable
fun DataLogsPage(session: Session, file: SettingsFile, onClose: () -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    var answer by remember(session) { mutableStateOf<Answer<List<String>>?>(null) }
    var reads by remember { mutableIntStateOf(0) }
    val isConnecting = state.url == null && state.connection == Connection.CONNECTING
    LaunchedEffect(session, state.url, isConnecting, reads) {
        if (isConnecting) return@LaunchedEffect
        answer = try {
            Answer.Known(session.dataLogs())
        } catch (error: IOException) {
            // The list stays when the connection drops.
            answer as? Answer.Known ?: Answer.Failed(error.words)
        }
    }

    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    /** Where the file is on the boat that is waiting for a place, which outlasts the app while the system's screen is up. */
    var asked by rememberSaveable { mutableStateOf<String?>(null) }
    /** The one on its way. */
    var saving by remember { mutableStateOf<String?>(null) }
    /** Why one wasn't saved. It is empty when nobody said. */
    var problem by rememberSaveable { mutableStateOf<String?>(null) }

    fun save(path: String, place: Uri) {
        saving = path
        scope.launch {
            var hasCome = false
            var isSaved = false
            try {
                // The app let go of the boat while the system's screen was up.
                withTimeoutOrNull(10.seconds) { session.state.first { it.url != null } }
                session.download(path) {
                    hasCome = true
                    try {
                        context.fill(place, it)
                    } catch (error: RuntimeException) {
                        // Whatever the app that holds the file throws comes through as it is.
                        throw IOException(error)
                    }
                }
                isSaved = true
            } catch (error: IOException) {
                problem = if (hasCome) "" else error.words
            } finally {
                withContext(NonCancellable + Dispatchers.IO) { if (!isSaved) context.discardEmpty(place) }
                saving = null
            }
        }
    }

    val saver = rememberLauncherForActivityResult(StartActivityForResult()) { result ->
        // Only a document the system's screen gave: another app could answer with a file of this app's own.
        val place = result.data?.data?.takeIf { result.resultCode == Activity.RESULT_OK && it.scheme == "content" }
        val path = asked
        asked = null
        if (place != null && path != null) save(path, place)
    }

    fun ask(path: String, name: String) {
        asked = path
        try {
            saver.launch(saverFor(name))
        } catch (_: ActivityNotFoundException) {
            asked = null
            problem = ""
        }
    }

    /** The server names the zip after the boat and the time, and only as it sends it. */
    fun askForAll() {
        saving = ALL_DATA_LOGS
        scope.launch {
            val name = try {
                nameFor("", session.dispositionOf(ALL_DATA_LOGS), "application/zip", "sk-logs.zip")
            } catch (error: IOException) {
                problem = error.words
                null
            } finally {
                saving = null
            }
            if (name != null) ask(ALL_DATA_LOGS, name)
        }
    }

    SettingsFormPage(
        session, file, onSaved = { reads++ },
        under = {
            dataLogFiles(
                answer, { saving == (if (it == null) ALL_DATA_LOGS else session.dataLog(it)) }, canSave = saving == null,
                onRetry = { answer = null; reads++ }, onAll = ::askForAll,
            ) { ask(session.dataLog(it), it) }
        },
        onClose = onClose,
    )
    problem?.let { why ->
        AlertDialog(
            onDismissRequest = { problem = null }, title = { Text("Couldn’t save the file") }, text = why.ifEmpty { null }?.let { { Text(it) } },
            confirmButton = { TextButton({ problem = null }) { Text("OK") } },
        )
    }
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

/** As large as a button, so those of every row are in line. */
@Composable
private fun End(isSaving: Boolean, icon: @Composable () -> Unit) = Box(Modifier.size(48.dp), Alignment.Center) {
    if (isSaving) CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp) else icon()
}
