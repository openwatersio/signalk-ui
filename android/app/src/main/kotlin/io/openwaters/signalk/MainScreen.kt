package io.openwaters.signalk

import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.NavigationRailDefaults
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Surface
import androidx.compose.material3.WideNavigationRailDefaults
import androidx.compose.material3.WideNavigationRailItem
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import io.openwaters.signalk.core.Dashboard
import io.openwaters.signalk.core.Home
import io.openwaters.signalk.core.MainMenu
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.adaptive.currentWindowAdaptiveInfoV2
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteItem
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffold
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffoldDefaults
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteType
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.boundsInWindow
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation3.runtime.NavEntry
import androidx.navigation3.ui.NavDisplay
import coil3.ImageLoader
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.core.BoatApp
import io.openwaters.signalk.core.SettingsFile
import io.openwaters.signalk.pages.AccessDevicePage
import io.openwaters.signalk.pages.AccessDevicesPage
import io.openwaters.signalk.pages.AddServerPage
import io.openwaters.signalk.pages.AlarmPage
import io.openwaters.signalk.pages.AlertsPage
import io.openwaters.signalk.pages.AppPage
import io.openwaters.signalk.pages.AppearancePage
import io.openwaters.signalk.pages.BoatPage
import io.openwaters.signalk.pages.ConnectionPage
import io.openwaters.signalk.pages.ConnectionSettingsPage
import io.openwaters.signalk.pages.ConnectionsPage
import io.openwaters.signalk.pages.DataPage
import io.openwaters.signalk.pages.DeviceDataPage
import io.openwaters.signalk.pages.DevicePage
import io.openwaters.signalk.pages.FullScreen
import io.openwaters.signalk.pages.HomePage
import io.openwaters.signalk.pages.JoinPage
import io.openwaters.signalk.pages.Joining
import io.openwaters.signalk.pages.Leaving
import io.openwaters.signalk.pages.NewConnectionPage
import io.openwaters.signalk.pages.NewUserPage
import io.openwaters.signalk.pages.NoticePage
import io.openwaters.signalk.pages.NotificationsPage
import io.openwaters.signalk.pages.PluginPage
import io.openwaters.signalk.pages.PluginLogPage
import io.openwaters.signalk.pages.PluginSettingsPage
import io.openwaters.signalk.pages.PluginStorePage
import io.openwaters.signalk.pages.PluginAboutPage
import io.openwaters.signalk.pages.PluginChecksPage
import io.openwaters.signalk.pages.PluginUpdatesPage
import io.openwaters.signalk.pages.PluginVersionsPage
import io.openwaters.signalk.pages.PluginsPage
import io.openwaters.signalk.pages.RequestPage
import io.openwaters.signalk.pages.RestartDialogs
import io.openwaters.signalk.pages.ServersPage
import io.openwaters.signalk.pages.SettingsFormPage
import io.openwaters.signalk.pages.SettingsPage
import io.openwaters.signalk.pages.SignInPage
import io.openwaters.signalk.pages.SourcePriorityPage
import io.openwaters.signalk.pages.UnitPresetPage
import io.openwaters.signalk.pages.UnitPresetsPage
import io.openwaters.signalk.pages.UnitsPage
import io.openwaters.signalk.pages.UserPage
import io.openwaters.signalk.pages.UsersPage
import io.openwaters.signalk.pages.WhileClosed
import io.openwaters.signalk.pages.picturesOf
import io.openwaters.signalk.pages.webPlace
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.Session

