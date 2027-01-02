package io.openwaters.signalk.pages

import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SearchBarState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberSearchBarState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.ImageLoader
import coil3.compose.AsyncImage
import coil3.network.okhttp.OkHttpNetworkFetcherFactory
import coil3.svg.SvgDecoder
import io.openwaters.signalk.DashboardTools
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Backdrop
import io.openwaters.signalk.CREDIT
import io.openwaters.signalk.LocalEditor
import io.openwaters.signalk.LocalPhoneFrame
import io.openwaters.signalk.LocalPhoto
import io.openwaters.signalk.MenuPlace
import io.openwaters.signalk.Message
import io.openwaters.signalk.Naming
import io.openwaters.signalk.OnPhoto
import io.openwaters.signalk.OverPhoto
import io.openwaters.signalk.Page
import io.openwaters.signalk.PhotoCredit
import io.openwaters.signalk.R
import io.openwaters.signalk.core.BoatApp
import io.openwaters.signalk.core.Dashboard
import io.openwaters.signalk.core.DashboardGrid
import io.openwaters.signalk.core.Home
import io.openwaters.signalk.core.draw
import io.openwaters.signalk.onPhoto
import io.openwaters.signalk.pictureFilter
import io.openwaters.signalk.server.DataState
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.Session
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonPrimitive

/**
 * One of the dashboards someone arranged for the boat, its numbers among its web apps. The first is headed by the boat's
 * name, and every other one by its own. On a phone every one is headed by the boat's name.
 *
 * @param dashboard which one, by its id, or none for the first.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomePage(
    servers: Servers, session: Session, dashboard: String?, pictures: ImageLoader, onServer: (Session) -> Unit, onServers: () -> Unit,
    onValue: (String) -> Unit, onApp: (BoatApp) -> Unit,
) {
    val home by session.home.collectAsStateWithLifecycle()
    val doing by session.doing.collectAsStateWithLifecycle()
    val editor = LocalEditor.current
    val now = if (editor == null) home.home else editor.shown(home.home)
    // The boat sends all its data only while something reads it, and a Home of apps alone doesn't.
    val data by (if (now?.readsData == true) session.data else NO_DATA).collectAsStateWithLifecycle()
    val definitions by session.unitDefinitions.collectAsStateWithLifecycle()
    val state by session.state.collectAsStateWithLifecycle()
    val saved by session.saved.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var isRefreshing by remember { mutableStateOf(false) }
    val refresh: () -> Unit = {
        scope.launch {
            isRefreshing = true
            if (data.error != null) session.reloadData()
            session.reloadHome()
            isRefreshing = false
        }
    }
    val editing = editor?.now
    val all = if (editing == null) home.dashboards else remember(now, data.known) { now?.dashboards(data.known).orEmpty() }
    // One that is gone, or another boat's, shows the first.
    val shown = all.find { it.id == (editing?.shown ?: dashboard) }?.takeIf { it != all.first() }
    val current = shown ?: all.firstOrNull()
    val row = LocalPhoneFrame.current?.row
    val finding = rememberSearchBarState()
    val find: () -> Unit = row?.find ?: { scope.launch { finding.animateToExpanded() } }
    val url = saved.addresses.first()
    // On a phone the dashboard's name is in the row under it.
    val title = @Composable {
        if (editing != null) Naming(editing, (shown ?: all.firstOrNull())?.icon)
        else if (shown != null && row == null) Text(shown.name) else ServerTitle(servers, saved.name, session, onServer, onServers)
    }
    BackHandler(editing != null) { editor?.leave {} }
    WhileClosed(session, title) {
        // Under the boat's name. Another dashboard of a tablet is headed by its own.
        val subtitle = if (editing == null && (row != null || shown == null)) doing else null
        OverPhoto({ Backdrop(session, it, pictures) }) { Page({ OnPhoto(title) }, subtitle = subtitle, actions = {
            if (row == null && editing == null && home.installed.isNotEmpty()) IconButton(find) { Icon(painterResource(R.drawable.ic_search), FIND_AN_APP) }
            if (editor != null) DashboardTools(editor, home, dashboard, canAddHere = row == null, canSaveForEveryone = state.access?.keepsEveryones == true)
        }, hasField = editing != null) { inside -> BoxWithConstraints(Modifier.fillMaxSize()) {
            val scale = LocalDensity.current.fontScale
            val arranged = remember(current, maxWidth, maxHeight, scale) { Arranged(current, maxWidth, maxHeight, scale) }
            when {
                home.error != null && home.installed.isEmpty() -> Credited(Modifier.padding(inside)) {
                    Message("Couldn’t load Home", home.error!!) { Button(refresh) { Text("Try again") } }
                }
                // A Home that nobody has arranged starts with some of what the boat reports, and the apps would jump if they came first.
                // So would what was added to a template.
                home.isLoading || (home.isMissingDashboards || (shown ?: all.firstOrNull())?.isWaiting == true) && data.isLoading -> Loading(Modifier.padding(inside))
                arranged.placed.isEmpty() && home.installed.isEmpty() && all.size < 2 && editing == null ->
                    Credited(Modifier.padding(inside)) { Message("No apps yet", "Apps installed on the boat show here.") }
                // Pulling down reads it again, as on one that has something.
                arranged.placed.isEmpty() -> PullToRefreshBox(isRefreshing, refresh, Modifier.padding(inside)) { Credited {
                    val nothing = if (all.size > 1 || all.firstOrNull()?.name != "Home") "Nothing on this dashboard" else "Nothing on Home"
                    if (editing != null) Message(nothing, text = null)
                    else Message(nothing, "Every app is still a search away.") { Button(find) { Text(FIND_AN_APP) } }
                } }
                else -> PullToRefreshBox(isRefreshing, refresh, Modifier.padding(top = inside.calculateTopPadding())) {
                    val direction = LocalLayoutDirection.current
                    val padding = PaddingValues(
                        start = inside.calculateStartPadding(direction), end = inside.calculateEndPadding(direction),
                        bottom = inside.calculateBottomPadding(),
                    )
                    // Nothing opens while the dashboards are changed.
                    val open = if (editing == null) onApp else ({})
                    arranged.Show(padding) { content ->
                        if (content is Dashboard.Content.Pane) Pane(content, open) { app, size -> AppIcon(app, url, isConnected = state.url != null, pictures, size) }
                        else when (val item = (content as Dashboard.Content.Item).item) {
                            is Home.Item.App -> AppTile(item.app, isCentered = arranged.grid != null, open) { size ->
                                AppIcon(item.app, url, isConnected = state.url != null, pictures, size)
                            }
                            is Home.Item.Tile -> WidgetTile(
                                data.data.draw(item.widget, definitions), item.size, if (editing == null) onValue else ({}),
                                onSwitch = if (state.access?.canWrite != true || editing != null) null else { path, isOn -> session.put(path, JsonPrimitive(isOn)) },
                            )
                        }
                    }
                }
            }
        } } }
        if (row == null) FindOnBoat(finding, session, pictures, dashboards = emptyList(), onApp)
    }
}

/** Finds an app on the boat or, on a phone, one of the [dashboards] as well. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FindOnBoat(finding: SearchBarState, session: Session, pictures: ImageLoader, dashboards: List<MenuPlace>, onApp: (BoatApp) -> Unit) {
    val home by session.home.collectAsStateWithLifecycle()
    val state by session.state.collectAsStateWithLifecycle()
    val saved by session.saved.collectAsStateWithLifecycle()
    FindApp(finding, home.installed, dashboards, onApp) {
        AppIcon(it, saved.addresses.first(), isConnected = state.url != null, pictures, size = 40.dp)
    }
}

/** What a Home of apps alone has of the boat's data. */
private val NO_DATA = MutableStateFlow(DataState())

