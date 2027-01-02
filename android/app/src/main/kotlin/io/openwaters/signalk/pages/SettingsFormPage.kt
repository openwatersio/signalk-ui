package io.openwaters.signalk.pages

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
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
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.R
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.Antennas
import io.openwaters.signalk.core.SchemaForm
import io.openwaters.signalk.core.SettingsFile
import io.openwaters.signalk.core.holdsSameAs
import io.openwaters.signalk.core.lastingPlace
import io.openwaters.signalk.core.removing
import io.openwaters.signalk.core.withoutItem
import io.openwaters.signalk.core.writing
import io.openwaters.signalk.covered
import io.openwaters.signalk.rowOf
import io.openwaters.signalk.rowOfLast
import io.openwaters.signalk.schemaFormRows
import io.openwaters.signalk.server.ServerError
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.choices
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import java.io.IOException

/** The pages the app draws itself. The rest of the boat's settings open in the web UI. */
private val FORMS = listOf("boat", "antennas", "timeouts")

/** What a page of the boat's settings opens, by its address in the web UI. */
internal fun settingsScreen(address: String): Screen =
    FORMS.find { SettingsFile.all[it]?.address == address }?.let(Screen::Form) ?: Screen.Web(address)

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
    var values by remember { mutableStateOf(JsonObject(emptyMap())) }
    var errors by remember { mutableStateOf(emptyMap<String, String>()) }
    var removed by remember { mutableStateOf(emptySet<List<String>>()) }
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
        val first = errors.keys.firstOrNull()?.let { from.form.rowOf(it, values) }
        // The first thing that is wrong may be off the screen.
        if (first != null) return scope.launch { list.animateScrollToItem(first) }.let {}
        question = file.question(file.losses(values, from.answer))
        if (question == null) send()
    }

    fun add(to: List<String>) {
        val form = loaded?.form ?: return
        values = form.adding(to, values)
        val row = form.rowOfLast(to, values) ?: return
        scope.launch {
            // The list has the new rows once it has been drawn again.
            withFrameNanos {}
            list.animateScrollToItem(row)
        }
    }

    fun remove(item: List<String>) {
        values = values.removing(item)
        errors = errors.withoutItem(item)
        removed = removed + setOf(lastingPlace(item, removed))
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
    Scaffold(
        topBar = {
            TopAppBar(
                { Text(file.title) },
                navigationIcon = { IconButton(::close, enabled = !isSaving) { Icon(painterResource(R.drawable.ic_close), contentDescription = "Close") } },
                actions = { TextButton(::save, enabled = isChanged && !isSaving) { Text("Save") } },
            )
        },
        contentWindowInsets = covered,
    ) { inside ->
        val direction = LocalLayoutDirection.current
        val form = loaded?.form
        val problem = loadProblem
        if (form != null) LazyColumn(
            Modifier.fillMaxSize().imePadding(), list,
            contentPadding = PaddingValues(
                start = inside.calculateStartPadding(direction) + 16.dp, end = inside.calculateEndPadding(direction) + 16.dp,
                top = inside.calculateTopPadding(), bottom = inside.calculateBottomPadding() + 24.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
        ) {
            schemaFormRows(form, values, errors, isEnabled = !isSaving, fixed = file.fixed, removed = removed, onAdd = ::add, onRemove = ::remove) { path, value -> values = values.writing(value, path) }
        }
        else if (problem == null) Loading(Modifier.padding(inside))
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
