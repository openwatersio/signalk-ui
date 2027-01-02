package io.openwaters.signalk.pages

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.ImageLoader
import coil3.compose.AsyncImage
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.Plugin
import io.openwaters.signalk.core.PluginAbout
import io.openwaters.signalk.core.pluginPage
import io.openwaters.signalk.group
import io.openwaters.signalk.pictureFilter
import io.openwaters.signalk.server.CATALOG_AGE_MS
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.loadCatalog
import io.openwaters.signalk.server.pluginDetail
import io.openwaters.signalk.single
import java.io.IOException

/** Draws a picture from an address, and says when it can't be had. */
internal typealias Picture = @Composable (address: String, description: String, modifier: Modifier, scale: ContentScale, onBroken: () -> Unit) -> Unit

/**
 * What a plugin is: its pictures, its author's line about it, the facts, and the plugins it names. The web's is
 * src/plugins/About.tsx. What its author wrote at length is a web page, and opens as one.
 */
@Composable
fun PluginAboutPage(session: Session, id: String, pictures: ImageLoader, onBack: () -> Unit, onOpen: (Screen) -> Unit) {
    AdminsOnly(session, onBack)
    val state by session.plugins.collectAsStateWithLifecycle()
    val store by session.catalog.collectAsStateWithLifecycle()
    val access by session.state.collectAsStateWithLifecycle()
    val saved by session.saved.collectAsStateWithLifecycle()
    val here = state.plugins.all.find { it.id == id }
    val known = remember(store.catalog, state.plugins) { store.catalog?.following(state.plugins)?.all ?: state.plugins.all }
    // One that isn't installed is only known from the store's offer, and so are the plugins one names that the boat doesn't have.
    val plugin = if (here?.installed != null) here else known.find { it.id == id } ?: here
    var tries by remember { mutableIntStateOf(0) }
    var detail by remember { mutableStateOf<Result<PluginAbout>?>(null) }
    // Whether the store lists it isn't known until the store has answered, and until then nothing is asked about it by name.
    val isListed = when {
        plugin == null -> null
        plugin.isListed -> true
        state.plugins.isStorePending -> null
        else -> false
    }
    // The store answers for a package by its name, which for one it doesn't list may be someone else's. A boat that was away is asked again.
    LaunchedEffect(id, isListed, access.url != null, tries) {
        detail = null
        if (isListed == null) return@LaunchedEffect
        detail = if (!isListed) Result.success(PluginAbout(null)) else try {
            Result.success(PluginAbout(session.pluginDetail(id)))
        } catch (error: IOException) {
            Result.failure(error)
        }
    }
    val named = PluginAbout.others(plugin?.requires.orEmpty() + plugin?.recommends.orEmpty(), detail?.getOrNull()?.let { it.requires + it.recommends })
    val needsStore = !state.plugins.isPending && (here == null || named.any { other -> state.plugins.all.none { it.id == other } })
    LaunchedEffect(needsStore) { if (needsStore) session.loadCatalog(CATALOG_AGE_MS) }
    val filter = MaterialTheme.pictureFilter?.let(ColorFilter::colorMatrix)
    PluginAboutList(
        plugin, isPending = state.plugins.isPending || plugin == null && store.isPending, error = state.error.takeIf { state.plugins.isPending }, detail, known,
        { PluginIcon(it, session, pictures) },
        picture = { address, description, modifier, scale, onBroken ->
            // One on the boat is asked for at the address in use.
            val full = if (address.startsWith("/")) (access.url ?: saved.addresses.first()) + address else address
            AsyncImage(full, description, pictures, modifier, contentScale = scale, onError = { onBroken() }, colorFilter = filter)
        },
        onBack,
        onRetry = {
            tries++
            // What couldn't be read of the boat or its store is asked again too, and says so again when it still can't.
            if (state.plugins.isPending || state.plugins.isStorePending) try { session.reloadHousekeeping() } catch (_: IOException) {}
            // So is the store's offer, which is all there is to know of a plugin the boat doesn't have.
            if (needsStore) session.loadCatalog()
        },
        onOpen,
    )
}

/**
 * @param detail what the store says of the plugin beyond the list, once it has answered. The page has the list's facts without it.
 * @param error why the boat's plugins couldn't be read, while they are still waited for.
 * @param known every plugin the boat has or the store offers, for the ones this one names.
 * @param onRetry asks again for what the page shows, which pulling it down does.
 */
