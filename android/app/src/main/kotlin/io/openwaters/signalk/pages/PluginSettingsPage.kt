package io.openwaters.signalk.pages

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.BackButton
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.PhoneFoot
import io.openwaters.signalk.R
import io.openwaters.signalk.core.PluginSettings
import io.openwaters.signalk.core.SchemaForm
import io.openwaters.signalk.core.bool
import io.openwaters.signalk.core.fields
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.holdsSameAs
import io.openwaters.signalk.core.read
import io.openwaters.signalk.core.rebased
import io.openwaters.signalk.core.string
import io.openwaters.signalk.core.withItemsMoved
import io.openwaters.signalk.core.writing
import io.openwaters.signalk.covered
import io.openwaters.signalk.rowOf
import io.openwaters.signalk.schemaFormRows
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.savePluginSettings
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import java.io.IOException

/**
 * A plugin's settings as the app's own form, for a schema that [PluginSettings] says it draws. The web's is
 * src/settings/PluginSettings.tsx.
 *
 * @param id the plugin's package name.
 */
@Composable
fun PluginSettingsPage(session: Session, id: String, onClose: () -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    val plugins by session.plugins.collectAsStateWithLifecycle()
    val running = plugins.plugins.all.find { it.id == id }?.installed?.plugin
    // The form that opened stays while someone types, whatever the plugin says about its settings later. Its values follow the boat's.
    var opened by remember(id) { mutableStateOf<JsonObject?>(null) }
    if (opened == null && running != null && PluginSettings.of(running) == PluginSettings.FORM) opened = running
    var wasAdmin by remember { mutableStateOf(false) }
    LaunchedEffect(state.access, state.isClosed, plugins.plugins.isPending, running == null, opened == null) {
        val access = state.access
        // Someone signed out, may no longer change the boat's settings, or there is no form to show.
        val isOver = state.isClosed || access?.isAdmin == false || access == null && wasAdmin || opened == null && !plugins.plugins.isPending
        if (isOver) onClose()
        wasAdmin = access?.isAdmin == true
    }
    val plugin = opened
    val pluginId = plugin?.get("id").string
    if (plugin == null || pluginId == null) Page({}, onClose) {
        plugins.error?.let { why -> Message("Couldn’t load your plugins", why, Modifier.padding(it)) } ?: Loading(Modifier.padding(it))
    }
    else PluginSettingsForm(plugin["name"].string ?: id, plugin["schema"], (running ?: plugin)["data"], onClose) { enables, settings ->
        session.savePluginSettings(pluginId, enables, settings)
    }
}

