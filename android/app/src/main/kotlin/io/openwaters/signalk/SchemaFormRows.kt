package io.openwaters.signalk

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row as Line
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenu
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.editableText
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import io.openwaters.signalk.core.SchemaForm
import io.openwaters.signalk.core.bool
import io.openwaters.signalk.core.entry
import io.openwaters.signalk.core.enteredNumber
import io.openwaters.signalk.core.read
import io.openwaters.signalk.core.string
import io.openwaters.signalk.core.text
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * The rows of a form made from a schema, for a list. It draws what the form has for the values, and says what someone
 * enters. Loading, saving and leaving belong to the page around it.
 *
 * @param errors what is wrong, by the setting's `id`.
 * @param suggestions what to offer under a text field that takes any text, by the setting's `id`. One whose list is empty can get some later.
 * @param isPlugin a plugin's settings start as the standard admin UI starts them, and so does an item added to a list.
 * @param onOpen opens an item of a list whose items are groups of settings, by the list and the item's place in it.
 * A page that has nowhere to open one draws no lists.
 * @param onItems is handed a list as someone left it, and for each place where its item was, or nothing for a new one.
 * @param onChange is handed where the setting's value is in the form, and the value, or nothing once it is empty.
 */
fun LazyListScope.schemaFormRows(
    form: SchemaForm, values: JsonObject, errors: Map<String, String>, isEnabled: Boolean = true, fixed: Set<String> = emptySet(), isPlugin: Boolean = false,
    suggestions: Map<String, List<String>> = emptyMap(),
    onOpen: ((list: SchemaForm.Field, index: Int) -> Unit)? = null,
    onItems: ((list: SchemaForm.Field, items: JsonArray, from: List<Int?>) -> Unit)? = null,
    onChange: (path: List<String>, value: JsonElement?) -> Unit,
) {
    for (part in form.parts(values, hasLists = onOpen != null)) when (part) {
        is Part.Title -> item { Heading(part.title) }
        is Part.Settings -> group(part.fields, part.title, key = { it.id }) { field, index ->
            Setting(field, values.read(field.path), errors[field.id], index, part.fields.size, isEnabled && field.id !in fixed, suggestions[field.id]) { onChange(field.path, it) }
        }
        is Part.Items -> item(key = part.list.id) {
            val list = part.list
            val items = values.read(list.path) as? JsonArray ?: JsonArray(emptyList())
            Items(form, list, items, errors, isEnabled && list.id !in fixed, isPlugin, { onOpen?.invoke(list, it) }) { changed, from -> onItems?.invoke(list, changed, from) ?: onChange(list.path, changed) }
        }
    }
}

/** What the form has, as the list draws it: a list is a group of its own, and the settings before and after it are theirs. */
private sealed interface Part {
    /** The heading of a group that starts with a list, which has a heading of its own. */
    data class Title(val title: String) : Part
    data class Settings(val title: String?, val fields: List<SchemaForm.Field>) : Part
    data class Items(val list: SchemaForm.Field) : Part
}

private fun SchemaForm.parts(values: JsonElement, hasLists: Boolean = true): List<Part> = groups(values).flatMap { group ->
    val parts = mutableListOf<Part>()
    var title = group.title
    var settings = mutableListOf<SchemaForm.Field>()
    fun flush() {
        if (settings.isNotEmpty()) parts += Part.Settings(title, settings).also { title = null }
        settings = mutableListOf()
    }
    for (field in group.fields) {
        if (field.kind !is SchemaForm.Kind.List) settings += field else if (hasLists) {
            flush()
            title?.let { parts += Part.Title(it) }
            title = null
            parts += Part.Items(field)
        }
    }
    flush()
    parts
}

/**
 * Where a setting is among the rows, to scroll to it. Each group's heading, or the space above it, is one too, and a list
 * is one with all its items.
 */
fun SchemaForm.rowOf(id: String, values: JsonObject): Int? {
    var row = 0
    for (part in parts(values)) when (part) {
        is Part.Title -> row++
        is Part.Settings -> {
            val at = part.fields.indexOfFirst { it.id == id }
            if (at >= 0) return row + 1 + at
            row += 1 + part.fields.size
        }
        is Part.Items -> if (id == part.list.id || id.startsWith("${part.list.id}.")) return row else row++
    }
    return null
}

