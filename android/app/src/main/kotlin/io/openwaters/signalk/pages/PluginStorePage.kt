package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.SearchBar
import androidx.compose.material3.SearchBarDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.rememberSearchBarState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.ImageLoader
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.Catalog
import io.openwaters.signalk.core.Plugin
import io.openwaters.signalk.core.StarterSet
import io.openwaters.signalk.group
import io.openwaters.signalk.server.CATALOG_AGE_MS
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.loadCatalog
import io.openwaters.signalk.single
import kotlinx.coroutines.launch

/**
 * Where a plugin is found to install: the store's first page, one of its categories, or all of it. The web's are in
 * src/pages/AddPage.tsx.
 */
@Composable
fun PluginStorePage(session: Session, screen: Screen, pictures: ImageLoader, onBack: () -> Unit, onOpen: (Screen) -> Unit) {
    AdminsOnly(session, onBack)
    val plugins by session.plugins.collectAsStateWithLifecycle()
    val store by session.catalog.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    LaunchedEffect(session) { session.loadCatalog(CATALOG_AGE_MS) }
    // Made again when a package changes, and not each time a plugin says how it is doing.
    val catalog = remember(store.catalog, plugins.plugins.isPending, plugins.plugins.packaged) { store.catalog?.following(plugins.plugins) }
    PluginStore(screen, catalog, store.isOffline, { PluginIcon(it, session, pictures) }, { scope.launch { session.loadCatalog() } }, onBack, onOpen)
}

/** @param catalog nothing until the store has answered. */
@Composable
internal fun PluginStore(
    screen: Screen, catalog: Catalog?, isOffline: Boolean, icon: @Composable (Plugin) -> Unit, onRetry: () -> Unit, onBack: () -> Unit, onOpen: (Screen) -> Unit,
) {
    val category = (screen as? Screen.PluginCategory)?.index
    val name = category?.let { StarterSet.categories.getOrNull(it) ?: "Category" }
    // Kept, so that Back from a plugin returns to the same results.
    val search = rememberTextFieldState((screen as? Screen.AddPlugin)?.query.orEmpty())
    val query = search.text.toString().trim()
    val finder = remember(catalog, category) { catalog?.search(category) }
    val found = remember(finder, query) { finder?.find(query).orEmpty() }
    val rows: @Composable (Plugin, Int, Int) -> Unit = { plugin, index, count ->
        Row(
            plugin.name, index, count, { onOpen(screenOf(plugin)) }, leading = { icon(plugin) },
            line = if (plugin.line.isEmpty()) null else ({ Words(Plugin.Words(plugin.line)) }),
            value = if (plugin.hasProblem || plugin.storeMark != null) ({ RowEnd(plugin, plugin.storeMark) }) else null,
        )
    }
    ListPage(
        when (screen) {
            is Screen.AddPlugin -> "Install a plugin"
            is Screen.PluginCategory -> name!!
            else -> "All plugins"
        },
        onBack,
    ) {
        item(key = "search") { SearchField(search, if (name == null) "Search all plugins" else "Search $name") }
        when {
            isOffline -> item {
                Message("Couldn’t load the plugin store", "Signal K needs the internet to find new plugins. The ones you have still work.", Modifier.fillParentMaxHeight(0.7f)) {
                    Button(onRetry) { Text("Try again") }
                }
            }
            catalog == null -> item { Loading() }
            screen is Screen.AddPlugin && query.isEmpty() -> {
                group(catalog.popular, "Popular", key = { "popular ${it.id}" }) { plugin, index -> rows(plugin, index, catalog.popular.size) }
                group(StarterSet.categories.indices.toList(), "Categories") { index, _ ->
                    Row(StarterSet.categories[index], index, StarterSet.categories.size, { onOpen(Screen.PluginCategory(index)) }, icon = CATEGORY_ICONS.getOrNull(index))
                }
                group(catalog.recent, "Recently updated", key = { "recent ${it.id}" }) { plugin, index -> rows(plugin, index, catalog.recent.size) }
                single { Row("All plugins", onClick = { onOpen(Screen.AllPlugins) }) }
            }
            found.isNotEmpty() -> group(found, key = { it.id }) { plugin, index -> rows(plugin, index, found.size) }
            query.isEmpty() -> Unit
            screen is Screen.AddPlugin -> item {
                Message("Nothing found for “$query”", "Try fewer words, or look through the categories.", Modifier.fillParentMaxHeight(0.7f)) {
                    FilledTonalButton({ search.clearText() }) { Text("Show categories") }
                }
            }
            name != null -> item {
                Message("Nothing in $name matches “$query”", null, Modifier.fillParentMaxHeight(0.7f)) { Button({ onOpen(Screen.AddPlugin(query)) }) { Text("Search all plugins") } }
            }
            else -> item { Message("Nothing found for “$query”", "Try fewer words.", Modifier.fillParentMaxHeight(0.7f)) }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SearchField(search: TextFieldState, label: String) {
    val keyboard = LocalSoftwareKeyboardController.current
    val bar = rememberSearchBarState()
    SearchBar(
        bar, modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
        inputField = {
            SearchBarDefaults.InputField(
                search, bar, onSearch = { keyboard?.hide() },
                placeholder = { Text(label) },
                leadingIcon = { Icon(painterResource(R.drawable.ic_search), contentDescription = null) },
                trailingIcon = if (search.text.isEmpty()) null else {
                    { IconButton({ search.clearText() }) { Icon(painterResource(R.drawable.ic_close), "Clear") } }
                },
            )
        },
    )
}
