package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.ImageLoader
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.Row
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.Plugin
import io.openwaters.signalk.core.Plugins
import io.openwaters.signalk.group
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.checkForUpdates
import io.openwaters.signalk.server.updatePlugin
import java.io.IOException
import kotlinx.coroutines.launch

/** The installed plugins that have a newer version, and the way to get it. The web's is src/pages/UpdatesPage.tsx. */
@Composable
fun PluginUpdatesPage(session: Session, pictures: ImageLoader, onBack: () -> Unit, onOpen: (Screen) -> Unit) {
    AdminsOnly(session, onBack)
    val state by session.plugins.collectAsStateWithLifecycle()
    val installs by session.installs.collectAsStateWithLifecycle()
    val house by session.housekeeping.collectAsStateWithLifecycle()
    PluginUpdates(
        state.plugins, state.error, house.error, installs, { PluginIcon(it, session, pictures) }, onBack, onOpen,
        onCheck = {
            if (state.plugins.isPending) session.reloadHousekeeping()
            session.checkForUpdates()
        },
        onUpdate = { session.updatePlugin(it.id) },
    )
}

@Composable
internal fun PluginUpdates(
    plugins: Plugins, error: String?, storeError: String?, installs: Set<String>, icon: @Composable (Plugin) -> Unit, onBack: () -> Unit, onOpen: (Screen) -> Unit, onCheck: suspend () -> Unit, onUpdate: suspend (Plugin) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val failure = remember { Failure() }
    // The ones this page is asking about. The session knows the ones the server has been asked to update, from any page.
    var asking by remember { mutableStateOf(emptySet<String>()) }
    val starting = asking + installs
    val all = plugins.updates
    val available = all.filter { it.hasUpdate }
    fun update(plugin: Plugin) {
        asking += plugin.id
        scope.launch {
            try {
                onUpdate(plugin)
            } catch (error: IOException) {
                failure.say("Couldn’t update ${plugin.name}", wordsFor(error))
            } finally {
                asking -= plugin.id
            }
        }
    }
    val check: suspend () -> Unit = { failure.whenFailing("Couldn’t check for updates") { onCheck() } }
    ListPage(
        "Updates", onBack,
        floatingButton = if (available.none { it.id !in starting }) null else ({
            ExtendedFloatingActionButton({ available.filter { it.id !in starting }.forEach(::update) }) { Text("Update all") }
        }),
        actions = { UpdatesMenu { scope.launch { check() } } },
        onRefresh = check,
    ) {
        when {
            all.isNotEmpty() -> updates(all, if (available.isEmpty()) "Updated" else "${available.size} available", icon, starting, onOpen, ::update)
            plugins.isPending && error != null -> item { Message("Couldn’t load your plugins", error, Modifier.fillParentMaxHeight(0.7f)) }
            plugins.isPending || plugins.isStorePending && storeError == null -> item { Loading() }
            // The store that didn't answer gets the words of the one that couldn't be reached, as on the web.
            !plugins.knowsUpdates -> item {
                Message("Couldn’t check for updates", "This needs the internet.", Modifier.fillParentMaxHeight(0.7f)) { FilledTonalButton({ scope.launch { check() } }) { Text("Try again") } }
            }
            else -> item { Message("Everything is up to date", null, Modifier.fillParentMaxHeight(0.7f)) }
        }
    }
    failure.Dialog()
}

private fun LazyListScope.updates(
    all: List<Plugin>, title: String, icon: @Composable (Plugin) -> Unit, starting: Set<String>, onOpen: (Screen) -> Unit, onUpdate: (Plugin) -> Unit,
) = group(all, title, key = { it.id }) { plugin, index ->
    Row(
        plugin.name, index, all.size, { onOpen(screenOf(plugin)) }, leading = { icon(plugin) },
        // How a change is going has a line of its own, so that the button keeps its place and large text has room.
        line = {
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                plugin.versions?.let { Text(it) }
                if (plugin.change != null || plugin.hasProblem) RowEnd(plugin)
            }
        },
        value = if (!plugin.hasUpdate) null else ({
            FilledTonalButton({ onUpdate(plugin) }, Modifier.semantics { contentDescription = "Update ${plugin.name}" }, enabled = plugin.id !in starting) {
                if (plugin.id in starting) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                else Text(if (plugin.change != null) "Try again" else "Update")
            }
        }),
    )
}
