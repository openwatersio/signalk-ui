package io.openwaters.signalk

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextRange
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import io.openwaters.signalk.core.Dashboard
import io.openwaters.signalk.core.Home
import io.openwaters.signalk.core.SavedDashboards
import io.openwaters.signalk.core.string
import io.openwaters.signalk.pages.Ask
import io.openwaters.signalk.pages.words
import io.openwaters.signalk.server.HomeState
import io.openwaters.signalk.server.OwnDashboardsStay
import io.openwaters.signalk.server.Session
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import java.io.IOException

/** The dashboards while someone changes them. Nothing is saved until Done. */
class DashboardEditing private constructor(private val from: SavedDashboards, private val began: String) {
    private var draft by mutableStateOf(from)
    /** What changes while it is being saved would be lost with the editing, so nothing does. */
    var isSaving by mutableStateOf(false)
    /** The dashboard that shows, by its id. */
    var shown by mutableStateOf(began)
    /** One that was just added, whose name is there to be typed over. */
    var added by mutableStateOf<String?>(null)

    val dashboards get() = draft
    val isChanged get() = draft != from
    val count get() = draft.pages.size
    val index get() = draft.ids.indexOf(shown).coerceAtLeast(0)
    val name get() = draft.pages[index]["name"].string.orEmpty()
    /** Whether nothing is on it. One that an early version saved from a template has what the template finds, which only the web shows. */
    val isEmpty get() = (draft.pages[index]["items"] as? JsonArray).isNullOrEmpty() && draft.pages[index]["preset"] == null

    fun rename(name: String) { if (!isSaving) draft = draft.renaming(index, name) }
    fun setIcon(icon: String) { if (!isSaving) draft = draft.settingIcon(index, icon) }

    fun move(id: String, by: Int) {
        if (isSaving) return
        val at = draft.ids.indexOf(id)
        draft = draft.moving(at, at + by)
    }

    fun add() {
        if (isSaving) return
        draft = draft.adding()
        shown = draft.ids.last()
        added = shown
    }

    fun remove() {
        if (isSaving) return
        draft = draft.removing(index)
        if (shown !in draft.ids) shown = began.takeIf { it in draft.ids } ?: draft.ids.first()
    }

    /** The dashboard to show once the editing has ended, or none for the first. */
    fun dashboard(isSaved: Boolean): String? {
        val ids = (if (isSaved) draft else from).ids
        // Without saving, one that was removed is there again.
        return (shown.takeIf { it in ids && (isSaved || began in draft.ids) } ?: began).takeIf { it in ids.drop(1) }
    }

    companion object {
        /** @param dashboard which one shows, by its id, or none for the first. */
        fun of(home: HomeState, dashboard: String?): DashboardEditing? {
            val from = home.home?.saved?.takeIf { home.canEdit }?.identified() ?: return null
            return DashboardEditing(from, dashboard?.takeIf { it in from.ids } ?: from.ids.first())
        }
    }
}

/** What is being changed on one boat, and what comes of it. Android can make the screen again meanwhile, so this outlives it. */
class Editor(private val session: Session) {
    private val scope = CoroutineScope(Dispatchers.Main.immediate)
    private var navigator: Navigator? = null
    var now by mutableStateOf<DashboardEditing?>(null)
        private set
    var isSaving by mutableStateOf(false)
        private set
    /** What goes on once someone agrees to lose their changes. */
    var asked by mutableStateOf<(() -> Unit)?>(null)
    var problem by mutableStateOf<Pair<String, String>?>(null)

    /** Goes on with the pages of a screen that was made again, or with none once it is gone or shows another boat. What was asked led on from the last one's. */
    fun follow(navigator: Navigator?) {
        this.navigator = navigator
        asked = null
    }

    fun start(dashboard: String?) { now = DashboardEditing.of(session.home.value, dashboard) }

    /** Home with the changes, while there are any. */
    fun shown(home: Home?): Home? = now?.let { home?.showing(it.dashboards) } ?: home

    /** Goes somewhere else, and asks first when that loses changes. */
    fun leave(go: () -> Unit) {
        val editing = now ?: return go()
        if (isSaving) return
        val end = { finish(editing, isSaved = false); go() }
        if (editing.isChanged) asked = end else end()
    }

