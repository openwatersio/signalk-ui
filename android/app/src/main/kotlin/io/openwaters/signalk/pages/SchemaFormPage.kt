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
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.openwaters.signalk.BackButton
import io.openwaters.signalk.R
import io.openwaters.signalk.core.SchemaForm
import io.openwaters.signalk.core.read
import io.openwaters.signalk.core.string
import io.openwaters.signalk.core.withItemsMoved
import io.openwaters.signalk.core.writing
import io.openwaters.signalk.covered
import io.openwaters.signalk.rowOf
import io.openwaters.signalk.schemaFormRows
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/** What someone has entered in a form so far, with what is wrong in it, by the setting's `id`. */
internal class FormEntry(values: JsonObject) {
    var values by mutableStateOf(values)
    var errors by mutableStateOf(emptyMap<String, String>())

    /** The item of a list that is open, which is a group of settings with a page of its own: its list and its place there. */
    var opened by mutableStateOf<Pair<SchemaForm.Field, Int>?>(null)

    /** The open item, unless the list has gone or lost it, as it can with what someone else saved. */
    fun item(form: SchemaForm): OpenItem? = opened?.let { (list, index) ->
        val isShown = form.groups(values).any { group -> group.fields.any { it.id == list.id } }
        (values.read(list.path) as? JsonArray)?.getOrNull(index)?.takeIf { isShown }?.let { OpenItem(list, index, it as? JsonObject ?: JsonObject(emptyMap())) }
    }

    /** Puts a list as someone left it, with what was wrong in its items where they are now. */
    fun put(list: SchemaForm.Field, items: List<JsonElement>, from: List<Int?>) {
        values = values.writing(JsonArray(items), list.path)
        // It is a list now, whatever was there.
        errors = (errors - list.id).withItemsMoved(list.id, from)
    }
}

internal class OpenItem(val list: SchemaForm.Field, val index: Int, val value: JsonObject)

/** Where a setting is among the rows of a form's page, which can start with what the form is for. */
internal fun SchemaForm.rowOnPage(id: String, values: JsonObject): Int? = rowOf(id, values)?.let { it + if (schema["description"].string != null) 1 else 0 }

/**
 * A form with the whole screen, or the item of one of its lists that is open. What changes in an item is part of the
 * form, which saves it, so an item's page has only what takes it away.
 *
 * @param form nothing until there is one to show.
 * @param bar the form's own bar, with what closes and saves it.
 * @param under what the page has under the form, and an item's page doesn't.
 * @param instead what shows without a form.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun SchemaFormPage(
    form: SchemaForm?, entry: FormEntry, rows: LazyListState, isEnabled: Boolean, bar: @Composable () -> Unit,
    fixed: Set<String> = emptySet(), isPlugin: Boolean = false, under: LazyListScope.() -> Unit = {}, instead: @Composable (PaddingValues) -> Unit = {},
) {
    val scope = rememberCoroutineScope()
    val itemRows = rememberLazyListState()
    val item = form?.let(entry::item)
    BackHandler(item != null) { entry.opened = null }
    Scaffold(
        topBar = {
            if (form == null || item == null) bar() else {
                val name = form.itemName(item.list, item.value, item.index)
                TopAppBar(
                    { Text(name, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    navigationIcon = { BackButton { entry.opened = null } },
                    actions = {
                        IconButton(
                            {
                                val items = entry.values.read(item.list.path) as? JsonArray ?: return@IconButton
                                entry.opened = null
                                entry.put(item.list, items.filterIndexed { place, _ -> place != item.index }, items.indices.filter { it != item.index })
                            },
                            enabled = isEnabled,
                        ) { Icon(painterResource(R.drawable.ic_delete), contentDescription = "Remove $name") }
                    },
                )
            }
        },
        contentWindowInsets = covered,
    ) { inside ->
        if (form == null) instead(inside)
        else if (item == null) Rows(form, rows, inside) {
            schemaFormRows(
                form, entry.values, entry.errors, isEnabled, fixed, isPlugin,
                onOpen = { list, index ->
                    entry.opened = list to index
                    scope.launch { itemRows.scrollToItem(0) }
                },
                onItems = entry::put,
            ) { path, value -> entry.values = entry.values.writing(value, path) }
            under()
        } else {
            val (list, index) = item.list to item.index
            val at = "${list.id}.$index"
            val inItem = form.itemForm(list) ?: return@Scaffold
            val errors = entry.errors.filterKeys { it.startsWith("$at.") }.mapKeys { it.key.removePrefix(at) }
            Rows(inItem, itemRows, inside) {
                schemaFormRows(inItem, item.value, errors, isEnabled, isPlugin = isPlugin) { path, value ->
                    val items = entry.values.read(list.path) as? JsonArray ?: return@schemaFormRows
                    // An item stays in its list with nothing in it.
                    entry.values = entry.values.writing(JsonArray(items.mapIndexed { place, it -> if (place == index) item.value.writing(value, path) else it }), list.path)
                }
            }
        }
    }
}

@Composable
private fun Rows(form: SchemaForm, rows: LazyListState, inside: PaddingValues, content: LazyListScope.() -> Unit) {
    val direction = LocalLayoutDirection.current
    LazyColumn(
        Modifier.fillMaxSize().imePadding(), rows,
        contentPadding = PaddingValues(
            start = inside.calculateStartPadding(direction) + 16.dp, end = inside.calculateEndPadding(direction) + 16.dp,
            top = inside.calculateTopPadding(), bottom = inside.calculateBottomPadding() + 24.dp,
        ),
        verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
    ) {
        // A plugin often says here what its settings are for, or where to get a key.
        form.schema["description"].string?.let { words -> item(key = "about") { About(words) } }
        content()
    }
}

/** What the settings of a form, or the items of a list, are for. */
@Composable
private fun About(words: String) = Text(words, Modifier.padding(horizontal = 16.dp, vertical = 8.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
