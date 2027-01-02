package io.openwaters.signalk.pages

import android.content.ActivityNotFoundException
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.OpenDocument
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.Footer
import io.openwaters.signalk.Heading
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.RowIcon
import io.openwaters.signalk.core.Backups
import io.openwaters.signalk.core.RestoreStatus
import io.openwaters.signalk.core.progress
import io.openwaters.signalk.group
import io.openwaters.signalk.server.CheckedBackup
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.UnreadableFile
import io.openwaters.signalk.server.backup
import io.openwaters.signalk.server.checkBackup
import io.openwaters.signalk.server.restore
import io.openwaters.signalk.single
import io.openwaters.signalk.steady
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.io.FileNotFoundException
import java.io.IOException
import androidx.compose.foundation.layout.Row as Line

/** Saves what the boat's server keeps to a file, and puts back what someone chooses from one. */
@Composable
fun BackupsPage(session: Session, onBack: () -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    // How a restore goes is only heard while someone follows this.
    session.housekeeping.collectAsStateWithLifecycle()
    val status by session.restoreStatus.collectAsStateWithLifecycle()
    var wasAdmin by remember { mutableStateOf(false) }
    LaunchedEffect(state.access, state.isClosed) {
        // Someone signed out, or may no longer change the boat's settings.
        val access = state.access
        if (state.isClosed || access?.isAdmin == false || access == null && wasAdmin) onBack()
        wasAdmin = access?.isAdmin == true
    }

    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val saver = rememberFileSaver(session, "backup")
    var hasPlugins by rememberSaveable { mutableStateOf(false) }
    // These are kept when Android makes the page again, such as at sunset, since the boat goes on with a restore.
    var checked by rememberSaveable(stateSaver = CHECKED) { mutableStateOf<CheckedBackup?>(null) }
    var chosen by rememberSaveable { mutableStateOf(emptyList<String>()) }
    /** Whether the boat took on the restore, so that what it says is about this one. */
    var isSent by rememberSaveable { mutableStateOf(false) }
    var isChecking by remember { mutableStateOf(false) }
    var isSending by remember { mutableStateOf(false) }
    /** What didn't work, and why. */
    var problem by rememberSaveable { mutableStateOf<Pair<String, String>?>(null) }

    fun take(file: Uri) {
        isChecking = true
        scope.launch {
            try {
                // Only a document the system's screen gave: another app could answer with a file of this app's own.
                if (file.scheme != "content") throw UnreadableFile(FileNotFoundException())
                val name = withContext(Dispatchers.IO) { context.nameOf(file) }.orEmpty()
                // The server stops reading a file it won't take, and a large one would then end as a lost connection.
                if (!Backups.isName(name)) problem = UNREAD to NAMED
                else {
                    // The app let go of the boat while the system's screen was up.
                    withTimeoutOrNull(RECONNECT_MS) { session.state.first { it.url != null } }
                    val found = session.checkBackup(name) { context.contentResolver.openInputStream(file) ?: throw FileNotFoundException() }
                    chosen = found.names
                    isSent = false
                    checked = found
                }
            } catch (_: UnreadableFile) {
                problem = UNREAD to ""
            } catch (error: IOException) {
                problem = UNREAD to error.words
            } finally {
                isChecking = false
            }
        }
    }

    fun restore(from: CheckedBackup) {
        isSent = false
        isSending = true
        scope.launch {
            try {
                session.restore(from, chosen)
                isSent = true
            } catch (error: IOException) {
                problem = "Couldn’t restore it" to error.words
            } finally {
                isSending = false
            }
        }
    }

    // Any kind of file can be chosen, since no file manager knows a backup's.
    val chooser = rememberLauncherForActivityResult(OpenDocument()) { file -> file?.let(::take) }

    ListPage("Backups", onBack) {
        group(listOf(false, true), title = "Back up", footer = "Keep it somewhere other than the computer Signal K runs on.") { isDownload, index ->
            if (!isDownload) Row(
                "Include plugins and apps", index, 2, { hasPlugins = !hasPlugins }, line = { Text("Larger, but saves reinstalling them") },
                end = { Switch(hasPlugins, onCheckedChange = null) }, isOn = hasPlugins,
            )
            else Row(
                "Download a backup", index, 2, { if (saver.saving == null) saver.save(backup(hasPlugins), "signalk-backup.backup") },
                end = { End(saver.saving != null) { RowIcon(R.drawable.ic_download) } },
            )
        }
        val backup = checked
        if (isSent && status?.isComplete == true) single("Restore", REPLACES) { Row("Restored. Restart Signal K to use it.") }
        else if (backup != null) contents(
            backup.names, chosen, status.takeIf { isSent }, isWorking = isSending || isSent && status?.isError != true,
            onChoose = { chosen = it }, onCancel = { checked = null },
        ) { restore(backup) }
        else single("Restore", REPLACES) {
            Row(
                "Choose a backup", line = { Text(NAMED) }, end = { End(isChecking) { RowIcon(R.drawable.ic_folder) } },
                onClick = {
                    if (!isChecking) try {
                        chooser.launch(arrayOf("*/*"))
                    } catch (_: ActivityNotFoundException) {
                        problem = UNREAD to ""
                    }
                },
            )
        }
    }
    saver.Problem()
    problem?.let { (title, why) -> FileProblem(title, why) { problem = null } }
}

private const val UNREAD = "Couldn’t read that backup"
private const val NAMED = "A backup’s name starts with “signalk-” and ends with “.backup”."
private const val REPLACES = "Replaces what’s there now with what’s in a backup."

private val CHECKED = listSaver<CheckedBackup?, String>(
    save = { backup -> backup?.let { listOf(it.cookie.orEmpty()) + it.names }.orEmpty() },
    restore = { kept -> CheckedBackup(kept.drop(1), kept.first().ifEmpty { null }) },
)

/**
 * What is in a backup, to choose from.
 *
 * @param status how putting it back goes, once the boat has taken that on and said something.
 */
private fun LazyListScope.contents(
    names: List<String>, chosen: List<String>, status: RestoreStatus?, isWorking: Boolean,
    onChoose: (List<String>) -> Unit, onCancel: () -> Unit, onRestore: () -> Unit,
) {
    item { Heading("Restore") }
    item { Footer("Choose what to restore:") }
    items(names.size) { index ->
        val name = names[index]
        val isChosen = name in chosen
        val description = Backups.describe(name)
        Row(
            description ?: name, index, names.size, { if (!isWorking) onChoose(if (isChosen) chosen - name else chosen + name) },
            line = description?.let { { Text(name) } }, end = { Checkbox(isChosen, onCheckedChange = null, enabled = !isWorking) }, isChecked = isChosen,
        )
    }
    item { Footer(REPLACES) }
    item {
        Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val says = Modifier.semantics { liveRegion = LiveRegionMode.Polite }
            if (isWorking) Line(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp)
                Text(status.progress, says, style = MaterialTheme.typography.bodyLarge.steady)
            }
            else status?.message?.takeIf { status.isError }?.let { Text(it, says, color = MaterialTheme.colorScheme.error) }
            Line(Modifier.fillMaxWidth(), Arrangement.spacedBy(8.dp, Alignment.End)) {
                TextButton(onCancel, enabled = !isWorking) { Text("Cancel") }
                Button(onRestore, enabled = !isWorking && chosen.isNotEmpty()) { Text("Restore") }
            }
        }
    }
}
