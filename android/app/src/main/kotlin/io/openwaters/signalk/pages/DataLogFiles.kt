package io.openwaters.signalk.pages

import android.app.Activity
import android.content.ActivityNotFoundException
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
import androidx.compose.runtime.DisposableEffect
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
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.withResumed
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
import io.openwaters.signalk.server.download
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.io.OutputStream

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

    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    /** The one on its way, by where it is on the boat. */
    var saving by remember { mutableStateOf<String?>(null) }
    /** Where the one that waits for a place is on this device. Android can start the app again while the system's screen is up. */
    var waiting by rememberSaveable { mutableStateOf<String?>(null) }
    /** Why one wasn't saved. It is empty when nobody said. */
    var problem by rememberSaveable { mutableStateOf<String?>(null) }

    DisposableEffect(lifecycle) {
        onDispose { if (lifecycle.currentState != Lifecycle.State.DESTROYED) waiting?.let { File(it).delete() } }
    }

    val saver = rememberLauncherForActivityResult(StartActivityForResult()) { result ->
        // Only a document the system's screen gave: another app could answer with a file of this app's own.
        val place = result.data?.data?.takeIf { result.resultCode == Activity.RESULT_OK && it.scheme == "content" }
        val kept = waiting?.let(::File)
        waiting = null
        if (place == null) kept?.delete()
        else if (kept != null) scope.launch {
            var isSaved = false
            // No other starts meanwhile: it would take this one's file away.
            saving = ""
            try {
                withContext(Dispatchers.IO) {
                    try {
                        kept.inputStream().use { context.fill(place, it) }
                    } catch (error: RuntimeException) {
                        // Whatever the app that holds the file throws comes through as it is.
                        throw IOException(error)
                    }
                    isSaved = true
                }
            } catch (_: IOException) {
                problem = ""
            } finally {
                withContext(NonCancellable + Dispatchers.IO) {
                    kept.delete()
                    if (!isSaved) context.discardEmpty(place)
                }
                saving = null
            }
        }
    }

    /** All of it comes before the system's screen, since the server names the zip as it sends it, and the app lets go of the boat while that screen is up. */
    fun save(path: String, name: String) {
        saving = path
        scope.launch {
            var kept: File? = null
            var isOffered = false
            try {
                val disposition = withContext(Dispatchers.IO) {
                    context.cacheDir.listFiles { it.name.startsWith(KEPT) }?.forEach(File::delete)
                    val file = keeping { File.createTempFile(KEPT, null, context.cacheDir) }
                    kept = file
                    Keeper(file).use { session.download(path, it) }
                }
                lifecycle.withResumed {
                    waiting = kept?.path
                    saver.launch(saverFor(nameFor("", disposition, "", name)))
                    isOffered = true
                }
            } catch (_: ActivityNotFoundException) {
                waiting = null
                problem = ""
            } catch (_: NotKept) {
                problem = ""
            } catch (error: IOException) {
                problem = error.words
            } finally {
                if (!isOffered) kept?.delete()
                saving = null
            }
        }
    }

    SettingsFormPage(
        session, file, onSaved = ::readAgain,
        under = {
            dataLogFiles(
                answer, { saving == (if (it == null) ALL_DATA_LOGS else session.dataLog(it)) }, canSave = saving == null,
                onRetry = ::readAgain, onAll = { save(ALL_DATA_LOGS, "sk-logs.zip") },
            ) { save(session.dataLog(it), it) }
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

/** What the names of files that wait for a place start with. */
private const val KEPT = "data-log"

/** This device had no room for it, which says nothing about the boat. */
private class NotKept(cause: IOException) : IOException(cause)

private inline fun <T> keeping(write: () -> T): T = try {
    write()
} catch (error: IOException) {
    throw NotKept(error)
}

private class Keeper(file: File) : OutputStream() {
    private val out = keeping(file::outputStream)
    override fun write(byte: Int) = keeping { out.write(byte) }
    override fun write(bytes: ByteArray, from: Int, length: Int) = keeping { out.write(bytes, from, length) }
    override fun close() = out.close()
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