/** The main menu and the page it has open: a bar at the bottom of a phone, a rail beside a tablet. */
@Composable
fun MainScreen(
    servers: Servers, alerts: Alerts, navigator: Navigator, appearance: Appearance, full: FullScreen = remember { FullScreen() },
    leaving: Leaving = remember { Leaving() },
    onAppearance: (Appearance) -> Unit,
) {
    val session by servers.open.collectAsStateWithLifecycle()
    val open = session ?: return AddServerPage(servers, onBack = null, onAdded = navigator::arrive)
    // Before anything is drawn, or the last boat's page would show this one's data for a moment.
    remember(open.id) { open.id.also(navigator::show) }
    val state by open.state.collectAsStateWithLifecycle()
    // Read here for the badge, so it is followed on every page while the app is in sight.
    val housekeeping by open.housekeeping.collectAsStateWithLifecycle()
    // Not being able to tell who asks for access counts as one.
    val waiting = state.notifications.ordered.count { !it.isAcknowledged } + (state.requests?.size ?: if (state.requestsError == null) 0 else 1) + housekeeping.count
    val context = LocalContext.current
    val pictures = remember(open) { picturesOf(open, context) }
    RestartDialogs(open, housekeeping.restart)
    LaunchedEffect(open) { open.closings.collect { navigator.closeApps() } }
    // An open page is only made again when it moves, so it has to read this instead of being handed it.
    val chosen by rememberUpdatedState(appearance)
    val waitingNow by rememberUpdatedState(waiting)
    val window = currentWindowAdaptiveInfoV2()
    val menu = when {
        navigator.current.isFullScreen || full.view != null -> NavigationSuiteType.None
        window.isShort -> NavigationSuiteType.WideNavigationRailCollapsed
        else -> NavigationSuiteScaffoldDefaults.navigationSuiteType(window)
    }
    SideEffect { leaving.whereNow = { navigator.current } }
    LaunchedEffect(navigator.current) { leaving.forget() }
    val isRail = menu in RAILS
    val home by open.home.collectAsStateWithLifecycle()
    val places = placesOf(home.home, isWhole = !home.isPartial, isAdmin = state.access?.isAdmin == true, navigator) { go -> leaving.leave(go) }
    val placesNow by rememberUpdatedState(places)
    // On a phone the bar has room for five, and More has the rest.
    val inBar = MainMenu.countInBar(places.before.size).takeIf { !isRail } ?: places.before.size
    val hidden = if (inBar < places.before.size) places.before.drop(inBar) + places.settings else emptyList()
    var isMoreOpen by remember { mutableStateOf(false) }
    val more = MenuPlace("more", "More", R.drawable.ic_more, isOpen = hidden.any { it.isOpen }) { isMoreOpen = true }
    val bar = places.before.take(inBar) + places.notifications + if (hidden.isEmpty()) places.settings else more
    val rail = when {
        !isRail -> null
        menu == NavigationSuiteType.NavigationRail -> NARROW_RAIL_WIDTH
        else -> RAIL_WIDTH
    }
    val labels = labelDensity(rail, bar.size, places.fixed + more.label)
    val item: @Composable (MenuPlace) -> Unit = { place ->
        BadgedBox({ if (place == places.notifications) Waiting(waiting) }) { Icon(painterResource(place.icon), contentDescription = null) }
    }
    val label: @Composable (MenuPlace) -> Unit = { place ->
        CompositionLocalProvider(LocalDensity provides labels) { Text(place.label, maxLines = 1, overflow = TextOverflow.Ellipsis) }
    }
    // An alarm someone touched opens under it, and a phone turned on its side has a rail with every place.
    LaunchedEffect(navigator.place, navigator.current, open.id, hidden.isEmpty()) { isMoreOpen = false }
    if (isMoreOpen && hidden.isNotEmpty()) More(hidden, places.dashboards.size - inBar) { isMoreOpen = false }
    Row {
        // Material's own rail scrolls all of its places, and Notifications has to stay in sight.
        if (isRail) Rail(menu == NavigationSuiteType.NavigationRail, places.before, listOf(places.notifications, places.settings), places.dashboards.size, item, label)
        NavigationSuiteScaffold(
            navigationItems = {
                for (place in bar) key(place.key) {
                    NavigationSuiteItem(place.isOpen, place.go, { item(place) }, { label(place) }, navigationSuiteType = menu)
                }
            },
            navigationSuiteType = if (isRail) NavigationSuiteType.None else menu,
        ) {
            // The menu at the side has already made room for a camera there.
            val beside = WindowInsets.safeDrawing.only(WindowInsetsSides.Start)
            // The menu at the bottom has made room for the system's bar, and the keyboard covers it.
            val height = LocalWindowInfo.current.containerSize.height
            var below by remember { mutableIntStateOf(0) }
            Column(
                Modifier.onGloballyPositioned { below = (height - it.boundsInWindow().bottom.toInt()).coerceAtLeast(0) }
                    .consumeWindowInsets(WindowInsets(bottom = below)).then(if (isRail) Modifier.consumeWindowInsets(beside) else Modifier),
            ) {
                val isCovered = Notices(servers, open, isAppOpen = navigator.current.run { isWeb || isFullScreen }, saysWhenLost = navigator.current.saysWhenLost) { session, notification ->
                    servers.open(session)
                    navigator.showNotifications(session.id, notification.key)
                }
                val top = WindowInsets.safeDrawing.only(WindowInsetsSides.Top)
                Box(if (isCovered) Modifier.consumeWindowInsets(top) else Modifier) {
                    // Each boat has its own pages, so nothing of the last one's shows for a moment.
                    key(open.id) {
                        NavDisplay(navigator.behind, onBack = navigator::back) { screen ->
                            NavEntry(screen, contentKey = screen.address) {
                                Destination(screen, servers, open, pictures, alerts, navigator, full, leaving, { waitingNow }, { placesNow.all }, servers::open, chosen, onAppearance)
                            }
                        }
                    }
                }
            }
        }
    }
}

