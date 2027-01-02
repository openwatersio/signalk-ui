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
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.R
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.Antennas
import io.openwaters.signalk.core.BoatConnection
import io.openwaters.signalk.core.SchemaForm
import io.openwaters.signalk.core.SettingsFile
import io.openwaters.signalk.core.holdsSameAs
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.choices
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import java.io.IOException

/** The pages the app draws from their files. */
private val FORMS = listOf("boat", "antennas", "timeouts")

/** What a page of the boat's settings opens, by its address in the web UI. One the app doesn't draw opens there. */
internal fun settingsScreen(address: String): Screen = when (address) {
    "/settings/users" -> Screen.Users
    "/settings/devices" -> Screen.AccessDevices
    "/settings/priority" -> Screen.SourcePriority
    "/settings/units" -> Screen.UnitPresets
    BoatConnection.LIST_PAGE -> Screen.Connections
    else -> FORMS.find { SettingsFile.all[it]?.address == address }?.let(Screen::Form) ?: Screen.Web(address)
}

/** What the server answered, with the form and the values it gives. */
private class Loaded(file: SettingsFile, val answer: JsonObject, choices: Map<String, List<String>>) {
    val form = SchemaForm(file, answer, choices)
    val values = form.filled(file.values(answer))
}

/**
 * A page of the boat's settings that is a file: it reads what the server has, draws the file's form, and saves what
 * someone changed. The web's page for the same file is src/settings/ServerSettingsForm.tsx.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsFormPage(session: Session, file: SettingsFile, onClose: () -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val list = rememberLazyListState()
    var loaded by remember { mutableStateOf<Loaded?>(null) }
    val entry = remember { FormEntry(JsonObject(emptyMap())) }
    var values by entry::values
    var errors by entry::errors
    var loadProblem by remember { mutableStateOf<String?>(null) }
    var saveProblem by remember { mutableStateOf<String?>(null) }
    var isSaving by remember { mutableStateOf(false) }
    var isLeaving by remember { mutableStateOf(false) }
    /** What saving would lose, while it is asked about. */
    var question by remember { mutableStateOf<SettingsFile.Question?>(null) }
    // A number typed again as it was is no change, though it is written another way.
    val isChanged = loaded?.let { !it.values.holdsSameAs(values) } == true

    suspend fun load() {
        loadProblem = null
        try {
            val answer = session.load(file)
            val read = Loaded(file, answer, session.choices(file, answer))
            loaded = read
            values = read.values
            errors = emptyMap()
        } catch (error: IOException) {
            // After a save, what was there before would look like changes that nobody saved.
            loaded = null
            loadProblem = wordsFor(error)
        }
    }

    fun send() {
        val from = loaded ?: return
        if (isSaving) return
        isSaving = true
        scope.launch {
            try {
                session.save(file.body(values, from.answer), file, file.restart(values, from.answer))
                // What the server now has is what the next save starts from.
                load()
            } catch (error: IOException) {
                saveProblem = wordsFor(error)
            }
            isSaving = false
        }
    }

    fun save() {
        val from = loaded ?: return
        // Nobody can put right what they can't change.
        errors = from.form.errors(values) - file.fixed
        val first = errors.keys.firstOrNull()?.let { from.form.rowOnPage(it, values) }
        // The first thing that is wrong may be off the screen.
        if (first != null) return scope.launch { list.animateScrollToItem(first) }.let {}
        question = file.question(file.losses(values, from.answer))
        if (question == null) send()
    }

    // A save that was sent goes on, so leaving waits for it.
    fun close() = if (isSaving) Unit else if (isChanged) isLeaving = true else onClose()

    // The app can open here before the boat has answered.
    LaunchedEffect(session, state.url) { if (loaded == null) load() }
    var wasAdmin by remember { mutableStateOf(false) }
    LaunchedEffect(state.access, state.isClosed) {
        // Someone signed out, or may no longer change the boat's settings.
        val access = state.access
        if (state.isClosed || access?.isAdmin == false || access == null && wasAdmin) onClose()
        wasAdmin = access?.isAdmin == true
    }

    BackHandler(isChanged || isSaving) { if (!isSaving) isLeaving = true }
    SchemaFormPage(
        loaded?.form, entry, list, isEnabled = !isSaving, fixed = file.fixed,
        bar = {
            TopAppBar(
                { Text(file.title) },
                navigationIcon = { IconButton(::close, enabled = !isSaving) { Icon(painterResource(R.drawable.ic_close), contentDescription = "Close") } },
                actions = { TextButton(::save, enabled = isChanged && !isSaving) { Text("Save") } },
            )
        },
    ) { inside ->
        val problem = loadProblem
        if (problem == null) Loading(Modifier.padding(inside))
        else Message(if (file.convert == Antennas.NAME) "Couldn’t load the antennas" else "Couldn’t load. $problem", problem.takeIf { file.convert == Antennas.NAME }, Modifier.padding(inside)) { TextButton({ scope.launch { load() } }) { Text("Try again") } }
    }

    if (isLeaving) AlertDialog(
        onDismissRequest = { isLeaving = false },
        title = { Text("Leave without saving?") },
        confirmButton = { TextButton({ isLeaving = false; onClose() }) { Text("Leave", color = MaterialTheme.colorScheme.error) } },
        dismissButton = { TextButton({ isLeaving = false }) { Text("Keep editing") } },
    )
    question?.let { asked ->
        AlertDialog(
            onDismissRequest = { question = null },
            title = { Text(asked.title) },
            confirmButton = { TextButton({ question = null; send() }) { Text(asked.action, color = MaterialTheme.colorScheme.error) } },
            dismissButton = { TextButton({ question = null }) { Text("Cancel") } },
        )
    }
    saveProblem?.let { why ->
        AlertDialog(
            onDismissRequest = { saveProblem = null },
            title = { Text("Couldn’t save") },
            text = { Text(why) },
            confirmButton = { TextButton({ saveProblem = null }) { Text("OK") } },
        )
    }
}
