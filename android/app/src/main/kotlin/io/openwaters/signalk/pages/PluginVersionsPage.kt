package io.openwaters.signalk.pages

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.Row
import io.openwaters.signalk.core.Catalog
import io.openwaters.signalk.core.Plugin
import io.openwaters.signalk.core.PluginChange
import io.openwaters.signalk.core.PluginVersions
import io.openwaters.signalk.group
import io.openwaters.signalk.server.CATALOG_AGE_MS
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.loadCatalog
import io.openwaters.signalk.server.installPlugin
import io.openwaters.signalk.server.pluginDetail
import io.openwaters.signalk.server.pluginVersions
import io.openwaters.signalk.single
import java.io.IOException
import kotlinx.coroutines.launch

/** Any version of a plugin, for when the newest one is the problem. The web's is src/pages/VersionsPage.tsx. */
@Composable
fun PluginVersionsPage(session: Session, id: String, onBack: () -> Unit, versionsOf: suspend (id: String) -> PluginVersions = session::pluginVersions) {
    AdminsOnly(session, onBack)
    val scope = rememberCoroutineScope()
    val state by session.plugins.collectAsStateWithLifecycle()
    val store by session.catalog.collectAsStateWithLifecycle()
    val installs by session.installs.collectAsStateWithLifecycle()
    val house by session.housekeeping.collectAsStateWithLifecycle()
    val here = state.plugins.all.find { it.id == id }
    // One that isn't installed is only known from the store's offer.
    val offered = remember(store.catalog, state.plugins.isPending, state.plugins.packaged, id) {
        if (here?.installed != null) null else store.catalog?.following(state.plugins)?.all?.find { it.id == id }
    }
    val plugin = offered ?: here
    LaunchedEffect(here == null, state.plugins.isPending) { if (here == null && !state.plugins.isPending) session.loadCatalog(CATALOG_AGE_MS) }
    // The store says whether the server holds this one back, and whether it is the store's at all.
    val isPending = state.plugins.isPending || state.plugins.isStorePending || plugin == null && store.isPending
    val mayChoose = !isPending && plugin != null && plugin.isListed && plugin.installed?.blockedUpdate == null
    var tries by remember { mutableIntStateOf(0) }
    var versions by remember { mutableStateOf<Result<PluginVersions>?>(null) }
    // npm is only asked about a plugin whose versions can be installed.
    LaunchedEffect(id, tries, mayChoose) {
        versions = null
        if (mayChoose) versions = try {
            Result.success(versionsOf(id))
        } catch (error: IOException) {
            Result.failure(error)
        }
    }
    PluginVersionList(
        plugin, isPending, (house.error ?: state.error).takeIf { isPending }, versions, isInstalling = id in installs, onBack,
        onRetry = {
            tries++
            // What couldn't be read of the boat is asked again too, and says so again when it still can't.
            if (isPending) scope.launch { try { session.reloadHousekeeping() } catch (_: IOException) {} }
        },
        comesAlong = { (store.catalog ?: Catalog(emptyList())).comesAlong(it, session.pluginDetail(id), session.plugins.value.plugins) },
        onInstall = { version -> session.installPlugin(id, version) },
    )
}

/**
 * @param storeError why the store hasn't said yet whether the plugin's versions may be chosen.
 * @param onInstall returns once the server has the install, whose progress the plugin's own page shows.
 */
