package io.openwaters.signalk.pages

import android.app.Activity
import android.content.ActivityNotFoundException
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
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
import androidx.lifecycle.withResumed
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.download
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.IOException
import java.io.OutputStream

/**
 * Saves files from the boat where someone chooses.
 *
 * @property saving the one on its way, by where it is on the boat. It is empty while it goes to its place on this device.
 * @property save takes where a file is on the boat, and a name for when the server gives none.
 */
internal class FileSaver(saving: State<String?>, private val problem: MutableState<String?>, val save: (path: String, name: String) -> Unit) {
    val saving by saving

    /** Says why one wasn't saved. */
    @Composable fun Problem() = problem.value?.let { why -> FileProblem("Couldn’t save the file", why) { problem.value = null } }
}

/** @param why empty when nobody said. */
@Composable
internal fun FileProblem(title: String, why: String, onClose: () -> Unit) = AlertDialog(
    onDismissRequest = onClose, title = { Text(title) }, text = why.ifEmpty { null }?.let { { Text(it) } },
    confirmButton = { TextButton(onClose) { Text("OK") } },
)

/** @param prefix what the names of this page's files start with while they wait for a place. */
@Composable
internal fun rememberFileSaver(session: Session, prefix: String): FileSaver {
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val saving = remember { mutableStateOf<String?>(null) }
    /** Where the one that waits for a place is on this device. Android can start the app again while the system's screen is up. */
    var waiting by rememberSaveable { mutableStateOf<String?>(null) }
    /** Why one wasn't saved. It is empty when nobody said. */
    val problem = rememberSaveable { mutableStateOf<String?>(null) }

    DisposableEffect(lifecycle) {
        onDispose { if (lifecycle.currentState != Lifecycle.State.DESTROYED) waiting?.let { File(it).delete() } }
    }

    val launcher = rememberLauncherForActivityResult(StartActivityForResult()) { result ->
        // Only a document the system's screen gave: another app could answer with a file of this app's own.
        val place = result.data?.data?.takeIf { result.resultCode == Activity.RESULT_OK && it.scheme == "content" }
        val kept = waiting?.let(::File)
        waiting = null
        if (place == null) kept?.delete()
        else if (kept != null) scope.launch {
            var isSaved = false
            // No other starts meanwhile: it would take this one's file away.
            saving.value = ""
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
                problem.value = ""
            } finally {
                withContext(NonCancellable + Dispatchers.IO) {
                    kept.delete()
                    if (!isSaved) context.discardEmpty(place)
                }
                saving.value = null
            }
        }
    }

    /** All of it comes before the system's screen, since the server names a zip as it sends it, and the app lets go of the boat while that screen is up. */
    fun save(path: String, name: String) {
        saving.value = path
        scope.launch {
            var kept: File? = null
            var isOffered = false
            try {
                val disposition = withContext(Dispatchers.IO) {
                    context.cacheDir.listFiles { it.name.startsWith(prefix) }?.forEach(File::delete)
                    val file = keeping { File.createTempFile(prefix, null, context.cacheDir) }
                    kept = file
                    Keeper(file).use { session.download(path, it) }
                }
                lifecycle.withResumed {
                    waiting = kept?.path
                    launcher.launch(saverFor(nameFor("", disposition, "", name)))
                    isOffered = true
                }
            } catch (_: ActivityNotFoundException) {
                waiting = null
                problem.value = ""
            } catch (_: NotKept) {
                problem.value = ""
            } catch (error: IOException) {
                problem.value = error.words
            } finally {
                if (!isOffered) kept?.delete()
                saving.value = null
            }
        }
    }
    return FileSaver(saving, problem, ::save)
}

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

/** What a row that fetches a file ends with. It is as large as a button, so those of every row are in line. */
@Composable
internal fun End(isBusy: Boolean, icon: @Composable () -> Unit) = Box(Modifier.size(48.dp), Alignment.Center) {
    if (isBusy) CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp) else icon()
}