/**
 * @param data the plugin's options as the server has them, with its settings under "configuration".
 * @param onSave saves the settings, and enables the plugin when they are saved for the first time. It is handed what
 * makes the settings to save of the ones the server has by then, which someone else can have changed.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PluginSettingsForm(title: String, schema: JsonElement?, data: JsonElement?, onClose: () -> Unit, onSave: suspend (enables: Boolean, settings: (saved: JsonObject?) -> JsonObject) -> Unit) {
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    val form = remember(schema) { SchemaForm(JsonObject(schema.fields)) }
    val saved = remember(form, data) { form.filled(JsonObject(data["configuration"].fields), isPlugin = true) }
    // Settings that were never saved are saved with the plugin turned on, as someone who fills them in means to use it.
    val isFirstTime = data["configuration"].let { it == null || it is JsonNull } && data["enabled"].bool != true
    // What the settings here were last made from: what was saved when the form last heard, or what the server had when it refused a save.
    var basis by remember { mutableStateOf(saved) }
    var heard by remember { mutableStateOf(saved) }
    var values by remember { mutableStateOf(saved) }
    var errors by remember { mutableStateOf(emptyMap<String, String>()) }
    var isSaving by remember { mutableStateOf(false) }
    var isLeaving by remember { mutableStateOf(false) }
    val failure = remember { Failure() }
    // The item of a list that is open, which is a group of settings with a page of its own: its list and its place there.
    var opened by remember { mutableStateOf<Pair<SchemaForm.Field, Int>?>(null) }
    val item = opened?.let { (list, index) ->
        // The list can have gone, or lost the item, with what someone else saved.
        val shown = form.groups(values).any { group -> group.fields.any { it.id == list.id } }
        (values.read(list.path) as? JsonArray)?.getOrNull(index)?.takeIf { shown }?.let { Triple(list, index, it as? JsonObject ?: JsonObject(emptyMap())) }
    }
    val itemList = rememberLazyListState()
    // A number typed again as it was is no change, though it is written another way.
    var isChanged = !basis.holdsSameAs(values)
    // Settings can change elsewhere. The new ones are taken, except for the settings someone here has changed.
    if (heard !== saved) {
        val before = values
        values = values.rebased(basis, saved)
        // An item is known by its place, which is another item's once someone else changed the list. So is what was wrong in one.
        for (list in form.groups(before).flatMap { it.fields }.filter { it.kind is SchemaForm.Kind.List }) {
            val was = before.read(list.path)
            val now = values.read(list.path)
            if (was == now || was != null && now != null && was.holdsSameAs(now)) continue
            if (opened?.first?.id == list.id) opened = null
            errors = errors.filterKeys { it != list.id && !it.startsWith("${list.id}.") }
        }
        basis = saved
        heard = saved
        isChanged = !saved.holdsSameAs(values)
    }

    /** Where a setting is in the list below, which can start with what the plugin says about its settings. */
    fun rowOf(id: String) = form.rowOf(id, values)?.let { it + if (schema["description"].string != null) 1 else 0 }

    fun save() {
        if (isSaving) return
        errors = form.errors(values)
        val first = errors.keys.firstOrNull()?.let { rowOf(it) }
        // The first thing that is wrong may be off the screen.
        if (first != null) return scope.launch { list.animateScrollToItem(first) }.let {}
        if (errors.isNotEmpty()) return
        isSaving = true
        scope.launch {
            try {
                val mine = values
                val since = basis
                // Only what was changed here goes onto what the server has by then. One that has nothing saved gets all of it.
                onSave(isFirstTime) { now ->
                    if (now == null) return@onSave mine
                    val theirs = form.filled(now, isPlugin = true)
                    val merged = mine.rebased(since, theirs)
                    // What someone else saved meanwhile can leave the settings short of what the plugin asks for.
                    form.errors(merged).let { if (it.isNotEmpty()) throw Unfit(merged, theirs, it) }
                    merged
                }
                onClose()
            } catch (unfit: Unfit) {
                // Nothing was saved. The form shows what the settings would have been, and what is wrong with them.
                values = unfit.settings
                // An item is known by its place, which someone else's save can have given to another.
                opened = null
                // What someone else saved is in them now, and is theirs at the next save too.
                basis = unfit.saved
                errors = unfit.errors
                rowOf(unfit.errors.keys.first())?.let { list.animateScrollToItem(it) }
            } catch (error: IOException) {
                failure.say("Couldn’t save", wordsFor(error))
            }
            isSaving = false
        }
    }

    // A save that was sent goes on, so leaving waits for it.
    fun close() = if (isSaving) Unit else if (isChanged) isLeaving = true else onClose()

    /** Puts a list as someone left it, with what was wrong in its items where they are now. */
    fun put(list: SchemaForm.Field, items: List<JsonElement>, from: List<Int?>) {
        values = values.writing(JsonArray(items), list.path)
        // It is a list now, whatever was there.
        errors = (errors - list.id).withItemsMoved(list.id, from)
    }

    BackHandler(isChanged || isSaving) { if (!isSaving) isLeaving = true }
    BackHandler(item != null) { opened = null }
    Scaffold(
        topBar = {
            if (item == null) TopAppBar(
                // A plugin's name can be long, and the bar has one line beside the button.
                { Text(title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                navigationIcon = { IconButton(::close, enabled = !isSaving) { Icon(painterResource(R.drawable.ic_close), contentDescription = "Close") } },
                actions = { TextButton(::save, enabled = (isChanged || isFirstTime) && !isSaving) { Text(if (isFirstTime) "Save and enable" else "Save") } },
            ) else {
                val (list, index, held) = item
                val name = form.itemName(list, held, index)
                TopAppBar(
                    { Text(name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    navigationIcon = { BackButton { opened = null } },
                    actions = {
                        IconButton(
                            {
                                val items = values.read(list.path) as? JsonArray ?: return@IconButton
                                opened = null
                                put(list, items.filterIndexed { place, _ -> place != index }, items.indices.filter { it != index })
                            },
                            enabled = !isSaving,
                        ) { Icon(painterResource(R.drawable.ic_delete), contentDescription = "Remove $name") }
                    },
                )
            }
        },
        bottomBar = { PhoneFoot() },
        contentWindowInsets = covered,
    ) { inside ->
        val direction = LocalLayoutDirection.current
        val padding = PaddingValues(
            start = inside.calculateStartPadding(direction) + 16.dp, end = inside.calculateEndPadding(direction) + 16.dp,
            top = inside.calculateTopPadding(), bottom = inside.calculateBottomPadding() + 24.dp,
        )
        // The keyboard covers the foot of the page, so its room isn't added to that.
        val room = Modifier.fillMaxSize().consumeWindowInsets(PaddingValues(bottom = inside.calculateBottomPadding())).imePadding()
        if (item == null) LazyColumn(room, list, contentPadding = padding, verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap)) {
            // A plugin often says here what its settings are for, or where to get a key.
            schema["description"].string?.let { words -> item(key = "about") { About(words) } }
            schemaFormRows(
                form, values, errors, isEnabled = !isSaving, isPlugin = true,
                onOpen = { list, index ->
                    opened = list to index
                    scope.launch { itemList.scrollToItem(0) }
                },
                onItems = { list, items, from -> put(list, items, from) },
            ) { path, value -> values = values.writing(value, path) }
        } else {
            val (list, index, held) = item
            val at = "${list.id}.$index"
            val inItem = form.itemForm(list) ?: return@Scaffold
            LazyColumn(room, itemList, contentPadding = padding, verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap)) {
                inItem.schema["description"].string?.let { words -> item(key = "about") { About(words) } }
                schemaFormRows(inItem, held, errors.filterKeys { it.startsWith("$at.") }.mapKeys { it.key.removePrefix(at) }, isEnabled = !isSaving, isPlugin = true) { path, value ->
                    val items = values.read(list.path) as? JsonArray ?: return@schemaFormRows
                    // An item stays in its list with nothing in it.
                    values = values.writing(JsonArray(items.mapIndexed { place, it -> if (place == index) held.writing(value, path) else it }), list.path)
                }
            }
        }
    }

    if (isLeaving) AlertDialog(
        onDismissRequest = { isLeaving = false },
        title = { Text("Leave without saving?") },
        confirmButton = { TextButton({ isLeaving = false; onClose() }) { Text("Leave", color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton({ isLeaving = false }) { Text("Keep editing") } },
    )
    failure.Dialog()
}

/** What a plugin says its settings, or the items of a list, are for. */
@Composable
private fun About(words: String) = Text(words, Modifier.padding(horizontal = 16.dp, vertical = 8.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)

/** The settings as they would be saved onto what the server has, which the plugin's schema refuses. */
private class Unfit(val settings: JsonObject, val saved: JsonObject, val errors: Map<String, String>) : IOException()