@Composable
private fun Setting(
    field: SchemaForm.Field, value: JsonElement?, error: String?, index: Int, count: Int, isEnabled: Boolean, suggestions: List<String>?,
    onChange: (JsonElement?) -> Unit,
) {
    if (field.kind == SchemaForm.Kind.Toggle) {
        val isOn = value.bool == true
        Row(
            field.title, index, count, onClick = { if (isEnabled) onChange(JsonPrimitive(!isOn)) }, line = under(field, error),
            end = { Switch(isOn, onCheckedChange = null, enabled = isEnabled) }, isOn = isOn,
        )
    } else FieldRow(index, count) { Editor(field, value, error, isEnabled, suggestions, onChange) }
}

/** The field that a setting is typed or chosen in. */
@Composable
private fun Editor(field: SchemaForm.Field, value: JsonElement?, error: String?, isEnabled: Boolean, suggestions: List<String>? = null, onChange: (JsonElement?) -> Unit) {
    when (val kind = field.kind) {
        is SchemaForm.Kind.Choice -> Choice(field, kind.options, value, error, isEnabled, onChange)
        is SchemaForm.Kind.Text -> {
            val enter = { text: String -> onChange(if (text.isEmpty()) null else JsonPrimitive(text)) }
            if (kind.isSecret) Secret(field, value.string.orEmpty(), error, isEnabled, enter)
            else if (suggestions != null) Suggesting(field, value.string.orEmpty(), suggestions, error, isEnabled, enter)
            else Entry(field, value.string.orEmpty(), error, isEnabled, KeyboardOptions(KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Next), enter)
        }
        is SchemaForm.Kind.Number -> {
            // What someone types stays as they typed it, so "1." isn't rewritten while they go on.
            var typed by remember { mutableStateOf("") }
            Entry(
                field, if (enteredNumber(typed)?.text == value?.text) typed else value?.entry.orEmpty(), error, isEnabled,
                KeyboardOptions(keyboardType = if (kind.isWhole) KeyboardType.Number else KeyboardType.Decimal, imeAction = ImeAction.Next),
            ) {
                typed = it
                onChange(enteredNumber(it))
            }
        }
        // These are rows of their own.
        SchemaForm.Kind.Toggle, is SchemaForm.Kind.List -> {}
    }
}

/** The items of one list while the form is open. An item has nothing of its own to know it by as it moves, so each gets a number. */
private class Held {
    var items = emptyList<JsonElement>()
    val ids = mutableListOf<Int>()
    private var next = 0

    fun id() = next++

    /** Another list than the one the numbers were for, such as one that was saved elsewhere. */
    fun fit(now: List<JsonElement>) {
        items = now
        if (ids.size != now.size) ids.clear().also { repeat(now.size) { ids += id() } }
    }
}

/**
 * A list, under its own heading: its items, each with what removes and moves it, and the row that adds one. An item
 * that is one setting is changed where it is, and one that is a group of settings opens.
 *
 * @param onChange is handed the list, and for each place where its item was, or nothing for a new one.
 */
