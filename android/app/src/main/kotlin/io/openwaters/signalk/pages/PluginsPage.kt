package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row as Line
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.InputChip
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SearchBar
import androidx.compose.material3.SearchBarDefaults
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberSearchBarState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.ImageLoader
import coil3.compose.AsyncImage
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.Catalog
import io.openwaters.signalk.core.Plugin
import io.openwaters.signalk.core.PluginChange
import io.openwaters.signalk.core.PluginFilter
import io.openwaters.signalk.core.PluginSettings
import io.openwaters.signalk.core.Plugins
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.pluginPage
import io.openwaters.signalk.core.string
import io.openwaters.signalk.core.webPart
import io.openwaters.signalk.group
import io.openwaters.signalk.pictureFilter
import io.openwaters.signalk.server.CATALOG_AGE_MS
import io.openwaters.signalk.server.NeedsSettings
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.checkForUpdates
import io.openwaters.signalk.server.installPlugin
import io.openwaters.signalk.server.pluginDetail
import io.openwaters.signalk.server.loadCatalog
import io.openwaters.signalk.server.setPluginEnabled
import io.openwaters.signalk.single
import java.io.IOException
import java.text.DateFormat
import java.time.Instant
import java.time.format.DateTimeParseException
import java.util.Date
import kotlinx.coroutines.launch

/** The web UI's page shows the log of a change that failed, which the app doesn't have. */
internal fun screenOf(plugin: Plugin) = if (plugin.change?.step == PluginChange.Step.FAILED) Screen.Web(pluginPage(plugin.id)) else Screen.Plugin(plugin.id)

