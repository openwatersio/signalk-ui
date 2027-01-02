package io.openwaters.signalk.pages

import androidx.compose.runtime.LaunchedEffect
import io.openwaters.signalk.server.pluginDetail
import io.openwaters.signalk.core.Catalog
import androidx.compose.material3.TextButton
import androidx.compose.material3.AlertDialog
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
import io.openwaters.signalk.core.PluginChange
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
    val store by session.catalog.collectAsStateWithLifecycle()
    PluginUpdates(
        state.plugins, state.error, house.error, installs, { PluginIcon(it, session, pictures) }, onBack, onOpen,
        onCheck = { isAsked ->
            if (state.plugins.isPending) session.reloadHousekeeping()
            // A boat at sea has no internet, which is nothing to say to someone who only pulled the page down.
            session.checkForUpdates(saysOffline = isAsked)
        },
        comesAlong = { (store.catalog ?: Catalog(emptyList())).comesAlong(it, session.pluginDetail(it.id), session.plugins.value.plugins) },
        onUpdate = { plugin, shown -> session.updatePlugin(plugin.id, shown) },
    )
}

@Composable
internal fun PluginUpdates(
    plugins: Plugins, error: String?, storeError: String?, installs: Set<String>, icon: @Composable (Plugin) -> Unit, onBack: () -> Unit, onOpen: (Screen) -> Unit, comesAlong: suspend (Plugin) -> List<String>, onCheck: suspend (isAsked: Boolean) -> Unit, onUpdate: suspend (Plugin, shown: String?) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val failure = remember { Failure() }
    // The ones this page is asking about. The session knows the ones the server has been asked to update, from any page.
    var asking by remember { mutableStateOf(emptySet<String>()) }
    val starting = asking + installs
    val all = plugins.updates
    val available = all.filter { it.hasUpdate }
    // The plugins someone asked to update that bring others along, each with what comes along. They are asked about one at a time.
    var questions by remember { mutableStateOf(emptyList<Pair<Plugin, List<String>>>()) }
    /**
     * @param isAsked whether what comes along is already agreed to, or isn't asked about as for "Update all".
     * @param isAll whether it is one of all the updates at once, which go to the newest there is by then. One asked for by
     * itself goes to the version that was shown, which is the one its question was about.
     */
    fun update(plugin: Plugin, isAsked: Boolean, isAll: Boolean = false) {
        asking += plugin.id
        scope.launch {
            try {
                if (!isAsked) {
                    val along = comesAlong(plugin)
                    if (along.isNotEmpty()) {
                        if (questions.none { it.first.id == plugin.id }) questions += plugin to along
                        return@launch
                    }
                }
                onUpdate(plugin, plugin.installed?.update.takeUnless { isAll })
            } catch (error: IOException) {
                failure.say("Couldn’t update ${plugin.name}", wordsFor(error))
            } finally {
                asking -= plugin.id
            }
        }
    }
    val check: suspend (isAsked: Boolean) -> Unit = { isAsked -> failure.whenFailing("Couldn’t check for updates") { onCheck(isAsked) } }
    ListPage(
        "Updates", onBack,
        floatingButton = if (available.none { it.id !in starting }) null else ({
            ExtendedFloatingActionButton({ available.filter { it.id !in starting }.forEach { update(it, isAsked = true, isAll = true) } }) { Text("Update all") }
        }),
        actions = { UpdatesMenu { scope.launch { check(true) } } },
        onRefresh = { check(false) },
    ) {
        when {
            all.isNotEmpty() -> {
                // One that failed and has nothing to try again is not updated, and the web has no words for that.
                val title = if (available.isNotEmpty()) "${available.size} available" else "Updated".takeIf { all.none { it.change?.step == PluginChange.Step.FAILED } }
                updates(all, title, icon, starting, onOpen) { update(it, isAsked = false) }
            }
            plugins.isPending && error != null -> item { Message("Couldn’t load your plugins", error, Modifier.fillParentMaxHeight(0.7f)) }
            plugins.isPending || plugins.isStorePending && storeError == null -> item { Loading() }
            // The store that didn't answer gets the words of the one that couldn't be reached, as on the web.
            !plugins.knowsUpdates -> item {
                Message("Couldn’t check for updates", "This needs the internet.", Modifier.fillParentMaxHeight(0.7f)) { FilledTonalButton({ scope.launch { check(true) } }) { Text("Try again") } }
            }
            else -> item { Message("Everything is up to date", null, Modifier.fillParentMaxHeight(0.7f)) }
        }
    }
    // A question about one that has begun since, from here or elsewhere, or that has no update left, is no longer one to answer.
    // Nor is one about another version than the store has now, which can bring other plugins along.
    val open = questions.filter { (plugin) -> plugin.id !in starting && available.any { it.id == plugin.id && it.installed?.update == plugin.installed?.update } }
    LaunchedEffect(open.size == questions.size) { if (open.size != questions.size) questions = open }
    open.firstOrNull()?.let { (plugin, along) ->
        // The answer is for the plugin the question names, whichever is asked about next.
        fun answered() { questions = questions.filter { it.first.id != plugin.id } }
        AlertDialog(
            ::answered,
            title = { Text("Install ${plugin.name}?") },
            text = { Text(Catalog.alongWith(along)) },
            confirmButton = { TextButton({ answered(); update(plugin, isAsked = true) }) { Text("Install") } },
            dismissButton = { TextButton(::answered) { Text("Cancel") } },
        )
    }
    failure.Dialog()
}

private fun LazyListScope.updates(
    all: List<Plugin>, title: String?, icon: @Composable (Plugin) -> Unit, starting: Set<String>, onOpen: (Screen) -> Unit, onUpdate: (Plugin) -> Unit,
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