@Composable
private fun Items(
    form: SchemaForm, list: SchemaForm.Field, items: JsonArray, errors: Map<String, String>, isEnabled: Boolean, isPlugin: Boolean, onOpen: (Int) -> Unit,
    onChange: (JsonArray, from: List<Int?>) -> Unit,
) {
    val isGroup = (list.kind as SchemaForm.Kind.List).isGroup
    val held = remember { Held() }.apply { fit(items) }
    val change by rememberUpdatedState(onChange)
    fun put(now: List<JsonElement>, from: List<Int?>) {
        held.items = now
        change(JsonArray(now), from)
    }
    val order = rememberRowOrder({ held.ids.toList() }) { id, by ->
        val at = held.ids.indexOf(id)
        val to = at + by
        if (at >= 0 && to in held.items.indices) {
            val places = held.items.indices.toMutableList<Int?>().apply { add(to, removeAt(at)) }
            held.ids.add(to, held.ids.removeAt(at))
            put(places.map { held.items[it!!] }, places)
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap)) {
        Heading(list.title)
        errors[list.id]?.let { Text(it, Modifier.padding(horizontal = 16.dp).semantics { liveRegion = LiveRegionMode.Polite }, color = MaterialTheme.colorScheme.error) }
        val count = items.size + 1
        items.forEachIndexed { index, item ->
            val id = held.ids[index]
            key(id) {
                val name = form.itemName(list, item, index)
                val at = "${list.id}.$index"
                val shapes = ListItemDefaults.segmentedShapes(index, count)
                val colors = ListItemDefaults.segmentedColors(containerColor = MaterialTheme.colorScheme.run { if (order.dragged == id) surfaceContainerHighest else surfaceContainer })
                // A row that is one thing to a screen reader has the moves as its own actions.
                val handle: @Composable () -> Unit = { if (items.size > 1) MoveHandle(order, id, "Move $name".takeUnless { isGroup }, isEnabled) }
                if (isGroup) {
                    val error = errors[at] ?: errors.entries.firstOrNull { it.key.startsWith("$at.") }?.value
                    SegmentedListItem(
                        { onOpen(index) }, shapes,
                        // Everything a drag does is an action of the row too, for a screen reader.
                        with(order) { Modifier.movedAs(id) }.semantics { if (isEnabled) customActions = order.moves(id).map { (words, move) -> CustomAccessibilityAction(words) { move(); true } } },
                        enabled = isEnabled, colors = colors, trailingContent = handle,
                        supportingContent = error?.let { { Text(it, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = MaterialTheme.colorScheme.error) } },
                    ) { Text(name) }
                } else SegmentedListItem(shapes, with(order) { Modifier.movedAs(id) }, colors = colors) {
                    // The buttons stay beside the field, which is taller than a row's end.
                    Line(verticalAlignment = Alignment.CenterVertically) {
                        Box(Modifier.weight(1f)) {
                            // An item that is emptied stays in its place, as nothing.
                            Editor(form.itemField(list, item, index), item.takeUnless { it is JsonNull }, errors[at], isEnabled) { entered ->
                                put(held.items.mapIndexed { place, it -> if (place == index) entered ?: JsonNull else it }, held.items.indices.toList())
                            }
                        }
                        IconButton({ held.ids.removeAt(index); put(held.items.filterIndexed { place, _ -> place != index }, held.items.indices.filter { it != index }) }, enabled = isEnabled) {
                            RowIcon(R.drawable.ic_delete, "Remove $name")
                        }
                        handle()
                    }
                }
            }
        }
        val add = {
            held.ids += held.id()
            put(held.items + form.newItem(list, isPlugin), held.items.indices + null)
            if (isGroup) onOpen(held.items.lastIndex)
        }
        SegmentedListItem(
            add, ListItemDefaults.segmentedShapes(count - 1, count),
            // The row is read away from the heading above it, so it says which list it adds to.
            Modifier.clearAndSetSemantics {
                contentDescription = "Add to ${list.title}"
                role = Role.Button
                if (isEnabled) onClick { add(); true } else disabled()
            },
            enabled = isEnabled, colors = ListItemDefaults.segmentedColors(containerColor = MaterialTheme.colorScheme.surfaceContainer),
            leadingContent = { Icon(painterResource(R.drawable.ic_add), contentDescription = null, tint = MaterialTheme.colorScheme.primary) },
        ) { Text("Add", color = MaterialTheme.colorScheme.primary) }
        list.help?.let { Footer(it) }
    }
}

/** What is wrong takes the place of the help, so the row keeps its height. */
private fun under(field: SchemaForm.Field, error: String?): (@Composable () -> Unit)? = when {
    error != null -> ({ Text(error, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = MaterialTheme.colorScheme.error) })
    field.help != null -> ({ Text(field.help.orEmpty()) })
    else -> null
}

/** A row in a group that is a field. */
@Composable
private fun FieldRow(index: Int, count: Int, content: @Composable () -> Unit) = SegmentedListItem(
    ListItemDefaults.segmentedShapes(index, count),
    colors = ListItemDefaults.segmentedColors(containerColor = MaterialTheme.colorScheme.surfaceContainer), content = content,
)

private val fieldSize = Modifier.widthIn(max = FORM_WIDTH).fillMaxWidth().padding(vertical = 4.dp)