/**
 * A place in the main menu.
 *
 * @param key keeps a touch with the place it began on when the boat's dashboards arrive and move the others along. Every list
 * of places needs it, right in its loop: inside what the loop calls, it does nothing.
 */
private class MenuPlace(val key: String, val label: String, @param:DrawableRes val icon: Int, val isOpen: Boolean, val isNotifications: Boolean = false, val go: () -> Unit)

/** The main menu in order: the dashboards, Data and an admin's Plugins, then Notifications and Settings. */
private class MenuPlaces(val dashboards: List<MenuPlace>, data: MenuPlace, plugins: MenuPlace?, val notifications: MenuPlace, val settings: MenuPlace) {
    /** Before Notifications, which a phone's bar always has. */
    val before = dashboards + data + listOfNotNull(plugins)
    val all = before + notifications + settings
    /** The names that are ours, which the menu shows whole. A dashboard's is as long as someone made it. */
    val fixed = listOfNotNull(data, plugins, notifications, settings).map { it.label }
}

/** Until Home is known there is one dashboard. */
@Composable
private fun placesOf(home: Home?, isWhole: Boolean, isAdmin: Boolean, navigator: Navigator, leave: (() -> Unit) -> Unit): MenuPlaces {
    val dashboards = remember(home) { home?.dashboards(null) ?: listOf(Dashboard("home", "Home", "home", emptyList())) }
    // One that is gone, or another boat's, shows the first.
    val shown = dashboards.find { it.id == navigator.dashboard } ?: dashboards.first()
    // Once all the boat's dashboards are known. Until then the one that was open may only be on its way.
    LaunchedEffect(home, isWhole, navigator.dashboard) {
        if (home != null && isWhole && navigator.dashboard != null && dashboards.drop(1).none { it.id == navigator.dashboard }) navigator.leaveDashboard()
    }
    fun place(to: Place) = MenuPlace(to.name, to.label, to.icon, isOpen = navigator.place == to, isNotifications = to == Place.NOTIFICATIONS) { leave { navigator.go(to) } }
    return MenuPlaces(
        dashboards.mapIndexed { index, each ->
            // The first can get another id when the boat's arrive, and stays the first.
            MenuPlace(if (index == 0) Place.HOME.name else "dashboard ${each.id}", each.name, iconOf(each), isOpen = navigator.place == Place.HOME && each === shown) {
                leave { navigator.goToDashboard(each.id.takeIf { index > 0 }) }
            }
        },
        place(Place.DATA), place(Place.PLUGINS).takeIf { isAdmin }, place(Place.NOTIFICATIONS), place(Place.SETTINGS),
    )
}