    fun cancel() { now?.let { finish(it, isSaved = false) } }

    fun save(forEveryone: Boolean) {
        val editing = now ?: return
        // Two taps can both come before the button is off.
        if (isSaving) return
        scope.launch {
            editing.isSaving = true
            try {
                val isSaved = attempt(if (forEveryone) "Couldn’t save it for everyone" else "Couldn’t save Home") {
                    if (forEveryone) session.saveForEveryone(editing.dashboards) else if (editing.isChanged) session.save(editing.dashboards)
                }
                if (isSaved) finish(editing, isSaved = true)
            } catch (error: OwnDashboardsStay) {
                // Everyone has them, but the list here is still the one the editing began with.
                problem = "Couldn’t save Home" to error.why.words
                finish(editing, isSaved = false)
            } finally {
                editing.isSaving = false
            }
        }
    }

    fun undo() { scope.launch { attempt("Couldn’t save Home") { session.undoDashboards() } } }

    private fun finish(editing: DashboardEditing, isSaved: Boolean) {
        if (now !== editing) return
        now = null
        navigator?.run { if (place == Place.HOME) goToDashboard(editing.dashboard(isSaved)) }
    }

    private suspend fun attempt(title: String, act: suspend () -> Unit): Boolean {
        isSaving = true
        try {
            act()
            return true
        } catch (error: OwnDashboardsStay) {
            throw error
        } catch (error: IOException) {
            problem = title to error.words
            return false
        } finally {
            isSaving = false
        }
    }
}

val LocalEditor = compositionLocalOf<Editor?> { null }

/** What the editor asks and says, over whichever page is open. */
@Composable
fun EditorDialogs(editor: Editor) {
    editor.asked?.let {
        Ask("Leave without saving?", "Your changes to the dashboards will be lost.", "Leave", "Keep editing", onClose = { editor.asked = null }, onYes = it)
    }
    editor.problem?.let { (title, why) ->
        AlertDialog(
            { editor.problem = null }, title = { Text(title) }, text = { Text(why) },
            confirmButton = { TextButton({ editor.problem = null }) { Text("Close") } },
        )
    }
}

/**
 * What a dashboard has in its top bar for changing it: "…" with Edit, and Done while it is edited.
 *
 * @param canAddHere whether one is added here, where the dashboards aren't listed.
 */
@Composable
fun DashboardTools(editor: Editor, home: HomeState, dashboard: String?, canAddHere: Boolean, canSaveForEveryone: Boolean) {
    val editing = editor.now
    var isOpen by remember { mutableStateOf(false) }
    var isRemoving by remember { mutableStateOf(false) }
    fun choose(act: () -> Unit) = { isOpen = false; act() }
    Box {
        IconButton({ isOpen = true }, enabled = !editor.isSaving) { Icon(painterResource(R.drawable.ic_more), "More") }
        DropdownMenu(isOpen, { isOpen = false }) {
            if (editing == null) {
                DropdownMenuItem({ Text("Edit") }, choose { editor.start(dashboard) }, enabled = home.canEdit)
                if (home.hasOwn) DropdownMenuItem({ Text("Undo my changes") }, choose(editor::undo))
            } else {
                if (canAddHere) DropdownMenuItem({ Text("Add a dashboard") }, choose(editing::add))
                DropdownMenuItem({ Text("Move earlier") }, choose { editing.move(editing.shown, -1) }, enabled = editing.index > 0)
                DropdownMenuItem({ Text("Move later") }, choose { editing.move(editing.shown, 1) }, enabled = editing.index < editing.count - 1)
                // The last one left stays.
                DropdownMenuItem({ Text("Remove dashboard") }, choose { if (editing.isEmpty) editing.remove() else isRemoving = true }, enabled = editing.count > 1)
                if (editing.isChanged) DropdownMenuItem({ Text("Cancel") }, choose(editor::cancel))
            }
        }
    }
    if (editing == null) return
    Box(Modifier.padding(horizontal = 8.dp)) {
        var isChoosing by remember { mutableStateOf(false) }
        Button({ if (editing.isChanged && canSaveForEveryone) isChoosing = true else editor.save(forEveryone = false) }, enabled = !editor.isSaving) { Text("Done") }
        DropdownMenu(isChoosing, { isChoosing = false }) {
            DropdownMenuItem({ Text("Save for me") }, { isChoosing = false; editor.save(forEveryone = false) })
            DropdownMenuItem({ Text("Save for everyone") }, { isChoosing = false; editor.save(forEveryone = true) })
        }
    }
    if (isRemoving) Ask(
        "Remove ${editing.dashboards.nameAt(editing.index)}?", "Everything on it goes with it. Apps stay installed, and can be found by searching.",
        "Remove", "Cancel", onClose = { isRemoving = false }, onYes = editing::remove,
    )
}