/** Words in the middle of a dashboard with nothing on it, and whose photo is behind them. */
@Composable
private fun Credited(modifier: Modifier = Modifier, message: @Composable () -> Unit) = Box(modifier.fillMaxSize()) {
    OnPhoto(message)
    PhotoCredit(Modifier.align(Alignment.BottomEnd))
}

/** What to show in this much room: a whole dashboard, or a list of what is on it. */
private class Arranged(shown: Dashboard?, width: Dp, height: Dp, scale: Float) {
    // The largest text has no room in the cells of a whole dashboard, so there it is a list, as on a phone.
    private val isLarge = scale >= 1.5f
    val grid = if (isLarge) null else DashboardGrid.fitting(width.value, height.value)
    val rowHeight = 124.dp * scale.coerceAtLeast(1f)
    // Four on every phone, where the web has three on a narrow one. The largest text needs wider ones.
    val columns = grid?.columns ?: if (isLarge) (width / (rowHeight * 0.9f)).toInt().coerceAtLeast(2) else 4
    val placed = grid?.let { shown?.placed(it) } ?: shown?.listed(columns).orEmpty()
    val spacing = when (shown?.spacing) { Dashboard.Spacing.NONE -> 0.dp; Dashboard.Spacing.TIGHT -> 8.dp; else -> 16.dp }
    val rows = maxOf(grid?.rows ?: 0, placed.maxOfOrNull { it.place.row + it.place.height } ?: 0)

    /** A whole dashboard fills the screen. One too short for rows that can be read scrolls. With a pane they can be shorter, so a chart fits a short screen. */
    fun rowIn(room: Dp): Dp {
        if (grid == null) return rowHeight + spacing
        val least = rowHeight * (if (placed.any { it.content is Dashboard.Content.Pane }) 75 / 124f else 96 / 124f)
        return maxOf(least, room / rows)
    }
}

/** An app's icon has none, so it sits straight on the page. */
private val Dashboard.Placed.hasSurface get() = (content as? Dashboard.Content.Item)?.item !is Home.Item.App

