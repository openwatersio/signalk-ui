package io.openwaters.signalk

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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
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
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * The rows of a form made from a schema, for a list. It draws what the form has for the values, and says what someone
 * enters. Loading, saving and leaving belong to the page around it.
 *
 * @param errors what is wrong, by the setting's `id`.
 * @param suggestions what to offer under a text field that takes any text, by the setting's `id`. One whose list is empty can get some later.
 * @param onChange is handed where the setting's value is in the form, and the value, or nothing once it is empty.
 */
fun LazyListScope.schemaFormRows(
    form: SchemaForm, values: JsonObject, errors: Map<String, String>, isEnabled: Boolean = true, fixed: Set<String> = emptySet(),
    suggestions: Map<String, List<String>> = emptyMap(), onChange: (path: List<String>, value: JsonElement?) -> Unit,
) {
    for (group in form.groups(values)) group(group.fields, group.title, key = { it.id }) { field, index ->
        Setting(field, values.read(field.path), errors[field.id], index, group.fields.size, isEnabled && field.id !in fixed, suggestions[field.id]) { onChange(field.path, it) }
    }
}

/** Where a setting is among the rows, to scroll to it. Each group's heading, or the space above it, is one too. */
fun SchemaForm.rowOf(id: String, values: JsonObject): Int? {
    val rows = groups(values).flatMap { group -> listOf(null) + group.fields.map { it.id } }
    return rows.indexOf(id).takeIf { it >= 0 }
}

@Composable
private fun Setting(
    field: SchemaForm.Field, value: JsonElement?, error: String?, index: Int, count: Int, isEnabled: Boolean, suggestions: List<String>?,
    onChange: (JsonElement?) -> Unit,
) {
    when (val kind = field.kind) {
        SchemaForm.Kind.Toggle -> {
            val isOn = value.bool == true
            Row(
                field.title, index, count, onClick = { if (isEnabled) onChange(JsonPrimitive(!isOn)) }, line = under(field, error),
                end = { Switch(isOn, onCheckedChange = null, enabled = isEnabled) }, isOn = isOn,
            )
        }
        is SchemaForm.Kind.Choice -> FieldRow(index, count) { Choice(field, kind.options, value, error, isEnabled, onChange) }
        is SchemaForm.Kind.Text -> FieldRow(index, count) {
            val enter = { text: String -> onChange(if (text.isEmpty()) null else JsonPrimitive(text)) }
            if (kind.isSecret) Secret(field, value.string.orEmpty(), error, isEnabled, enter)
            else if (suggestions != null) Suggesting(field, value.string.orEmpty(), suggestions, error, isEnabled, enter)
            else Entry(field, value.string.orEmpty(), error, isEnabled, KeyboardOptions(KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Next), enter)
        }
        is SchemaForm.Kind.Number -> FieldRow(index, count) {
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
        typed, fieldSize.wrong(error), enabled = isEnabled, label = { Text(field.title) }, supportingText = under(field, error), isError = error != null,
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
    ExposedDropdownMenuBox(isOpen, { isOpen = it && isEnabled }) {
        OutlinedTextField(
            chosen?.title.orEmpty(), {}, fieldSize.menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable, isEnabled).wrong(error), enabled = isEnabled,
            readOnly = true, label = { Text(field.title) }, supportingText = under(field, error), isError = error != null,
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(isOpen) },
        )
        DropdownMenu(isOpen, { isOpen = false }, Modifier.exposedDropdownSize()) {
            if (!field.isRequired && chosen != null) DropdownMenuItem({ Text("Not set") }, { onChange(null); isOpen = false })
            for (option in options) DropdownMenuItem({ Text(option.title) }, { onChange(option.value); isOpen = false })
        }
    }
}
