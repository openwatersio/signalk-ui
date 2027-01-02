package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.Button
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.Row
import io.openwaters.signalk.core.Background
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Photos
import io.openwaters.signalk.look
import io.openwaters.signalk.server.BackgroundSave
import io.openwaters.signalk.server.ChosenBackground
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.single

/**
 * What is behind Home for someone. Choosing it saves it.
 *
 * @param isDefault whether it is for everyone who hasn't chosen their own, which only an admin chooses.
 */
@Composable
fun BackgroundPage(session: Session, isDefault: Boolean, onBack: () -> Unit, onPhotos: () -> Unit) {
    val home by session.home.collectAsStateWithLifecycle()
    val state by session.state.collectAsStateWithLifecycle()
    val photos by session.photos.collectAsStateWithLifecycle()
    val save by session.backgroundSave.collectAsStateWithLifecycle()
    var attempt by remember { mutableIntStateOf(0) }
    var isReading by remember { mutableStateOf(true) }
    if (isDefault) {
        LeaveUnlessAdmin(session, onBack)
        // Another admin may have changed it.
        LaunchedEffect(session, state.url, attempt) {
            isReading = true
            session.reloadHome()
            isReading = false
        }
    }
    DisposableEffect(session) { onDispose(session::forgetBackgroundProblem) }
    // What couldn't be read isn't known to be Automatic, and may have changed.
    val background = home.background?.takeIf { !isDefault || it.isBoatKnown && it.isBoatCurrent }
        ?: return Page({ Text("Background") }, onBack) { inside ->
            if (isReading || !isDefault) Loading(Modifier.padding(inside))
            else Message("Couldn’t load the default", null, Modifier.padding(inside)) { Button({ attempt++ }) { Text("Try again") } }
        }
    BackgroundList(background, photos.photos, hasDefault = state.access?.isOpen == false, isDefault, save, onBack, onPhotos) { session.chooseBackground(it, isDefault) }
}

/** Someone signed out, or is no longer an admin. Until the boat has answered nothing is known of them. */
@Composable
internal fun LeaveUnlessAdmin(session: Session, onBack: () -> Unit) {
    val access = session.state.collectAsStateWithLifecycle().value.access
    LaunchedEffect(access) { if (access?.keepsEveryones == false) onBack() }
}

/** Nothing chosen follows the boat, on one that keeps something for everyone. With security off Signal K doesn't. */
internal fun nameOf(choice: Background?, photos: Photos, hasDefault: Boolean) = when (choice) {
    null -> if (hasDefault) "Default" else "Automatic"
    Background.Automatic -> "Automatic"
    Background.None -> "None"
    is Background.Chosen -> photos.all.find { it.id == choice.photo }?.let { "Photo by ${it.by}" } ?: "Photo"
}

@Composable
internal fun BackgroundList(
    background: ChosenBackground, photos: Photos, hasDefault: Boolean, isDefault: Boolean, save: BackgroundSave?,
    onBack: () -> Unit, onPhotos: () -> Unit, onChoose: (Background?) -> Unit,
) {
    val chosen = if (isDefault) background.boat else background.own
    val followsBoat = hasDefault && !isDefault
    val last = save?.takeIf { it.isDefault == isDefault }
    val picked = if (last?.isUnderWay == true) last.choice else chosen ?: Background.Automatic.takeIf { !followsBoat }
    // The photo someone chose, and one that is being saved or couldn't be.
    val some = setOf(chosen, last?.choice).filterIsInstance<Background.Chosen>()
    val options = listOfNotNull(
        (null to if (background.isBoatKnown) nameOf(background.boat ?: Background.Automatic, photos, hasDefault) else " ").takeIf { followsBoat },
        Background.Automatic to "A photo to suit the weather and the light.",
        Background.None to "The plain page.",
    ) + some.map { it to null }
    val isNight = MaterialTheme.look == Look.NIGHT
    ListPage("Background", onBack) {
        single(if (isDefault) "Default" else null) {
            Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap)) {
                options.forEachIndexed { index, (option, line) ->
                    val wrong = last?.takeIf { it.choice == option }?.problem?.let { "${failure(isDefault)}. $it" }
                    Row(
                        nameOf(option, photos, hasDefault), index, options.size, { if (save?.isUnderWay != true && option != picked) onChoose(option) },
                        end = { RadioButton(option == picked, onClick = null) }, isSelected = option == picked,
                        line = if (line == null && wrong == null) null else ({
                            Column {
                                if (line != null) Text(line)
                                if (wrong != null) Text(wrong, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = MaterialTheme.colorScheme.error)
                            }
                        }),
                    )
                }
            }
        }
        if (photos.all.isNotEmpty()) single { Row("Select photo…", onClick = { if (save?.isUnderWay != true) onPhotos() }, isAction = true) }
        if (isNight) single {
            Text(
                "The Night colors show no photo, to keep your night vision.", Modifier.padding(horizontal = 16.dp),
                color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium,
            )
        }
    }
}

internal fun failure(isDefault: Boolean) = if (isDefault) "Couldn’t change the default" else "Couldn’t save"