/** Material's symbol for each icon a dashboard can have on the web, by meaning. It has none for an engine or a fish. */
private fun iconOf(dashboard: Dashboard) = when (dashboard.icon) {
    "home" -> R.drawable.ic_home
    "sailboat" -> R.drawable.ic_dashboard_sailboat
    "wind" -> R.drawable.ic_dashboard_wind
    "compass" -> R.drawable.ic_dashboard_compass
    "map" -> R.drawable.ic_dashboard_map
    "anchor" -> R.drawable.ic_dashboard_anchor
    "gauge" -> R.drawable.ic_dashboard_gauge
    "battery" -> R.drawable.ic_dashboard_battery
    "droplet" -> R.drawable.ic_dashboard_droplet
    "engine" -> R.drawable.ic_dashboard_engine
    "thermometer" -> R.drawable.ic_dashboard_thermometer
    "cloud" -> R.drawable.ic_dashboard_cloud
    "lightbulb" -> R.drawable.ic_dashboard_lightbulb
    "fish" -> R.drawable.ic_dashboard_fish
    "wrench" -> R.drawable.ic_dashboard_wrench
    "star" -> R.drawable.ic_dashboard_star
    else -> R.drawable.ic_dashboard_plain
}

private val RAILS = setOf(
    NavigationSuiteType.NavigationRail, NavigationSuiteType.WideNavigationRailCollapsed, NavigationSuiteType.WideNavigationRailExpanded,
)

/**
 * The menu at the side. The dashboards and what follows them scroll by themselves, so Notifications and Settings are always
 * in sight at the foot.
 *
 * @param dashboards how many of [before] are dashboards, which a line parts from the rest.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun Rail(
    isNarrow: Boolean, before: List<MenuPlace>, foot: List<MenuPlace>, dashboards: Int,
    icon: @Composable (MenuPlace) -> Unit, label: @Composable (MenuPlace) -> Unit,
) = Surface(color = if (isNarrow) NavigationRailDefaults.ContainerColor else WideNavigationRailDefaults.colors().containerColor) {
    val place: @Composable (MenuPlace) -> Unit = {
        if (isNarrow) NavigationRailItem(it.isOpen, it.go, { icon(it) }, label = { label(it) })
        else WideNavigationRailItem(it.isOpen, it.go, { icon(it) }, label = { label(it) }, railExpanded = false)
    }
    val spaced = Arrangement.spacedBy(4.dp)
    Column(
        Modifier.fillMaxHeight().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Start + WindowInsetsSides.Vertical))
            .width(if (isNarrow) NARROW_RAIL_WIDTH else RAIL_WIDTH).padding(top = if (isNarrow) 4.dp else 40.dp, bottom = 12.dp).selectableGroup(),
        spaced, Alignment.CenterHorizontally,
    ) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), spaced, Alignment.CenterHorizontally) {
            before.forEachIndexed { index, each ->
                if (index == dashboards && dashboards > 1) HorizontalDivider(Modifier.padding(horizontal = 16.dp, vertical = 4.dp))
                key(each.key) { place(each) }
            }
        }
        foot.forEach { key(it.key) { place(it) } }
    }
}

/**
 * What a phone's bar has no room for, from the top down in the menu's order.
 *
 * @param dashboards how many of [hidden] are dashboards, which a line parts from the rest.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun More(hidden: List<MenuPlace>, dashboards: Int, onClose: () -> Unit) = ModalBottomSheet(onClose) {
    Column(Modifier.verticalScroll(rememberScrollState()).selectableGroup()) {
        hidden.forEachIndexed { index, each ->
            if (index == dashboards && dashboards > 0) HorizontalDivider(Modifier.padding(vertical = 8.dp))
            key(each.key) {
                ListItem(
                    Modifier.selectable(each.isOpen, role = Role.Tab) { onClose(); each.go() },
                    leadingContent = { Icon(painterResource(each.icon), contentDescription = null) },
                    colors = ListItemDefaults.colors(
                        containerColor = if (each.isOpen) MaterialTheme.colorScheme.secondaryContainer else BottomSheetDefaults.ContainerColor,
                    ),
                ) { Text(each.label) }
            }
        }
    }
}

/** How much waits in Notifications. */
@Composable
private fun Waiting(count: Int) {
    if (count > 0) Badge(Modifier.semantics { contentDescription = if (count == 1) "1 needs attention" else "$count need attention" }) { Text("$count") }
}

/**
 * The largest text, up to the size someone chose, that shows every one of our own labels in the main menu whole.
 *
 * @param rail how wide the menu at the side is, or none for a bar.
 * @param count how many places a bar holds.
 */
