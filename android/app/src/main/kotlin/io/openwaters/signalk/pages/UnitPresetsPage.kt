package io.openwaters.signalk.pages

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

/** The boat's presets, for an admin: which one is the default, and each one's own page to change or delete it. */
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
    key(session) { UnitPresetsList(choice, units.samples, warning, onBack, { onOpen(Screen.UnitPreset(it)) }, session::setDefaultUnits) }
}

/** @param warning what the last change to a preset left undone. */
@Composable
internal fun UnitPresetsList(
    choice: UnitChoice, samples: Map<String, String>, warning: String?, onBack: () -> Unit, onOpen: (id: String) -> Unit, onDefault: suspend (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var isChoosing by rememberSaveable { mutableStateOf(false) }
    var saving by remember { mutableStateOf<String?>(null) }
    var problem by rememberSaveable { mutableStateOf<String?>(null) }
    val boat = saving ?: choice.boat

    fun save(id: String) {
        isChoosing = false
        if (saving != null || id == boat) return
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

    ListPage("Units", onBack) {
        if (warning != null) single { Row(warning, icon = R.drawable.ic_warning) }
        single {
            Row(
                "Default", onClick = { if (saving == null) isChoosing = true },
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
