package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.Button
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.Footer
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.Row
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.BoatSettings
import io.openwaters.signalk.core.HistoryChoice
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.chooseHistoryProvider
import io.openwaters.signalk.single
import kotlinx.coroutines.launch

/** The web UI's page for finding a plugin, until the app has its own. */
private const val FIND_PAGE = "/plugins/add?q=history"

/** Which plugin answers questions about the past, for an admin. The web's is src/pages/HistoryPage.tsx. */
@Composable
fun HistoryPage(session: Session, onBack: () -> Unit, onOpen: (Screen) -> Unit) {
    AdminsOnly(session, onBack)
    val home by session.home.collectAsStateWithLifecycle()
    val house by session.housekeeping.collectAsStateWithLifecycle()
    val state by session.plugins.collectAsStateWithLifecycle()
    val said = house.housekeeping.history
    val choice = remember(said, state) { said?.let { HistoryChoice(it, state.plugins.installed, isListKnown = !state.plugins.isPending && state.error == null) } }
    HistoryList(choice, BoatSettings.saysWhoKeepsHistory(home.serverVersion), onBack, onOpen, session::chooseHistoryProvider)
}

/**
 * @param choice nothing until the server has said.
 * @param canChoose whether the server is new enough to say.
 */
@Composable
internal fun HistoryList(choice: HistoryChoice?, canChoose: Boolean, onBack: () -> Unit, onOpen: (Screen) -> Unit, onChoose: suspend (id: String) -> Unit) {
    val scope = rememberCoroutineScope()
    val failure = remember { Failure() }
    var isSaving by remember { mutableStateOf(false) }
    var picked by remember { mutableStateOf<String?>(null) }
    // How many times the server had said what is in use when someone picked.
    var eventsBefore by remember { mutableIntStateOf(0) }
    val said = choice?.said
    // What someone picked shows while it is saved, and then until the server says what is in use, which can be another one.
    // The server can have said so before it answered.
    val current = picked?.takeIf { said != null && it in said.ids && (isSaving || said.events == eventsBefore) } ?: said?.inUse

    fun choose(id: String) {
        // Choosing the one that stands in for another keeps it.
        if (isSaving || id == current && choice?.missing == null) return
        picked = id
        eventsBefore = said?.events ?: 0
        isSaving = true
        scope.launch {
            if (!failure.whenFailing("Couldn’t save") { onChoose(id) }) picked = null
            isSaving = false
        }
    }

    ListPage("History", onBack) {
        item { Footer("Which plugin to use for trends and past trips.") }
        when {
            !canChoose -> item { Message("Needs a newer Signal K", "Update Signal K to choose which plugin to use.", Modifier.fillParentMaxHeight(0.7f)) }
            choice == null || choice.isStarting -> item { Loading() }
            choice.providers.isEmpty() -> item {
                Message(choice.noneTitle, choice.noneText, Modifier.fillParentMaxHeight(0.7f)) {
                    val plugin = choice.missing?.plugin
                    Button({ onOpen(plugin?.let(::screenOf) ?: Screen.Web(FIND_PAGE)) }) { Text(plugin?.name ?: "Find a plugin") }
                }
            }
            else -> {
                choice.standIn?.let { words -> single { StandIn(words, choice.missing, onOpen) } }
                single("History provider") {
                    Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap)) {
                        val isEnabled = choice.canChange && !isSaving
                        choice.providers.forEachIndexed { index, provider ->
                            val isCurrent = provider.id == current
                            Row(
                                provider.name, index, choice.providers.size, { choose(provider.id) }, end = { RadioButton(isCurrent, onClick = null, enabled = isEnabled) },
                                isSelected = isCurrent, isEnabled = isEnabled,
                            )
                        }
                    }
                }
            }
        }
    }
    failure.Dialog()
}

/** Says which plugin stands in for the one chosen. All of it opens that plugin's page, since its name alone is a small thing to touch. */
@Composable
private fun StandIn(words: String, missing: HistoryChoice.Provider?, onOpen: (Screen) -> Unit) {
    val shapes = ListItemDefaults.segmentedShapes(0, 1)
    val colors = ListItemDefaults.segmentedColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)
    val plugin = missing?.plugin ?: return SegmentedListItem(shapes, colors = colors) { Text(words) }
    val link = SpanStyle(MaterialTheme.colorScheme.primary)
    SegmentedListItem({ onOpen(screenOf(plugin)) }, shapes, colors = colors) {
        Text(buildAnnotatedString {
            append(words)
            addStyle(link, 0, missing.name.length)
        })
    }
}
