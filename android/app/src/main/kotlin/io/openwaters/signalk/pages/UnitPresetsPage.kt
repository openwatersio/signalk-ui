package io.openwaters.signalk.pages

import android.content.Context
import android.net.Uri
import android.provider.OpenableColumns
import java.io.InputStream
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.OpenDocument
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.flow.first
import io.openwaters.signalk.core.UnitPresets
import io.openwaters.signalk.core.array
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import io.openwaters.signalk.server.saveUnitPreset
import io.openwaters.signalk.server.unitPresetList
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Page
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.UnitChoice
import io.openwaters.signalk.group
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.setDefaultUnits
import io.openwaters.signalk.server.unitsWarning
import io.openwaters.signalk.single
import kotlinx.coroutines.launch
import java.io.IOException

/** The boat's presets, for an admin: which one is the default, each one's own page to change, export or delete it, and a way to import one. */
@Composable
fun UnitPresetsPage(session: Session, onBack: () -> Unit, onOpen: (Screen) -> Unit) {
    val units by session.units.collectAsStateWithLifecycle()
    val warning by session.unitsWarning.collectAsStateWithLifecycle()
    val choice = units.choice
    LaunchedEffect(session) { session.loadUnits() }
    LaunchedEffect(session, choice?.presets) { session.loadUnitSamples() }
    var hasShown by remember(session) { mutableStateOf(false) }
    LaunchedEffect(choice?.canSetBoat) {
        // Someone signed out, or is no longer an admin. The app can also open here, before the boat has answered.
        if (choice?.canSetBoat == false || choice == null && hasShown) onBack()
        hasShown = choice != null
    }
    if (choice == null) return Page({ Text("Units") }, onBack) { inside -> Loading(Modifier.padding(inside)) }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var file by remember(session) { mutableStateOf<PresetFile?>(null) }
    // Any kind of file can be chosen, since a file manager doesn't always know a preset's file for JSON.
    // A slow place to read from could otherwise have two files on their way in at once.
    var isReading by remember { mutableStateOf(false) }
    val chooser = rememberLauncherForActivityResult(OpenDocument()) { place ->
        if (place == null) isReading = false
        else scope.launch {
            file = withContext(Dispatchers.IO) { context.presetFile(place) }
            isReading = false
        }
    }
    key(session) {
        UnitPresetsList(
            choice, units.samples, warning, onBack, { onOpen(Screen.UnitPreset(it)) },
            file = file, onChoose = { if (!isReading) { isReading = true; chooser.launch(arrayOf("*/*")) } }, onList = session::unitPresetList, onImport = session::saveUnitPreset,
            onDefault = session::setDefaultUnits,
        )
    }
}

/**
 * A file someone chose, which may or may not be a preset. Each choice is a new one, the same file chosen again included.
 *
 * @param text what it holds, or nothing when it couldn't be read.
 */
internal class PresetFile(val name: String, val text: String?)

/** No preset comes near this, and a file that isn't one could be any size. */
internal const val MOST_PRESET_BYTES = 1_000_000

/** @return a file's text as a browser reads it, without the mark some editors start one with. A file over [most] bytes is no preset, and has no text. */
internal fun InputStream.presetText(most: Int = MOST_PRESET_BYTES): String {
    val bytes = ByteArray(most + 1)
    var count = 0
    while (count < bytes.size) {
        val read = read(bytes, count, bytes.size - count)
        if (read < 0) break
        count += read
    }
    return if (count > most) "" else String(bytes, 0, count, Charsets.UTF_8).removePrefix("\uFEFF")
}

private fun Context.presetFile(place: Uri): PresetFile {
    val name = try {
        contentResolver.query(place, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }
    } catch (_: RuntimeException) {
        null
    }
    val text = try {
        contentResolver.openInputStream(place)?.use { it.presetText() }
    } catch (_: IOException) {
        null
    } catch (_: RuntimeException) {
        // Whatever the app that holds the file throws comes through as it is.
        null
    }
    return PresetFile(name.orEmpty(), text)
}

/**
 * @param warning what the last change to a preset left undone.
 * @param file the file someone chose to import.
 * @param onChoose shows the system's screen for choosing one.
 * @param onList asks the boat for its presets as they are now, since a file can take the place of one.
 */