@Composable
internal fun PluginVersionList(
    plugin: Plugin?, isPending: Boolean, storeError: String?, versions: Result<PluginVersions>?, isInstalling: Boolean, onBack: () -> Unit, onRetry: () -> Unit,
    comesAlong: suspend (Plugin) -> List<String>, onInstall: suspend (version: String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val failure = remember { Failure() }
    var showsAll by rememberSaveable { mutableStateOf(false) }
    // The version someone chose and what comes along with it, while the question about it is open.
    var chosen by remember { mutableStateOf<Pair<String, List<String>>?>(null) }
    var isAsking by remember { mutableStateOf(false) }
    // A version that is installed and waits for a restart is the one the boat has by now, though the one before it still runs.
    val installed = plugin?.change?.takeIf { it.step == PluginChange.Step.DONE && it.kind != PluginChange.Kind.UNINSTALL }?.version ?: plugin?.installed?.version
    // Nothing else can start while npm is busy with this plugin.
    val isBusy = isAsking || isInstalling || plugin?.change?.step == PluginChange.Step.WORKING || plugin?.change?.step == PluginChange.Step.WAITING
    // Whether a version may still be chosen by the time an answer about it is back: nobody else began on the plugin, and the server doesn't hold it.
    val mayStart by rememberUpdatedState(
        !isInstalling && plugin?.isListed == true && plugin.installed?.blockedUpdate == null && plugin.change?.step.let { it != PluginChange.Step.WORKING && it != PluginChange.Step.WAITING },
    )
    // A question asked before the plugin changed is no longer the one to answer.
    LaunchedEffect(plugin?.change?.step, installed, plugin?.installed?.blockedUpdate, plugin?.isListed, isInstalling) { chosen = null }
    val found = versions?.getOrNull()
    ListPage("Versions", onBack) {
        when {
            isPending && storeError != null -> item {
                Message("Couldn’t load the versions", storeError, Modifier.fillParentMaxHeight(0.7f)) { FilledTonalButton(onRetry) { Text("Try again") } }
            }
            isPending -> item { Loading() }
            plugin == null || !plugin.isListed -> item { Message("Not found", null, Modifier.fillParentMaxHeight(0.7f)) }
            plugin.installed?.blockedUpdate != null -> item { Message("Updates are disabled", "This server keeps ${plugin.name} at the version it has.", Modifier.fillParentMaxHeight(0.7f)) }
            versions == null -> item { Loading() }
            found == null -> item {
                Message("Couldn’t load the versions", "This needs the internet.", Modifier.fillParentMaxHeight(0.7f)) { FilledTonalButton(onRetry) { Text("Try again") } }
            }
            found.all.isEmpty() -> item { Message("No versions to choose from", "The author of ${plugin.name} doesn’t offer any.", Modifier.fillParentMaxHeight(0.7f)) }
            else -> {
                val shown = if (showsAll) found.all else found.recent
                group(
                    shown, footer = (if (installed != null) "${plugin.name} $installed is installed." else "${plugin.name} isn’t installed.") + " The newest version is usually the one to use.",
                    key = { it },
                ) { version, index ->
                    val line = (listOfNotNull("Newest".takeIf { version == found.newest }) + found.tags[version].orEmpty()).joinToString(", ")
                    Row(
                        version, index, shown.size, line = if (line.isEmpty()) null else ({ Text(line) }),
                        value = {
                            if (version == installed) Text("Installed")
                            else OutlinedButton(
                                {
                                    isAsking = true
                                    scope.launch {
                                        try {
                                            val along = comesAlong(plugin)
                                            if (mayStart) chosen = version to along
                                        } catch (error: IOException) {
                                            failure.say("Couldn’t install ${plugin.name}", wordsFor(error))
                                        } finally {
                                            isAsking = false
                                        }
                                    }
                                },
                                Modifier.semantics { contentDescription = "Install $version" }, enabled = !isBusy,
                            ) { Text("Install") }
                        },
                    )
                }
                if (found.all.size > found.recent.size) single {
                    Row(if (showsAll) "Show recent versions" else "Show all ${found.all.size} versions", onClick = { showsAll = !showsAll }, isAction = true)
                }
            }
        }
    }
    chosen?.let { (version, along) ->
        // The version that runs is the one that saved the settings, and the one that waits is what the choice replaces.
        // Going back to the version that runs undoes a change, and its settings are its own.
        val running = plugin?.installed?.version
        val isOlder = version != running && listOfNotNull(running, installed).any { PluginVersions.compare(version, it) < 0 }
        AlertDialog(
            { chosen = null },
            title = { Text("Install ${plugin?.name} $version?") },
            text = {
                Text(
                    (if (isOlder) "This version is older than the one installed, and may not work with settings the newer one saved. Signal K needs a restart afterwards." else "Signal K needs a restart afterwards.") +
                        if (along.isEmpty()) "" else "\n\n" + Catalog.alongWith(along),
                )
            },
            confirmButton = {
                TextButton({
                    chosen = null
                    // The question closes a frame after someone else begins on the plugin, and a tap can land in between.
                    if (!mayStart) return@TextButton
                    isAsking = true
                    scope.launch {
                        try {
                            onInstall(version)
                            // The plugin's own page is where the install shows its progress.
                            onBack()
                        } catch (error: IOException) {
                            failure.say("Couldn’t install ${plugin?.name}", wordsFor(error))
                        } finally {
                            isAsking = false
                        }
                    }
                }) { Text("Install") }
            },
            dismissButton = { TextButton({ chosen = null }) { Text("Cancel") } },
        )
    }
    failure.Dialog()
}
