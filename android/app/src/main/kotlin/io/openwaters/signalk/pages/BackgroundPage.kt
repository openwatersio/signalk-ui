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
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Page
import io.openwaters.signalk.Row
import io.openwaters.signalk.core.Background
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Photos
import io.openwaters.signalk.look
import io.openwaters.signalk.server.ChosenBackground
import io.openwaters.signalk.server.ServerError
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.single
import kotlinx.coroutines.launch
import java.io.IOException

/** What someone has behind Home. Choosing it saves it. */
@Composable
fun BackgroundPage(session: Session, onBack: () -> Unit) {
    val home by session.home.collectAsStateWithLifecycle()
    val state by session.state.collectAsStateWithLifecycle()
    val photos by session.photos.collectAsStateWithLifecycle()
    val background = home.background ?: return Page({ Text("Background") }, onBack) { inside -> Loading(Modifier.padding(inside)) }
    BackgroundList(background, photos.photos, hasDefault = state.access?.isOpen == false, onBack, session::setBackground)
}

/** Nothing chosen follows the boat, on one that keeps something for everyone. With security off Signal K doesn't. */
internal fun nameOf(choice: Background?, photos: Photos, hasDefault: Boolean) = when (choice) {
    null -> if (hasDefault) "Default" else "Automatic"
    Background.Automatic -> "Automatic"
    Background.None -> "None"
    is Background.Chosen -> photos.all.find { it.id == choice.photo }?.let { "Photo by ${it.by}" } ?: "Photo"
}

@Composable
internal fun BackgroundList(background: ChosenBackground, photos: Photos, hasDefault: Boolean, onBack: () -> Unit, onChoose: suspend (Background?) -> Unit) {
    val scope = rememberCoroutineScope()
    /** No background is a choice as well, so what is being saved needs something around it. */
    var saving by remember { mutableStateOf<Option?>(null) }
    var problem by remember { mutableStateOf<Pair<Option, String>?>(null) }
    val picked = saving ?: Option(background.own ?: Background.Automatic.takeIf { !hasDefault })

    fun save(it: Option) {
        if (saving != null || it == picked) return
        problem = null
        saving = it
        scope.launch {
            try { onChoose(it.background) } catch (error: IOException) {
                problem = it to "Couldn’t save. ${(error as? ServerError)?.message ?: "Can’t reach Signal K."}"
            }
            saving = null
        }
    }

    val options = listOfNotNull(
        (Option(null) to if (background.isBoatKnown) nameOf(background.boat ?: Background.Automatic, photos, hasDefault) else " ").takeIf { hasDefault },
        Option(Background.Automatic) to "A photo to suit the weather and the light.",
        Option(Background.None) to "The plain page.",
        (background.own as? Background.Chosen)?.let { Option(it) to null },
    )
    val isNight = MaterialTheme.look == Look.NIGHT
    ListPage("Background", onBack) {
        single {
            Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap)) {
                options.forEachIndexed { index, (option, line) ->
                    val wrong = problem?.takeIf { it.first == option }?.second
                    Row(
                        nameOf(option.background, photos, hasDefault), index, options.size, { save(option) },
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
        if (isNight) single {
            Text(
                "The Night colors show no photo, to keep your night vision.", Modifier.padding(horizontal = 16.dp),
                color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium,
            )
        }
    }
}

private data class Option(val background: Background?)