@Composable
internal fun UnitPresetsList(
    choice: UnitChoice, samples: Map<String, String>, warning: String?, onBack: () -> Unit, onOpen: (id: String) -> Unit,
    file: PresetFile? = null, onChoose: () -> Unit = {}, onList: suspend () -> JsonElement? = { null }, onImport: suspend (id: String, preset: JsonObject) -> Unit = { _, _ -> },
    onDefault: suspend (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var isChoosing by rememberSaveable { mutableStateOf(false) }
    var saving by remember { mutableStateOf<String?>(null) }
    var problem by rememberSaveable { mutableStateOf<String?>(null) }
    // Saving a preset sends the boat's default again, so it and a change of default would undo each other. One waits for the other.
    var isImporting by remember { mutableStateOf(false) }
    val boat = saving ?: choice.boat

    fun save(id: String) {
        isChoosing = false
        if (saving != null || isImporting || id == boat) return
        problem = null
        saving = id
        scope.launch {
            try {
                onDefault(id)
            } catch (error: IOException) {
                problem = "Couldn’t change the default. ${error.words}"
            }
            saving = null
        }
    }

    var importProblem by rememberSaveable { mutableStateOf<String?>(null) }
    /** A file that would take the place of one of the boat's presets, which waits for a yes. */
    var replacing by remember { mutableStateOf<Triple<String, JsonObject, String>?>(null) }
    var replacingName by remember { mutableStateOf("") }

    /**
     * @param preset what the file holds. Where it goes is worked out from the boat's presets as they are now.
     * @param agreed the preset someone said yes to replacing.
     */
    fun import(fileName: String, preset: JsonObject, agreed: String?) {
        isImporting = true
        scope.launch {
            try {
                // Without the list, a file could replace a preset without asking, or hide a built-in one.
                val list = onList()
                val target = UnitPresets.importTarget(fileName, preset, list)
                // A yes was to one preset. If the file would now take the place of another, that is a new question.
                if (target.replaces && target.id != agreed) {
                    replacingName = list["custom"].array.find { it["name"].string == target.id }?.get("displayName").string ?: target.id
                    replacing = Triple(fileName, preset, target.id)
                } else {
                    onImport(target.id, target.preset)
                }
            } catch (error: IOException) {
                importProblem = "Couldn’t import it. ${error.words}"
            }
            isImporting = false
        }
    }
    LaunchedEffect(file) {
        if (file == null) return@LaunchedEffect
        importProblem = null
        val preset = file.text?.let(UnitPresets::fromFile)
        when {
            file.text == null -> importProblem = "Couldn’t import it."
            preset == null -> importProblem = "Couldn’t import it. This file isn’t a unit preset."
            // A default on its way out would be undone by this, so the file waits for it.
            else -> {
                snapshotFlow { saving }.first { it == null }
                import(file.name, preset, agreed = null)
            }
        }
    }

    ListPage("Units", onBack) {
        if (warning != null) single { Row(warning, icon = R.drawable.ic_warning) }
        single {
            Row(
                "Default", onClick = { if (saving == null && !isImporting) isChoosing = true },
                line = {
                    Column {
                        // Keeps its place while the boat's is read.
                        Text(boat?.let(choice::nameOf) ?: choice.boatName ?: " ")
                        problem?.let { Text(it, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = MaterialTheme.colorScheme.error) }
                    }
                },
            )
        }
        group(choice.presets, title = "Presets", key = { it.id }) { preset, index ->
            Row(preset.name, index, choice.presets.size, { onOpen(preset.id) }, line = { Text(samples[preset.id] ?: " ") })
        }
        single {
            Row(
                "Import a preset", onClick = { if (!isImporting && saving == null) onChoose() },
                line = {
                    Column {
                        Text("From a file exported here or on another boat.")
                        importProblem?.let { Text(it, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = MaterialTheme.colorScheme.error) }
                    }
                },
            )
        }
    }
    replacing?.let { (fileName, preset, id) ->
        // The presets are read again, since another admin may have named one like this file's since the question went up.
        Ask("Replace $replacingName?", "Anyone who uses it will see the units from the file.", "Replace", "Cancel", onClose = { replacing = null }) {
            import(fileName, preset, agreed = id)
        }
    }
    if (isChoosing) AlertDialog(
        onDismissRequest = { isChoosing = false },
        title = { Text("Default") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()).selectableGroup(), verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap)) {
                choice.presets.forEachIndexed { index, preset ->
                    Row(
                        preset.name, index, choice.presets.size, { save(preset.id) }, end = { RadioButton(preset.id == boat, onClick = null) },
                        isSelected = preset.id == boat, line = samples[preset.id]?.let { { Text(it) } },
                    )
                }
            }
        },
        confirmButton = { TextButton({ isChoosing = false }) { Text("Cancel") } },
    )
}