/** A dashboard's heading while it is edited: its icon and its name, each changed where it is. */
@Composable
fun Naming(editing: DashboardEditing, icon: String?) = key(editing.shown) {
    val density = LocalDensity.current
    // The bar is as tall at any text size, and cuts off what doesn't fit.
    CompositionLocalProvider(LocalDensity provides Density(density.density, density.fontScale.coerceAtMost(1.3f))) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            IconChoice(icon, isOn = !editing.isSaving, editing::setIcon)
            NameField(editing)
        }
    }
}

@Composable
private fun NameField(editing: DashboardEditing) {
    val saved = editing.name
    // What is typed is kept as typed. The saved name is trimmed, and would take a space away as it is typed.
    var typed by remember { mutableStateOf(TextFieldValue(saved, TextRange(saved.length))) }
    // One that is moved is given the name it had by its place.
    if (typed.text.trim() != saved.trim()) typed = TextFieldValue(saved, TextRange(saved.length))
    val focus = remember { FocusRequester() }
    val manager = LocalFocusManager.current
    LaunchedEffect(Unit) {
        if (editing.added != editing.shown) return@LaunchedEffect
        editing.added = null
        focus.requestFocus()
        typed = typed.copy(selection = TextRange(0, typed.text.length))
    }
    TextField(
        typed,
        {
            typed = if (it.text.length > NAME_LENGTH) typed else it
            editing.rename(typed.text)
        },
        enabled = !editing.isSaving, modifier = Modifier.widthIn(max = 320.dp).focusRequester(focus).semantics { contentDescription = "Dashboard name" },
        textStyle = MaterialTheme.typography.titleMedium, singleLine = true, shape = MaterialTheme.shapes.medium,
        placeholder = { Text(SavedDashboards.defaultName(editing.index), style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurface) },
        keyboardOptions = KeyboardOptions(KeyboardCapitalization.Sentences, imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions(onDone = { manager.clearFocus() }),
        colors = TextFieldDefaults.colors(focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent),
    )
}

private const val NAME_LENGTH = 40

@Composable
private fun IconChoice(icon: String?, isOn: Boolean, onChange: (String) -> Unit) = Box {
    var isOpen by remember { mutableStateOf(false) }
    IconButton({ isOpen = true }, enabled = isOn) { Icon(painterResource(iconOf(icon)), "Icon") }
    DropdownMenu(isOpen, { isOpen = false }) {
        Column(Modifier.padding(horizontal = 8.dp)) {
            for (row in Dashboard.ICONS.chunked(4)) Row {
                for (each in row) {
                    val isChosen = each == icon
                    Box(
                        Modifier.background(if (isChosen) MaterialTheme.colorScheme.secondaryContainer else Color.Transparent, CircleShape)
                            .selectable(isChosen, role = Role.RadioButton) { isOpen = false; onChange(each) }.padding(14.dp),
                    ) { Icon(painterResource(iconOf(each)), ICON_NAMES[each] ?: each) }
                }
            }
        }
    }
}

/** What each icon is called where it is chosen. */
private val ICON_NAMES = mapOf(
    "home" to "House", "sailboat" to "Sailboat", "wind" to "Wind", "compass" to "Compass", "map" to "Map", "anchor" to "Anchor", "gauge" to "Gauge",
    "battery" to "Battery", "droplet" to "Drop", "engine" to "Engine", "thermometer" to "Thermometer", "cloud" to "Cloud", "lightbulb" to "Light",
    "fish" to "Fish", "wrench" to "Wrench", "star" to "Star",
)