@Composable
private fun Arranged.Show(padding: PaddingValues, thing: @Composable (Dashboard.Content) -> Unit) = BoxWithConstraints(Modifier.fillMaxSize()) {
    val credit = if (LocalPhoto.current == null) 0.dp else CREDIT
    val room = maxHeight - padding.calculateTopPadding() - padding.calculateBottomPadding() - spacing - credit
    // The credit is at the bottom of a dashboard too short to scroll.
    Column(Modifier.verticalScroll(rememberScrollState()).heightIn(min = maxHeight).padding(padding), Arrangement.SpaceBetween) {
        CompositionLocalProvider(LocalTouching provides (spacing == 0.dp)) {
            Board(placed.map { it.place }, placed.filter { it.hasSurface }.map { it.place }, columns, rows, rowIn(room), spacing, Modifier.padding(spacing / 2)) {
                // An app's icon has room around it even where widgets touch.
                placed.forEach { each -> key(each.id) { Box(if (spacing == 0.dp && !each.hasSurface) Modifier.padding(8.dp) else Modifier, propagateMinConstraints = true) { thing(each.content) } } }
            }
        }
        PhotoCredit(Modifier.align(Alignment.End))
    }
}

/** An app that runs in place on the web. Here a touch opens it. */
@Composable
private fun Pane(pane: Dashboard.Content.Pane, onApp: (BoatApp) -> Unit, icon: @Composable (BoatApp, Dp) -> Unit) = TileSurface {
    val app = pane.app
    if (app == null) Message("${pane.name} isn’t here", "It may have been disabled or uninstalled.")
    else BoxWithConstraints(Modifier.clickable(role = Role.Button) { onApp(app) }) {
        // Smaller in a short pane, so there is room for two lines of the name.
        val size = (maxHeight - 44.dp - 48.dp * LocalDensity.current.fontScale).coerceIn(48.dp, 96.dp)
        Column(Modifier.fillMaxSize().padding(16.dp), Arrangement.spacedBy(12.dp, Alignment.CenterVertically), Alignment.CenterHorizontally) {
            icon(app, size)
            Text(app.name, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
        }
    }
}

@Composable
private fun AppTile(app: BoatApp, isCentered: Boolean, onApp: (BoatApp) -> Unit, icon: @Composable (Dp) -> Unit) = BoxWithConstraints(
    Modifier.clip(MaterialTheme.shapes.large).clickable(role = Role.Button) { onApp(app) },
) {
    // Smaller in a short cell, so there is room for two lines of the name.
    val size = (maxHeight - 4.dp - 32.dp * LocalDensity.current.fontScale).coerceIn(20.dp, 56.dp)
    Column(
        Modifier.fillMaxSize(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(4.dp, if (isCentered) Alignment.CenterVertically else Alignment.Top),
    ) {
        icon(size)
        Text(app.name, style = MaterialTheme.typography.labelMedium.copy(shadow = onPhoto.takeIf { LocalPhoto.current != null }), textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis)
    }
}

@Composable
private fun AppIcon(app: BoatApp, url: String, isConnected: Boolean, pictures: ImageLoader, size: Dp) =
    Surface(Modifier.size(size), shape = if (size < 48.dp) MaterialTheme.shapes.small else MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.surfaceContainer) {
        var isMissing by remember(app.icon, url) { mutableStateOf(app.icon == null) }
        Box(contentAlignment = Alignment.Center) {
            if (isMissing) Text(app.name.take(1), color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.headlineSmall)
            // One that couldn't load while the boat was away is asked for again once it is back.
            if (app.icon != null) key(isMissing && isConnected) { AsyncImage(
                url + app.icon, contentDescription = null, pictures, Modifier.fillMaxSize(), contentScale = ContentScale.Crop,
                onSuccess = { isMissing = false }, onError = { isMissing = true },
                colorFilter = MaterialTheme.pictureFilter?.let(ColorFilter::colorMatrix),
            ) }
        }
    }

/** Loads a boat's pictures, as whoever is signed in to it. Nothing is kept on the device. */
fun picturesOf(session: Session, context: Context) = ImageLoader.Builder(context).components {
    add(OkHttpNetworkFetcherFactory(callFactory = { session.pictures }))
    add(SvgDecoder.Factory())
}.diskCache(null).build()

/** The open boat's name, which switches boats when there is another. */
@Composable
private fun ServerTitle(servers: Servers, name: String, session: Session, onServer: (Session) -> Unit, onServers: () -> Unit) {
    val all by servers.all.collectAsStateWithLifecycle()
    var isSwitching by remember { mutableStateOf(false) }
    if (all.size < 2) return Text(name)
    Row(
        Modifier.clip(MaterialTheme.shapes.small).clickable(onClickLabel = "Switch boats", role = Role.DropdownList) { isSwitching = true },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(name, Modifier.weight(1f, fill = false))
        Icon(painterResource(R.drawable.ic_expand), contentDescription = null)
    }
    if (isSwitching) ServerSwitcher(servers, session, onServer, onServers) { isSwitching = false }
}
