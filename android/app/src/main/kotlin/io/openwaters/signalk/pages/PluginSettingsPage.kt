package io.openwaters.signalk.pages

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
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
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.savePluginSettings
import kotlinx.coroutines.launch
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
    val entry = remember { FormEntry(saved) }
    var values by entry::values
    var errors by entry::errors
    var isSaving by remember { mutableStateOf(false) }
    var isLeaving by remember { mutableStateOf(false) }
    val failure = remember { Failure() }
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
            if (entry.opened?.first?.id == list.id) entry.opened = null
            errors = errors.filterKeys { it != list.id && !it.startsWith("${list.id}.") }
        }
        basis = saved
        heard = saved
        isChanged = !saved.holdsSameAs(values)
    }

    fun save() {
        if (isSaving) return
        errors = form.errors(values)
        val first = errors.keys.firstOrNull()?.let { form.rowOnPage(it, values) }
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
                entry.opened = null
                // What someone else saved is in them now, and is theirs at the next save too.
                basis = unfit.saved
                errors = unfit.errors
                form.rowOnPage(unfit.errors.keys.first(), values)?.let { list.animateScrollToItem(it) }
            } catch (error: IOException) {
                failure.say("Couldn’t save", wordsFor(error))
            }
            isSaving = false
        }
    }

    // A save that was sent goes on, so leaving waits for it.
    fun close() = if (isSaving) Unit else if (isChanged) isLeaving = true else onClose()

    BackHandler(isChanged || isSaving) { if (!isSaving) isLeaving = true }
    SchemaFormPage(
        form, entry, list, isEnabled = !isSaving, isPlugin = true,
        bar = {
            TopAppBar(
                // A plugin's name can be long, and the bar has one line beside the button.
                { Text(title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                navigationIcon = { IconButton(::close, enabled = !isSaving) { Icon(painterResource(R.drawable.ic_close), contentDescription = "Close") } },
                actions = { TextButton(::save, enabled = (isChanged || isFirstTime) && !isSaving) { Text(if (isFirstTime) "Save and enable" else "Save") } },
            )
        },
    )

    if (isLeaving) AlertDialog(
        onDismissRequest = { isLeaving = false },
        title = { Text("Leave without saving?") },
        confirmButton = { TextButton({ isLeaving = false; onClose() }) { Text("Leave", color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton({ isLeaving = false }) { Text("Keep editing") } },
    )
    failure.Dialog()
}

/** The settings as they would be saved onto what the server has, which the plugin's schema refuses. */
private class Unfit(val settings: JsonObject, val saved: JsonObject, val errors: Map<String, String>) : IOException()