/** What is installed on the boat: plugins, and web apps such as KIP. */
@Composable
fun PluginsPage(session: Session, pictures: ImageLoader, onBack: () -> Unit, onOpen: (Screen) -> Unit) {
    AdminsOnly(session, onBack)
    val state by session.plugins.collectAsStateWithLifecycle()
    PluginList(state.plugins, state.error, { PluginIcon(it, session, pictures) }, onCheck = { isAsked ->
        // Pulling down is also how someone tries again.
        if (state.plugins.isPending) session.reloadHousekeeping()
        session.checkForUpdates(saysOffline = isAsked)
    }, onOpen)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PluginList(plugins: Plugins, error: String?, icon: @Composable (Plugin) -> Unit, onCheck: suspend (isAsked: Boolean) -> Unit, onOpen: (Screen) -> Unit) {
    val scope = rememberCoroutineScope()
    val failure = remember { Failure() }
    // Both are kept, so that Back from a plugin returns to the same list.
    val search = rememberTextFieldState()
    var filter by rememberSaveable { mutableStateOf(PluginFilter.ALL) }
    val query = search.text.toString()
    val groups = remember(plugins, query, filter) { plugins.groups(query, filter) }
    val updates = plugins.installed.count { it.hasUpdate }
    ListPage(
        "Plugins",
        floatingButton = {
            // A screen reader is told the icon's words, and never the label's.
            ExtendedFloatingActionButton({ Text("Install") }, { Icon(painterResource(R.drawable.ic_add), "Install a plugin") }, { onOpen(Screen.AddPlugin()) })
        },
        actions = {
            if (updates > 0) IconButton({ onOpen(Screen.PluginUpdates) }) {
                // The button cuts off a number that grows with the text. Its words say how many there are.
                val badge = Density(LocalDensity.current.density, 1f)
                BadgedBox({ CompositionLocalProvider(LocalDensity provides badge) { Badge { Text("$updates") } } }) {
                    Icon(painterResource(R.drawable.ic_update), if (updates == 1) "1 update available" else "$updates updates available")
                }
            }
            UpdatesMenu { scope.launch { failure.whenFailing("Couldn’t check for updates") { onCheck(true) } } }
        },
        onRefresh = { failure.whenFailing("Couldn’t check for updates") { onCheck(false) } },
    ) {
        item(key = "search") { SearchAndFilter(search, filter) { filter = it } }
        when {
            plugins.isPending && error != null -> item { Message("Couldn’t load your plugins", error, Modifier.fillParentMaxHeight(0.7f)) }
            plugins.isPending -> item { Loading() }
            groups.isEmpty() && filter != PluginFilter.ALL -> item {
                Message(if (query.isBlank()) filter.empty else "Nothing here matches “${query.trim()}”", null, Modifier.fillParentMaxHeight(0.7f)) {
                    FilledTonalButton({ filter = PluginFilter.ALL }) { Text("Show all") }
                }
            }
            groups.isEmpty() -> item {
                Message(if (query.isBlank()) "No plugins yet" else "Nothing installed matches “${query.trim()}”", null, Modifier.fillParentMaxHeight(0.7f)) {
                    Button({ onOpen(Screen.AddPlugin(query.trim())) }) {
                        Text(if (query.isBlank()) "Install a plugin" else "Search all plugins")
                    }
                }
            }
            else -> for (each in groups) group(each.plugins, each.title, key = { "${each.title} ${it.id}" }) { plugin, index ->
                val line = if (each.saysStatus) plugin.statusLine else Plugin.Words(plugin.line)
                Row(
                    plugin.name, index, each.plugins.size, { onOpen(screenOf(plugin)) }, leading = { icon(plugin) },
                    line = if (line.text.isEmpty()) null else ({ Words(line) }),
                    value = if (plugin.hasProblem || plugin.mark != null) ({ RowEnd(plugin) }) else null,
                )
            }
        }
    }
    failure.Dialog()
}

/** The field that narrows the list, and the choice of which plugins it shows. A choice other than all of them shows under the field. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SearchAndFilter(search: TextFieldState, filter: PluginFilter, onFilter: (PluginFilter) -> Unit) = Column {
    val keyboard = LocalSoftwareKeyboardController.current
    Line(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        val bar = rememberSearchBarState()
        SearchBar(
            bar, modifier = Modifier.weight(1f),
            inputField = {
                SearchBarDefaults.InputField(
                    search, bar, onSearch = { keyboard?.hide() },
                    placeholder = { Text("Search installed plugins") },
                    leadingIcon = { Icon(painterResource(R.drawable.ic_search), contentDescription = null) },
                    trailingIcon = if (search.text.isEmpty()) null else {
                        { IconButton({ search.clearText() }) { Icon(painterResource(R.drawable.ic_close), "Clear") } }
                    },
                )
            },
        )
        Box {
            var isOpen by remember { mutableStateOf(false) }
            IconButton({ isOpen = true }) { Icon(painterResource(R.drawable.ic_filter), "Filter") }
            DropdownMenu(isOpen, { isOpen = false }) {
                for (each in PluginFilter.entries) DropdownMenuItem(
                    { Text(each.label) }, { isOpen = false; onFilter(each) },
                    Modifier.semantics { role = Role.RadioButton; selected = each == filter },
                    trailingIcon = if (each == filter) ({ Icon(painterResource(R.drawable.ic_check), contentDescription = null) }) else null,
                )
            }
        }
    }
    if (filter != PluginFilter.ALL) InputChip(
        selected = true, onClick = { onFilter(PluginFilter.ALL) }, label = { Text(filter.label) },
        trailingIcon = { Icon(painterResource(R.drawable.ic_close), "Show all", Modifier.size(18.dp)) },
    )
}

@Composable
internal fun UpdatesMenu(onCheck: () -> Unit) = Box {
    var isOpen by remember { mutableStateOf(false) }
    IconButton({ isOpen = true }) { Icon(painterResource(R.drawable.ic_more), "More") }
    DropdownMenu(isOpen, { isOpen = false }) { DropdownMenuItem({ Text("Check for updates") }, { isOpen = false; onCheck() }) }
}

@Composable
internal fun Words(words: Plugin.Words) = Text(words.text, color = if (words.isProblem) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)

/** One mark for anything wrong with a plugin, since its page says what, then how a change to it is going or that it is off. */
@Composable
internal fun RowEnd(plugin: Plugin, mark: Plugin.Words? = plugin.mark) = Line(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
    // Color is kept for what someone can act on.
    if (plugin.hasProblem) Icon(
        painterResource(R.drawable.ic_warning), "Has a problem", Modifier.size(20.dp),
        tint = if (plugin.needsAttention) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
    )
    mark?.let {
        if (mark.isBusy) CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
        Words(mark)
    }
}

/** The icon of each of the starter set's categories, in the order of its headings. */
internal val CATEGORY_ICONS = listOf(
    R.drawable.ic_dashboard_map, R.drawable.ic_dashboard_anchor, R.drawable.ic_category_radar, R.drawable.ic_environment, R.drawable.ic_dashboard_gauge,
    R.drawable.ic_dashboard_sailboat, R.drawable.ic_dashboard_battery, R.drawable.ic_category_log, R.drawable.ic_alerts, R.drawable.ic_category_cable,
)

/** The plugin's own icon, or its category's when it has none or it won't load. */
@Composable
internal fun PluginIcon(plugin: Plugin, session: Session, pictures: ImageLoader, size: Dp = 40.dp) {
    val state by session.state.collectAsStateWithLifecycle()
    val saved by session.saved.collectAsStateWithLifecycle()
    // One on the boat is asked for at the address in use, and the first it was known at stands in while it is away.
    val address = plugin.icon?.let { if (it.startsWith("/")) (state.url ?: saved.addresses.first()) + it else it }
    PluginIcon(plugin.category, size) { onMissing ->
        // One that couldn't load while the boat was away is asked for again once it is back.
        if (address != null) key(address, state.url != null) {
            AsyncImage(
                address, contentDescription = null, pictures, Modifier.fillMaxSize(), contentScale = ContentScale.Crop,
                onSuccess = { onMissing(false) }, onError = { onMissing(true) }, colorFilter = MaterialTheme.pictureFilter?.let(ColorFilter::colorMatrix),
            )
        }
    }
}

/** @param picture draws the plugin's own icon over its category's, and says whether it is missing. */
@Composable
internal fun PluginIcon(category: Int?, size: Dp = 40.dp, picture: @Composable (onMissing: (Boolean) -> Unit) -> Unit = {}) =
    Surface(Modifier.size(size), shape = RoundedCornerShape(percent = 22), color = MaterialTheme.colorScheme.surfaceContainerHighest) {
        var isMissing by remember { mutableStateOf(true) }
        Box(contentAlignment = Alignment.Center) {
            if (isMissing) Icon(
                painterResource(category?.let(CATEGORY_ICONS::getOrNull) ?: R.drawable.ic_plugin), contentDescription = null, Modifier.size(size / 2),
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            picture { isMissing = it }
        }
    }

/** One plugin: whether it is enabled, how it is doing, and the ways to the rest about it. */
@Composable
fun PluginPage(session: Session, id: String, pictures: ImageLoader, onBack: () -> Unit, onOpen: (Screen) -> Unit) {
    AdminsOnly(session, onBack)
    val state by session.plugins.collectAsStateWithLifecycle()
    val store by session.catalog.collectAsStateWithLifecycle()
    val installs by session.installs.collectAsStateWithLifecycle()
    val house by session.housekeeping.collectAsStateWithLifecycle()
    val access by session.state.collectAsStateWithLifecycle()
    val here = state.plugins.all.find { it.id == id }
    // One that isn't installed is only known from the store, which says more of it than the news of its install does.
    val offered = remember(store.catalog, state.plugins.isPending, state.plugins.packaged, id) {
        if (here?.installed != null) null else store.catalog?.following(state.plugins)?.all?.find { it.id == id }
    }
    // One that is on its way is known from the news of it. Any other that isn't installed is only in the store.
    val isKnown = here != null || offered != null
    LaunchedEffect(here == null, state.plugins.isPending) { if (here == null && !state.plugins.isPending) session.loadCatalog(CATALOG_AGE_MS) }
    PluginDetails(
        id, offered ?: here, state.plugins.isPending || !isKnown && store.isPending, state.error, { PluginIcon(it, session, pictures, 56.dp) }, onBack, onOpen,
        isOffline = store.isOffline,
        comesAlong = { (store.catalog ?: Catalog(emptyList())).comesAlong(it, session.pluginDetail(id), session.plugins.value.plugins) },
        restart = if (house.waitingForRestart == null) null else ({ HousekeepingRow(session, house, null, isOpen = access.access?.isOpen == true, 0, 1, onOpen) }),
        isInstalling = id in installs, onInstall = { version -> session.installPlugin(id, version) },
    ) { pluginId, isEnabled ->
        session.setPluginEnabled(pluginId, isEnabled)
    }
}

@Composable
internal fun PluginDetails(
    id: String, plugin: Plugin?, isPending: Boolean, error: String?, icon: @Composable (Plugin) -> Unit, onBack: () -> Unit, onOpen: (Screen) -> Unit,
    isOffline: Boolean = false, comesAlong: suspend (Plugin) -> List<String> = { emptyList() }, restart: (@Composable () -> Unit)? = null, isInstalling: Boolean = false, onInstall: suspend (version: String) -> Unit = {},
    onEnable: suspend (pluginId: String, isEnabled: Boolean) -> Unit,
) {
    val failure = remember { Failure() }
    val installed = plugin?.installed
    if (plugin == null) return Page({}, onBack) {
        when {
            isPending && error != null -> Message("Couldn’t load your plugins", error, Modifier.padding(it))
            isPending -> Loading(Modifier.padding(it))
            else -> Message("Not found", if (isOffline) "It isn’t installed, and the plugin store can’t be loaded without the internet." else "There’s nothing called $id.", Modifier.padding(it))
        }
    }
    if (installed == null) return PluginOffer(plugin, comesAlong, icon, restart, onBack, onOpen, isInstalling, onInstall)
    val running = installed.plugin
    val pluginId = installed.pluginId
    val status = installed.status
    // "Started" says nothing the switch doesn't. The last problem is worth knowing even once it has passed.
    val news = status?.message?.takeIf { it.isNotEmpty() && it != "Started" && installed.state == Plugin.State.ON }
    val lastProblem = status?.lastError?.takeIf { it.isNotEmpty() && it != status.message }
    ListPage(plugin.name, onBack, actions = { PluginMenu(plugin, onOpen) }) {
        item { Summary(plugin, icon) }
        changed(plugin, restart)
        if (installed.cantRun) group(listOf(false, true)) { isLink, index ->
            if (isLink) Row("Open Server features", index, 2, { onOpen(settingsScreen("/settings/features")) })
            else Said(Plugin.Words("This plugin can’t run, because WebAssembly is disabled on this server."), index, 2)
        }
        plugin.deprecated?.let { single { Said(Plugin.Words("No longer maintained. $it".trim())) } }
        val rows = listOfNotNull<@Composable (Int, Int) -> Unit>(
            // One that can't run has no options to save.
            if (running == null || pluginId == null || installed.cantRun) null else { index, count ->
                // A plugin's own settings can have an "Enabled" too.
                Row("Enabled", index, count, end = { EnabledSwitch(installed.state == Plugin.State.ON, "${running["name"].string ?: plugin.name} enabled", failure) { onEnable(pluginId, it) } })
            },
            if (news == null && lastProblem == null) null else { index, count ->
                Row("Status", index, count, line = {
                    Column {
                        news?.let { Words(Plugin.Words(it, isProblem = status.isError)) }
                        lastProblem?.let { Words(Plugin.Words("Last problem${status.lastErrorAt?.let(::timeOf)?.let { at -> ", $at" }.orEmpty()}: $it")) }
                    }
                })
            },
            pluginId?.let { { index, count -> Row("Data", index, count, { onOpen(Screen.Web("/data?source=${webPart(it)}")) }) } },
            pluginId?.let { { index, count -> Row("Log", index, count, { onOpen(Screen.PluginLog(id)) }) } },
            { index, count ->
                Row(
                    "About", index, count, { onOpen(Screen.Web(pluginPage(id, "about"))) },
                    line = installed.blockedUpdate?.let { { Text("Updates are disabled on this server") } }, value = { Text(installed.version) },
                )
            },
        )
        group(rows) { row, index -> row(index, rows.size) }
        when (PluginSettings.of(running)) {
            PluginSettings.NONE -> Unit
            PluginSettings.FORM -> single { Row("Settings", onClick = { onOpen(Screen.PluginSettings(id)) }) }
            // The web UI's page for the plugin has them.
            PluginSettings.WEB -> single { Row("Settings", onClick = { onOpen(Screen.Web(pluginPage(id))) }) }
        }
    }
    failure.Dialog()
}

/** The pages about a plugin that few people need: any of its versions, and what tests found. */
@Composable
private fun PluginMenu(plugin: Plugin, onOpen: (Screen) -> Unit) {
    // One the store doesn't list shares no more than its name with what npm and the registry have.
    if (!plugin.isListed) return
    var isOpen by remember { mutableStateOf(false) }
    Box {
        IconButton({ isOpen = true }) { Icon(painterResource(R.drawable.ic_more), "More") }
        DropdownMenu(isOpen, { isOpen = false }) {
            // One the server holds back stays as it is, and so does one that is changing.
            if (plugin.installed?.blockedUpdate == null && plugin.change?.step.let { it != PluginChange.Step.WORKING && it != PluginChange.Step.WAITING })
                DropdownMenuItem({ Text("Versions") }, { isOpen = false; onOpen(Screen.PluginVersions(plugin.id)) })
            DropdownMenuItem({ Text("Checks") }, { isOpen = false; onOpen(Screen.PluginChecks(plugin.id)) })
        }
    }
}

/** The plugin's icon beside what it does. */
@Composable
private fun Summary(plugin: Plugin, icon: @Composable (Plugin) -> Unit) =
    Line(Modifier.padding(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
        icon(plugin)
        if (plugin.line.isNotEmpty()) Text(plugin.line, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }

/** How a change to the plugin ended, with the restart that finishes it. */
private fun LazyListScope.changed(plugin: Plugin, restart: (@Composable () -> Unit)?) {
    val change = plugin.change ?: return
    val words = changeWords(change) ?: return
    val hasRestart = restart != null && change.step == PluginChange.Step.DONE
    group(listOfNotNull(false, true.takeIf { hasRestart })) { isRestart, index -> if (isRestart) restart!!() else Said(words, index, if (hasRestart) 2 else 1) }
}

/** One the boat doesn't have: what it does, and the way to install it. The web's is src/pages/PluginPage.tsx. */
@Composable
private fun PluginOffer(
    plugin: Plugin, comesAlong: suspend (Plugin) -> List<String>, icon: @Composable (Plugin) -> Unit, restart: (@Composable () -> Unit)?, onBack: () -> Unit, onOpen: (Screen) -> Unit,
    isInstalling: Boolean, onInstall: suspend (version: String) -> Unit,
) {
    val failure = remember { Failure() }
    val scope = rememberCoroutineScope()
    // What comes along, while the question about it is open.
    var asking by remember { mutableStateOf<List<String>?>(null) }
    // The server is being asked what comes along, or to install. The session knows of an install this page began before.
    var isAsking by remember { mutableStateOf(false) }
    val isStarting = isAsking || isInstalling
    // News of a change ends the question. One that failed earlier stays, and is no news.
    LaunchedEffect(plugin.change) { if (plugin.change != null) asking = null }
    val now by rememberUpdatedState(plugin)
    fun start(isAsked: Boolean) {
        isAsking = true
        scope.launch {
            try {
                val along = if (isAsked) emptyList() else comesAlong(plugin)
                // Someone else can have begun it while the server was asked what comes along.
                if (now.change?.step in listOf(PluginChange.Step.WORKING, PluginChange.Step.WAITING, PluginChange.Step.DONE)) return@launch
                if (along.isEmpty()) onInstall(plugin.version) else asking = along
            } catch (error: IOException) {
                failure.say("Couldn’t install ${plugin.name}", wordsFor(error))
            } finally {
                isAsking = false
            }
        }
    }
    // While it's happening, the button stays where it was pressed and says so.
    val step = plugin.change?.takeIf { it.step == PluginChange.Step.WORKING || it.step == PluginChange.Step.WAITING }
    ListPage(plugin.name, onBack, actions = { PluginMenu(plugin, onOpen) }) {
        item { Summary(plugin, icon) }
        changed(plugin, restart)
        plugin.deprecated?.let { single { Said(Plugin.Words("No longer maintained. $it".trim())) } }
        if (step != null) item {
            Button({}, Modifier.fillMaxWidth().padding(top = 16.dp), enabled = false) {
                CircularProgressIndicator(Modifier.padding(end = 8.dp).size(16.dp), strokeWidth = 2.dp)
                Text(if (step.step == PluginChange.Step.WAITING) "Waiting…" else "${step.kind.working}…")
            }
        } else if (plugin.change?.step != PluginChange.Step.DONE && plugin.version.isNotEmpty()) item {
            Button({ start(isAsked = false) }, Modifier.fillMaxWidth().padding(top = 16.dp), enabled = !isStarting) { Text("Install") }
        }
        single { Row("About", onClick = { onOpen(Screen.Web(pluginPage(plugin.id, "about"))) }, value = if (plugin.version.isEmpty()) null else ({ Text(plugin.version) })) }
    }
    asking?.let { along ->
        AlertDialog(
            { asking = null },
            title = { Text("Install ${plugin.name}?") },
            text = { Text(Catalog.alongWith(along)) },
            confirmButton = { TextButton({ asking = null; start(isAsked = true) }) { Text("Install") } },
            dismissButton = { TextButton({ asking = null }) { Text("Cancel") } },
        )
    }
    failure.Dialog()
}

private fun changeWords(change: PluginChange): Plugin.Words? = when (change.step) {
    PluginChange.Step.FAILED -> Plugin.Words("${change.kind.failed}.", isProblem = true)
    PluginChange.Step.DONE -> Plugin.Words(
        when (change.kind) {
            PluginChange.Kind.INSTALL -> "Installed. Restart Signal K to start using it."
            PluginChange.Kind.UPDATE -> "Updated. Restart Signal K to use the new version."
            PluginChange.Kind.UNINSTALL -> "Uninstalled. Restart Signal K to finish."
        },
    )
    else -> null
}

/** Something the page says about the plugin, as a row with only words. */
@Composable
private fun Said(words: Plugin.Words, index: Int = 0, count: Int = 1) = SegmentedListItem(
    ListItemDefaults.segmentedShapes(index, count), colors = ListItemDefaults.segmentedColors(containerColor = MaterialTheme.colorScheme.surfaceContainer),
) { Text(words.text, Modifier.fillMaxWidth(), color = if (words.isProblem) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface) }

/** Saves at once, and shows what it is being changed to until that is done. */
@Composable
private fun EnabledSwitch(isOn: Boolean, label: String, failure: Failure, onEnable: suspend (Boolean) -> Unit) {
    val scope = rememberCoroutineScope()
    var saving by remember { mutableStateOf<Boolean?>(null) }
    Switch(
        saving ?: isOn, enabled = saving == null, modifier = Modifier.semantics { contentDescription = label },
        onCheckedChange = {
            saving = it
            scope.launch {
                try {
                    onEnable(it)
                } catch (_: NeedsSettings) {
                    failure.say("Fill in the settings first", "This plugin needs a few details before it can start.")
                } catch (error: IOException) {
                    failure.say("Couldn’t save", wordsFor(error))
                }
                saving = null
            }
        },
    )
}

/** A time the server gave, as this device writes a date and a time. Nothing for one it can't read. */
private fun timeOf(time: String) = try {
    DateFormat.getDateTimeInstance(DateFormat.MEDIUM, DateFormat.SHORT).format(Date.from(Instant.parse(time)))
} catch (_: DateTimeParseException) {
    null
}