@Composable
internal fun PluginAboutList(
    plugin: Plugin?, isPending: Boolean, error: String?, detail: Result<PluginAbout>?, known: List<Plugin>, icon: @Composable (Plugin) -> Unit, picture: Picture,
    onBack: () -> Unit, onRetry: suspend () -> Unit, onOpen: (Screen) -> Unit,
) {
    val browser = LocalUriHandler.current
    // A device without a browser has nowhere to open it.
    val open = { url: String -> try { browser.openUri(url) } catch (_: IllegalArgumentException) {} }
    ListPage(plugin?.name.orEmpty(), onBack, onRefresh = onRetry) {
        when {
            plugin == null && isPending && error != null -> item { Message("Couldn’t load your plugins", error, Modifier.fillParentMaxHeight(0.7f)) }
            plugin == null && isPending -> item { Loading() }
            plugin == null -> item { Message("Not found", null, Modifier.fillParentMaxHeight(0.7f)) }
            else -> {
                val about = detail?.getOrNull()
                val shots = PluginAbout.onBoat(about?.screenshots ?: plugin.screenshots)
                if (shots.isNotEmpty()) item(key = "screenshots") { Screenshots(plugin.name, shots, picture) }
                about?.checks?.let(::savedNotice)?.let { notice ->
                    item(key = "saved") { Text(notice, Modifier.padding(horizontal = 16.dp, vertical = 8.dp), color = MaterialTheme.colorScheme.onSurfaceVariant) }
                }
                // What the author wrote at length is the web's page.
                single("About") {
                    Row(plugin.about.ifEmpty { "No description" }, onClick = if (about?.hasReadme == true) ({ onOpen(Screen.Web(pluginPage(plugin.id, "about"))) }) else null)
                }
                val facts = PluginAbout.facts(plugin, about, isPending = detail == null, date = ::longDate)
                group(facts, "Details", key = { it.label }) { fact, index ->
                    Row(
                        fact.label, index, facts.size, fact.url?.let { { open(it) } },
                        value = { Text(fact.value, color = if (fact.isProblem) MaterialTheme.colorScheme.error else if (fact.url != null) MaterialTheme.colorScheme.primary else Color.Unspecified) },
                        stacks = fact.value.length > 24,
                    )
                }
                val tests = PluginAbout.tests(plugin)?.takeIf { about?.checks?.isTested == true || about?.checks?.run != null }
                val more = listOfNotNull("Checks".takeIf { about?.checks?.hasAny == true }, "What’s new".takeIf { about?.hasChanges == true })
                group(more, key = { it }) { title, index ->
                    if (title == "Checks") Row(
                        title, index, more.size, { onOpen(Screen.PluginChecks(plugin.id)) },
                        value = tests?.let { { Text(it, color = if (plugin.starts == false) MaterialTheme.colorScheme.error else Color.Unspecified) } },
                    )
                    // Release notes are the author's own page of text, which the web draws.
                    else Row(title, index, more.size, { onOpen(Screen.Web(pluginPage(plugin.id, "changes"))) })
                }
                others("Required plugins", "Installed along with it.", PluginAbout.others(plugin.requires, about?.requires), known, icon, onOpen)
                others("Recommended plugins", null, PluginAbout.others(plugin.recommends, about?.recommends), known, icon, onOpen)
            }
        }
    }
}

/** Other plugins this one names. One that neither the boat nor the store knows is only a name. */
private fun androidx.compose.foundation.lazy.LazyListScope.others(
    title: String, footer: String?, ids: List<String>, known: List<Plugin>, icon: @Composable (Plugin) -> Unit, onOpen: (Screen) -> Unit,
) = group(ids, title, footer, key = { "$title $it" }) { id, index ->
    val other = known.find { it.id == id }
    if (other == null) Row(id, index, ids.size)
    else Row(
        other.name, index, ids.size, { onOpen(screenOf(other)) }, leading = { icon(other) },
        line = other.line.takeIf { it.isNotEmpty() }?.let { { Text(it) } },
        // Anything wrong with it is marked wherever it is listed.
        value = if (other.installed != null || other.hasProblem) ({ RowEnd(other, Plugin.Words("Installed").takeIf { other.installed != null }) }) else null,
    )
}

/** A strip of pictures. Pressing one fills the screen with it, and the rest are a swipe away. */
@Composable
private fun Screenshots(name: String, addresses: List<String>, picture: Picture) {
    var broken by remember { mutableStateOf(emptySet<String>()) }
    var opened by remember { mutableStateOf<String?>(null) }
    val working = addresses.filter { it !in broken }
    LazyRow(contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        itemsIndexed(working, key = { _, address -> address }) { index, address ->
            picture(
                address, "Screenshot ${index + 1} of $name", Modifier.height(224.dp).clip(RoundedCornerShape(12.dp)).clickable { opened = address },
                ContentScale.FillHeight,
            ) { broken = broken + address }
        }
    }
    val start = working.indexOf(opened)
    if (start >= 0) Dialog({ opened = null }, DialogProperties(usePlatformDefaultWidth = false)) {
        Box(Modifier.fillMaxSize().background(Color.Black)) {
            val pages = rememberPagerState(start) { working.size }
            HorizontalPager(pages, Modifier.fillMaxSize()) { page ->
                picture(working[page], "Screenshot ${page + 1} of $name", Modifier.fillMaxSize(), ContentScale.Fit) { broken = broken + working[page] }
            }
            IconButton({ opened = null }, Modifier.align(Alignment.TopEnd).padding(8.dp)) { Icon(painterResource(R.drawable.ic_close), "Close", tint = Color.White) }
        }
    }
}
