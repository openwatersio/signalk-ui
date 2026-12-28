package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Page
import io.openwaters.signalk.Row
import io.openwaters.signalk.core.UnitChoice
import io.openwaters.signalk.server.ServerError
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.single
import kotlinx.coroutines.launch
import java.io.IOException

/** The units someone sees the boat's values in. Choosing one saves it. */
@Composable
fun UnitsPage(session: Session, onBack: () -> Unit) {
    val units by session.units.collectAsStateWithLifecycle()
    val choice = units.choice
    LaunchedEffect(session) { session.loadUnits() }
    LaunchedEffect(session, choice?.presets) { session.loadUnitSamples() }
    var hasShown by remember(session) { mutableStateOf(false) }
    LaunchedEffect(choice?.canChange) {
        // Someone signed out, or may no longer change them. The app can also open here, before the boat has answered.
        if (choice?.canChange == false || choice == null && hasShown) onBack()
        hasShown = choice != null
    }
    if (choice == null) return Page({ Text("Preferred units") }, onBack) { inside -> Loading(Modifier.padding(inside)) }
    key(session) { UnitsList(choice, units.samples, onBack, session::chooseUnits, session::setBoatUnits) }
}

@Composable
internal fun UnitsList(
    choice: UnitChoice, samples: Map<String, String>, onBack: () -> Unit, onOwn: suspend (String?) -> Unit, onBoat: suspend (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var saving by remember { mutableStateOf<Choice?>(null) }
    var problem by remember { mutableStateOf<Pair<Choice, String>?>(null) }
    val picked = saving.takeIf { it != Choice.Sharing }
        ?: (if (choice.canChooseOwn) choice.own else choice.boat)?.let(Choice::Preset) ?: Choice.Standard

    fun save(it: Choice) {
        if (saving != null || it == picked) return
        problem = null
        saving = it
        scope.launch {
            try {
                when (it) {
                    Choice.Standard -> onOwn(null)
                    is Choice.Preset -> if (choice.canChooseOwn) onOwn(it.id) else onBoat(it.id)
                    Choice.Sharing -> choice.own?.let { own -> onBoat(own) }
                }
            } catch (error: IOException) {
                problem = it to "Couldn’t change units. ${(error as? ServerError)?.message ?: "Can’t reach Signal K."}"
            }
            saving = null
        }
    }

    @Composable
    fun Problem(at: Choice) = problem?.takeIf { it.first == at }?.let {
        Text(it.second, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = MaterialTheme.colorScheme.error)
    }

    val options = listOfNotNull(Triple(Choice.Standard, "Default", choice.boatName).takeIf { choice.canChooseOwn }) +
        choice.presets.map { Triple(Choice.Preset(it.id), it.name, samples[it.id]) }
    ListPage("Preferred units", onBack) {
        single {
            Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap)) {
                options.forEachIndexed { index, (option, name, line) ->
                    Row(
                        name, index, options.size, { save(option) }, end = { RadioButton(option == picked, onClick = null) }, isSelected = option == picked,
                        line = {
                            Column {
                                // Keeps its place while the units are read.
                                Text(line ?: " ")
                                Problem(option)
                            }
                        },
                    )
                }
            }
        }
        if (choice.canShareOwn) single(footer = "Replaces ${choice.boatName} for anyone who hasn’t chosen their own units.") {
            Row(
                "Make ${choice.nameOf(choice.own!!)} the default", onClick = { save(Choice.Sharing) }, isAction = true,
                line = if (problem?.first == Choice.Sharing) ({ Problem(Choice.Sharing) }) else null,
            )
        }
    }
}

private sealed interface Choice {
    /** The boat's, whatever they are. */
    data object Standard : Choice
    data class Preset(val id: String) : Choice
    /** Making someone's own units the boat's. */
    data object Sharing : Choice
}