@Composable
private fun labelDensity(rail: Dp?, count: Int, labels: List<String>): Density {
    val density = LocalDensity.current
    val style = MaterialTheme.typography.labelMedium
    val measurer = rememberTextMeasurer()
    val room = rail ?: (LocalWindowInfo.current.containerDpSize.width / count)
    return remember(density, style, room) {
        val plain = Density(density.density, fontScale = 1f)
        val widest = labels.maxOf { measurer.measure(it, style, density = plain).size.width }
        val fits = with(plain) { (room - LABEL_MARGIN).toPx() } / widest
        Density(density.density, density.fontScale.coerceAtMost(fits.coerceAtLeast(1f)))
    }
}

private val RAIL_WIDTH = 96.dp
private val NARROW_RAIL_WIDTH = 80.dp
private val LABEL_MARGIN = 8.dp

@Composable
private fun Destination(
    screen: Screen,
    servers: Servers,
    session: Session,
    pictures: ImageLoader,
    alerts: Alerts,
    navigator: Navigator,
    full: FullScreen,
    leaving: Leaving,
    waiting: () -> Int,
    menu: () -> List<MenuPlace>,
    onServer: (Session) -> Unit,
    appearance: Appearance,
    onAppearance: (Appearance) -> Unit,
) {
    val back = navigator::back
    // A change can be done after someone went somewhere else, and that page stays.
    val leave = { if (navigator.current == screen) navigator.back() }
    val openData = { path: String -> navigator.open(Screen.Data(path)) }
    // Back leads to the place an app was opened from.
    val places: @Composable (() -> Unit) -> Unit = { close ->
        for (place in menu().filterNot { it.isOpen }) key(place.key) {
            DropdownMenuItem(
                { Text(place.label) }, { close(); place.go() },
                trailingIcon = if (place.isNotifications && waiting() > 0) ({ Waiting(waiting()) }) else null,
            )
        }
    }
    when (screen) {
        Screen.Home, is Screen.Dashboard -> HomePage(
            servers, session, (screen as? Screen.Dashboard)?.id, pictures, onServer,
            onServers = { navigator.go(Place.SETTINGS); navigator.open(Screen.Servers) }, onValue = openData,
        ) { navigator.open(Screen.App(it.id)) }
        is Screen.App -> AppPage(session, full, leaving, back, places = places) { home -> home.installed.find { it.id == screen.id } }
        Screen.StandardAdmin -> AppPage(session, full, leaving, back, places = places) { BoatApp.STANDARD_ADMIN }
        Screen.Help -> AppPage(session, full, leaving, back, places = places) { BoatApp.HELP }
        // Named as the web's menu names the place it is in.
        is Screen.Web -> AppPage(session, full, leaving, back, navigator::open) { home ->
            home.hasWebUI?.let { BoatApp.page(screen.page, webPlace(screen.page), it) }
        }
        // What closes it can come again while it goes, and would close the page behind it.
        is Screen.Form -> SettingsFile.all[screen.name]?.let { file -> SettingsFormPage(session, file) { if (navigator.current == screen) back() } }
        is Screen.Data -> WhileClosed(session, title = { Text("Data") }) {
            DataPage(session, screen.path, onBack = back.takeIf { screen.path.isNotEmpty() }, openData)
        }
        Screen.Notifications -> WhileClosed(session, title = { Text("Notifications") }) {
            NotificationsPage(session, onOwnRequest = { navigator.open(Screen.Join(Joining.CLOSED)) }, navigator::open)
        }
        is Screen.Alarm -> WhileClosed(session, title = { Text("Notifications") }) { AlarmPage(session, screen.key, back, openData) }
        is Screen.Request -> WhileClosed(session, title = { Text("Notifications") }) { RequestPage(session, screen.id, back) }
        is Screen.Notice -> WhileClosed(session, title = { Text("Notifications") }) { NoticePage(session, screen.id, back) { navigator.open(Screen.Web(it)) } }
        Screen.Plugins -> WhileClosed(session, title = { Text("Plugins") }) { PluginsPage(session, pictures, back, navigator::open) }
        is Screen.PluginSettings -> PluginSettingsPage(session, screen.id) { if (navigator.current == screen) back() }
        is Screen.AddPlugin, is Screen.PluginCategory, Screen.AllPlugins -> WhileClosed(session, title = { Text("Plugins") }) { PluginStorePage(session, screen, pictures, back, navigator::open) }
        Screen.PluginUpdates -> WhileClosed(session, title = { Text("Plugins") }) { PluginUpdatesPage(session, pictures, back, navigator::open) }
        is Screen.PluginVersions -> WhileClosed(session, title = { Text("Plugins") }) { PluginVersionsPage(session, screen.id, leave) }
        is Screen.PluginChecks -> WhileClosed(session, title = { Text("Plugins") }) { PluginChecksPage(session, screen.id, back) }
        is Screen.PluginAbout -> WhileClosed(session, title = { Text("Plugins") }) { PluginAboutPage(session, screen.id, pictures, back, navigator::open) }
        is Screen.PluginLog -> WhileClosed(session, title = { Text("Plugins") }) { PluginLogPage(session, screen.id, back) }
        is Screen.Plugin -> WhileClosed(session, title = { Text("Plugins") }) { PluginPage(session, screen.id, pictures, back, navigator::open) }
        Screen.Settings -> SettingsPage(session, alerts, appearance, navigator::open)
        Screen.Boat -> BoatPage(session, back, navigator::open)
        Screen.Appearance -> AppearancePage(appearance, onAppearance, back)
        Screen.Servers -> ServersPage(servers, back, onAdd = { navigator.open(Screen.AddServer) }) {
            onServer(it)
            navigator.go(Place.HOME)
        }
        Screen.AddServer -> AddServerPage(servers, back, onAdded = navigator::arrive)
        Screen.SignIn -> SignInPage(session, back)
        is Screen.Join -> JoinPage(session, screen.how, back, onBack = {
            // Going back from a boat is choosing another, so it isn't kept.
            val last = servers.all.value.find { it.id == navigator.last }
            servers.remove(session)
            last?.let(servers::open)
            navigator.chooseAgain(servers.open.value?.id)
        }.takeIf { screen.how == Joining.ADDED })
        Screen.Alerts -> AlertsPage(alerts, back)
        Screen.Units -> UnitsPage(session, back, navigator::open)
        Screen.UnitPresets -> UnitPresetsPage(session, leave, navigator::open)
        is Screen.UnitPreset -> UnitPresetPage(session, screen.id, leave)
        Screen.Users -> UsersPage(session, leave, navigator::open)
        Screen.NewUser -> NewUserPage(session, leave, navigator::open)
        is Screen.User -> UserPage(session, screen.id, leave, navigator::open)
        Screen.AccessDevices -> AccessDevicesPage(session, leave, navigator::open)
        is Screen.AccessDevice -> AccessDevicePage(session, screen.id, leave, navigator::open)
        Screen.SourcePriority -> SourcePriorityPage(session, leave, navigator::open)
        Screen.Connections -> ConnectionsPage(session, back, navigator::open)
        is Screen.Connection -> ConnectionPage(session, screen.id, back, navigator::open)
        is Screen.ConnectionSettings -> ConnectionSettingsPage(session, screen.id, leave) {
            // The answer can come once another boat is open, whose connection of that name keeps its page.
            if (servers.open.value?.id == session.id) navigator.move(Screen.Connection(screen.id), Screen.Connection(it))
            // The open one closes. One that an alarm covers is still there on the way back.
            if (navigator.current != screen) navigator.move(screen, screen.copy(id = it))
        }
        is Screen.NewConnection -> NewConnectionPage(session, null, leave, onFound = { navigator.open(Screen.FoundConnection(screen.form, it)) }) { navigator.closeNewConnection(screen.form) }
        is Screen.FoundConnection -> NewConnectionPage(session, screen.id, leave) { navigator.closeNewConnection(screen.form) }
        is Screen.Device -> DevicePage(session, screen.source, back) { navigator.open(Screen.DeviceData(screen.source)) }
        is Screen.DeviceData -> DeviceDataPage(session, screen.source, back, openData)
    }
}
