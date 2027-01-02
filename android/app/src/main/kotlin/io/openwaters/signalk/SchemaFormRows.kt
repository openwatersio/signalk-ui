package io.openwaters.signalk

import androidx.compose.foundation.layout.Row as Beside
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.heading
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
import io.openwaters.signalk.core.lastingPlace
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
 * @param removed the items that are gone from lists, as [lastingPlace] has them, so that what a row remembers stays with its item.
 * @param onAdd is handed the list that gets another item.
 * @param onRemove is handed where the item to remove is in the form.
 * @param onChange is handed where the setting's value is in the form, and the value, or nothing once it is empty.
 */
fun LazyListScope.schemaFormRows(
    form: SchemaForm, values: JsonObject, errors: Map<String, String>, isEnabled: Boolean = true, fixed: Set<String> = emptySet(),
    removed: Set<List<String>> = emptySet(),
    onAdd: (list: List<String>) -> Unit = {}, onRemove: (item: List<String>) -> Unit = {}, onChange: (path: List<String>, value: JsonElement?) -> Unit,
) {
    for (group in form.groups(values)) {
        val setting = @Composable { field: SchemaForm.Field, index: Int ->
            Setting(field, values.read(field.path), errors[field.id], index, group.fields.size, isEnabled && field.id !in fixed) { onChange(field.path, it) }
        }
        when (group.part) {
            SchemaForm.Part.SETTINGS -> group(group.fields, group.title, key = { it.id }, row = setting)
            SchemaForm.Part.ITEM -> {
                item { ItemHeading(group.title.orEmpty(), isEnabled) { onRemove(group.path) } }
                val place = lastingPlace(group.path, removed)
                items(group.fields.size, { (place + group.fields[it].path.last()).joinToString("") { step -> ".$step" } }) { setting(group.fields[it], it) }
            }
            SchemaForm.Part.ADD -> single { Row("Add to ${group.title}", onClick = { if (isEnabled) onAdd(group.path) }, icon = R.drawable.ic_add) }
        }
    }
}

@Composable
private fun ItemHeading(title: String, isEnabled: Boolean, onRemove: () -> Unit) = Beside(Modifier.padding(start = 16.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
    Text(title, Modifier.weight(1f).semantics { heading() }, style = MaterialTheme.typography.titleMedium)
    IconButton(onRemove, enabled = isEnabled) { Icon(painterResource(R.drawable.ic_delete), contentDescription = "Remove $title") }
}

/** Where a setting is among the rows, to scroll to it. Each group's heading, or the space above it, is one too. */
fun SchemaForm.rowOf(id: String, values: JsonObject): Int? {
    val rows = groups(values).flatMap { group -> listOf(null) + group.fields.map { it.id } + listOfNotNull("add".takeIf { group.part == SchemaForm.Part.ADD }) }
    return rows.indexOf(id).takeIf { it >= 0 }
}

/** Where the heading of a list's last item is among the rows. */
fun SchemaForm.rowOfLast(list: List<String>, values: JsonObject): Int? {
    val last = groups(values).lastOrNull { it.part == SchemaForm.Part.ITEM && it.path.dropLast(1) == list } ?: return null
    return last.fields.firstOrNull()?.let { rowOf(it.id, values) }?.minus(1)
}

@Composable
private fun Setting(field: SchemaForm.Field, value: JsonElement?, error: String?, index: Int, count: Int, isEnabled: Boolean, onChange: (JsonElement?) -> Unit) {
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