private fun Modifier.wrong(error: String?) = if (error == null) this else semantics { error(error) }

@Composable
private fun Entry(
    field: SchemaForm.Field, text: String, error: String?, isEnabled: Boolean, keyboard: KeyboardOptions,
    onChange: (String) -> Unit,
) = OutlinedTextField(
    text, onChange, fieldSize.wrong(error), enabled = isEnabled, label = { Text(field.title) }, supportingText = under(field, error),
    isError = error != null, singleLine = true, keyboardOptions = keyboard,
)

/** Any text, with some to choose from. They open when the field is touched, and typing puts them away. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Suggesting(field: SchemaForm.Field, text: String, suggestions: List<String>, error: String?, isEnabled: Boolean, onChange: (String) -> Unit) {
    var isOpen by remember { mutableStateOf(false) }
    // The field stays the same one when they come late, or it would lose the keyboard while someone types.
    val hasAny = suggestions.isNotEmpty()
    ExposedDropdownMenuBox(isOpen, { isOpen = it && isEnabled && hasAny }) {
        OutlinedTextField(
            text, { isOpen = false; onChange(it) }, fieldSize.menuAnchor(ExposedDropdownMenuAnchorType.PrimaryEditable, isEnabled).wrong(error), enabled = isEnabled,
            label = { Text(field.title) }, supportingText = under(field, error), isError = error != null, singleLine = true,
            keyboardOptions = KeyboardOptions(KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Next),
            // It opens them without the keyboard.
            trailingIcon = if (!hasAny) null else ({
                ExposedDropdownMenuDefaults.TrailingIcon(isOpen, Modifier.menuAnchor(ExposedDropdownMenuAnchorType.SecondaryEditable, isEnabled))
            }),
        )
        ExposedDropdownMenu(isOpen, { isOpen = false }) {
            for (suggestion in suggestions) DropdownMenuItem({ Text(suggestion) }, { onChange(suggestion); isOpen = false })
        }
    }
}

@Composable
private fun Secret(field: SchemaForm.Field, text: String, error: String?, isEnabled: Boolean, onChange: (String) -> Unit) {
    // Android writes what rememberTextFieldState keeps to its storage.
    val typed = remember { TextFieldState(text) }
    LaunchedEffect(text) { if (typed.text.toString() != text) typed.setTextAndPlaceCursorAtEnd(text) }
    OutlinedSecureTextField(
        // Compose foundation 1.13.1 hands the text itself to accessibility services, where Android's own fields hand dots.
        // This can go once Compose's secure field hands dots itself.
        typed, fieldSize.wrong(error).semantics { editableText = AnnotatedString("•".repeat(typed.text.length)) }, enabled = isEnabled, label = { Text(field.title) }, supportingText = under(field, error), isError = error != null,
        inputTransformation = { onChange(asCharSequence().toString()) },
        keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, keyboardType = KeyboardType.Password, imeAction = ImeAction.Next),
    )
}

/** Nothing is chosen until someone chooses, and a saved value that isn't listed stays as it is. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Choice(field: SchemaForm.Field, listed: List<SchemaForm.Option>, value: JsonElement?, error: String?, isEnabled: Boolean, onChange: (JsonElement?) -> Unit) {
    var isOpen by remember { mutableStateOf(false) }
    val chosen = listed.find { it.value.text == value?.text } ?: value?.let { SchemaForm.Option(it, it.entry) }
    val options = if (chosen == null || chosen in listed) listed else listOf(chosen) + listed
    ExposedDropdownMenuBox(isOpen, { isOpen = it && isEnabled && options.isNotEmpty() }) {
        OutlinedTextField(
            chosen?.title.orEmpty(), {}, fieldSize.menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable, isEnabled).wrong(error), enabled = isEnabled,
            readOnly = true, label = { Text(field.title) }, supportingText = under(field, error), isError = error != null,
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(isOpen) },
        )
        DropdownMenu(isOpen, { isOpen = false }, Modifier.exposedDropdownSize()) {
            if (field.canBeEmpty && chosen != null) DropdownMenuItem({ Text("Not set") }, { onChange(null); isOpen = false })
            for (option in options) DropdownMenuItem({ Text(option.title) }, { onChange(option.value); isOpen = false })
        }
    }
}
