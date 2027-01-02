package io.openwaters.signalk.pages

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.CreateDocument
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.Heading
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.core.UnitPresets
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.UnitPresetRead
import io.openwaters.signalk.server.defaultUnits
import io.openwaters.signalk.server.deleteUnitPreset
import io.openwaters.signalk.server.saveChangedUnitPreset
import io.openwaters.signalk.server.saveNewUnitPreset
import io.openwaters.signalk.server.unitPreset
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import java.io.IOException

/** One preset's name and the unit each kind of value shows in, for an admin. One of the server's own is saved as a new preset. */
@Composable
fun UnitPresetPage(session: Session, id: String, onBack: () -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    val isAdmin = state.access?.isAdmin
    var wasAdmin by remember(session) { mutableStateOf(false) }
    LaunchedEffect(isAdmin) {
        // The app can also open here, before the boat has answered.
        if (isAdmin == false || isAdmin == null && wasAdmin) onBack()
        wasAdmin = isAdmin == true
    }
    var page by remember(session, id) { mutableStateOf<UnitPresetRead?>(null) }
    var failure by remember(session, id) { mutableStateOf<String?>(null) }
    var tries by remember { mutableIntStateOf(0) }
    LaunchedEffect(session, id, state.url, tries) {
        // What someone is changing stays when the connection drops and comes back.
        if (page != null || state.url == null) return@LaunchedEffect
        try {
            page = session.unitPreset(id)
        } catch (error: IOException) {
            failure = error.words
        }
    }
    val read = page
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var exportProblem by rememberSaveable { mutableStateOf<String?>(null) }
    // The preset as the boat has it goes to a file, through the system's own screen for where.
    val saver = rememberLauncherForActivityResult(CreateDocument("application/json")) { place ->
        val preset = read?.preset
        // The app can be started again while the system's screen is up, and come back before the boat has said what the preset holds.
        if (place != null && preset == null) exportProblem = "Couldn’t save the file"
        if (place != null && preset != null) scope.launch {
            val isSaved = withContext(Dispatchers.IO) {
                try {
                    // Some places keep the end of a longer file that was there unless they are told to cut it.
                    context.contentResolver.openOutputStream(place, "wt")?.use { it.write(UnitPresets.fileText(preset).toByteArray()) } != null
                } catch (_: IOException) {
                    false
                } catch (_: RuntimeException) {
                    // Whatever the app that holds the file throws comes through as it is.
                    false
                }
            }
            if (!isSaved) exportProblem = "Couldn’t save the file"
        }
    }
    when {
        read != null -> UnitPresetForm(
            id, read, onBack, onSave = { saveAs, preset -> if (saveAs == null) session.saveNewUnitPreset(preset) else session.saveChangedUnitPreset(saveAs, preset) },
            onDelete = { session.deleteUnitPreset(id) }, onDefault = session::defaultUnits,
            onExport = { exportProblem = null; saver.launch("$id.json") }, exportProblem = exportProblem,
        )
        failure != null -> ClosablePage(id, onBack) { Message("Couldn’t load the preset", failure, it) { TextButton({ failure = null; tries++ }) { Text("Try again") } } }
        else -> ClosablePage(id, onBack) { Loading(it) }
    }
}

private val KeptJson = Saver<JsonObject, String>({ it.toString() }, { Json.parseToJsonElement(it) as JsonObject })

/**
 * @param onSave takes the ID to save under, or none for a preset made from one of the server's own, which gets a new one.
 * @param onDefault asks the boat for its default, which another admin may have changed since the form opened.
 * @param onExport saves the preset as the boat has it to a file.
 * @param exportProblem what went wrong with that.
 */
@Composable
internal fun UnitPresetForm(
    id: String, page: UnitPresetRead, onBack: () -> Unit, onSave: suspend (id: String?, preset: JsonObject) -> Unit, onDelete: suspend () -> Unit,
    onDefault: suspend () -> String? = { page.boat }, onExport: (() -> Unit)? = null, exportProblem: String? = null,
) {
    val preset = page.preset ?: return ClosablePage(id, onBack) { Message("There’s no such preset", "It may have been deleted.", it) }
    val isCustom = page.isCustom(id)
    val title = preset["name"].string ?: id
    // As they were when the form opened, and kept with the fields: against a later read, an untouched field would pass for a change.
    val nameBefore = rememberSaveable { if (isCustom) title.trim() else "" }
    val before = rememberSaveable(saver = KeptJson) { preset["categories"] as? JsonObject ?: JsonObject(emptyMap()) }
    var name by rememberSaveable { mutableStateOf(nameBefore) }
    var categories by rememberSaveable(stateSaver = KeptJson) { mutableStateOf(before) }
    var problem by rememberSaveable { mutableStateOf<String?>(null) }

    val isChanged = name.trim() != nameBefore || categories != before
    FormPage(
        title, "Save", if (isCustom) "Couldn’t save." else "Couldn’t save it.", isChanged, onBack,
        onSend = {
            val named = name.trim()
            // Saving one that wasn't changed would put back what another admin has changed since.
            if (!isCustom) onSave(null, UnitPresets.copied(preset, title, named, categories))
            else if (isChanged) onSave(id, UnitPresets.changed(preset, named, categories))
        },
        isValid = {
            // Whether another preset has the name is the boat's to say when it saves: the list here is as old as the form.
            problem = if (name.isBlank()) "Give it a name" else null
            problem == null
        },
        isSaidByField = { error ->
            problem = error.message.takeIf { it == UnitPresets.NAME_TAKEN }
            problem != null
        },
        otherProblem = exportProblem, more = onExport?.let { "Export" to it },
        removal = if (!isCustom) null else Removal(
            "Delete preset", "Delete $title?", UnitPresets.whatDeletingDoes(id, page.boat, page.list), "Couldn’t delete it.", confirm = "Delete", remove = onDelete,
            textNow = { UnitPresets.whatDeletingDoes(id, onDefault(), page.list) },
        ),
    ) {
        if (!isCustom) preset["description"].string?.takeIf { it.isNotBlank() }?.let { Text(it, color = MaterialTheme.colorScheme.onSurfaceVariant) }
        WordsField("Name", name, { name = it; problem = null }, problem, KeyboardOptions(KeyboardCapitalization.Sentences, imeAction = ImeAction.Done))
        Heading("Units")
        for (kind in UnitPresets.kinds(categories, page.definitions)) {
            ChoiceField("${kind.title} unit", kind.unit.orEmpty(), kind.units.map { it.first }, { unit -> kind.units.find { it.first == unit }?.second ?: unit }) {
                categories = UnitPresets.with(categories, kind.category, "targetUnit", it)
            }
            if (kind.hasDecimals) ChoiceField(
                "${kind.title} decimal places", kind.format.orEmpty(), listOf("") + UnitPresets.DECIMALS,
                { format -> UnitPresets.DECIMALS.indexOf(format).let { if (it < 0) "Automatic" else UnitPresets.EXAMPLES[it] } },
            ) { categories = UnitPresets.with(categories, kind.category, "displayFormat", it.ifEmpty { null }) }
        }
        Text(
            if (isCustom) "Changes apply to everyone who uses this preset." else "Built-in presets can’t be changed, so your changes are saved as a new preset.",
            color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium,
        )
    }
}
