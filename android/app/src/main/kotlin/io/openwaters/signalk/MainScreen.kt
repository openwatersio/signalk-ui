package io.openwaters.signalk

import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationRailDefaults
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.WideNavigationRailDefaults
import androidx.compose.material3.WideNavigationRailItem
import androidx.compose.material3.adaptive.currentWindowAdaptiveInfoV2
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffoldDefaults
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteType
import androidx.compose.material3.rememberSearchBarState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.retain.retain
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation3.runtime.NavEntry
import androidx.navigation3.ui.NavDisplay
import coil3.ImageLoader
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.core.BoatApp
import io.openwaters.signalk.core.BoatNotification
import io.openwaters.signalk.core.Dashboard
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.SettingsFile
import io.openwaters.signalk.pages.AccessDevicePage
import io.openwaters.signalk.pages.AccessDevicesPage
import io.openwaters.signalk.pages.AddServerPage
import io.openwaters.signalk.pages.AlarmPage
import io.openwaters.signalk.pages.AlertsPage
import io.openwaters.signalk.pages.AppPage
import io.openwaters.signalk.pages.AppearancePage
import io.openwaters.signalk.pages.BackgroundPage
import io.openwaters.signalk.pages.BoatPage
import io.openwaters.signalk.pages.ConnectionPage
import io.openwaters.signalk.pages.ConnectionsPage
import io.openwaters.signalk.pages.DataLogsPage
import io.openwaters.signalk.pages.DataPage
import io.openwaters.signalk.pages.DeviceDataPage
import io.openwaters.signalk.pages.DevicePage
import io.openwaters.signalk.pages.FindOnBoat
import io.openwaters.signalk.pages.FullScreen
import io.openwaters.signalk.pages.HomePage
import io.openwaters.signalk.pages.JoinPage
import io.openwaters.signalk.pages.Joining
import io.openwaters.signalk.pages.Leaving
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
import kotlinx.coroutines.launch

/** The page that is open, beside the main menu on a wide screen. On a phone a dashboard has the way to everything else under it. */
@Composable
fun MainScreen(
    servers: Servers, alerts: Alerts, navigator: Navigator, appearance: Appearance, full: FullScreen = remember { FullScreen() },
    leaving: Leaving = remember { Leaving() },
    /** Hears whether a photo fills the screen, which the clock is on then. */
    onPhoto: (Boolean) -> Unit = {},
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
    // An app has the screen to itself on any device, and a phone goes on opening places over it.
    navigator.opensOver = !window.isShort && NavigationSuiteScaffoldDefaults.navigationSuiteType(window) !in RAILS
    val home by open.home.collectAsStateWithLifecycle()
    // Android makes the screen again when it turns dark, which mustn't lose what someone is changing. It isn't the next person's, though.
    val editor = retain(open, state.access?.name) { Editor(open) }
    DisposableEffect(editor, navigator) {
        editor.follow(navigator)
        onDispose { editor.follow(null) }
    }
    val photo = photoBehind(open, isShown = navigator.place == Place.HOME && navigator.current.isDashboard)
    val isOnPhoto = photo != null && navigator.current.isDashboard
    LaunchedEffect(isOnPhoto) { onPhoto(isOnPhoto) }
    // What the boat has decides which dashboards there are until someone arranges them, and the menu is on every page.
    if (home.needsData) open.data.collectAsStateWithLifecycle()
    // What is on them doesn't matter to the menu.
    val dashboards = if (editor.now == null) home.dashboards else editor.shown(home.home)?.dashboards(null).orEmpty()
    val places = placesOf(dashboards, isWhole = !home.isPartial && !home.isMissingDashboards && editor.now == null, isAdmin = state.access?.isAdmin == true, navigator, editor.now) { go ->
        leaving.leave { editor.leave(go) }
    }
    val inAppsMenu by rememberUpdatedState((if (navigator.opensOver) places.besides else places.all).filterNot { it.isOpen })
    // Counted here, so a page that opens meanwhile says so at once.
    val isLost = isLost(open)
    val isLostNow by rememberUpdatedState(isLost)
    val onAlarm = { session: Session, notification: BoatNotification ->
        servers.open(session)
        navigator.showNotifications(session.id, notification.key)
    }
    EditorDialogs(editor)
    Row {
        // Dark beside a photo, where the clock above it is white.
        if (menu in RAILS) SignalKTheme(if (isOnPhoto) Look.DARK else MaterialTheme.look) { Rail(menu == NavigationSuiteType.NavigationRail, places, waiting) }
        Surface(Modifier.weight(1f).fillMaxHeight(), color = MaterialTheme.colorScheme.background) {
            // The menu at the side has already made room for a camera there.
            Column(if (menu in RAILS) Modifier.consumeWindowInsets(WindowInsets.safeDrawing.only(WindowInsetsSides.Start)) else Modifier) {
                // What fills the screen covers the foot of a phone's page as well.
                val isCovered = (!navigator.opensOver || full.view != null) &&
                    Notices(servers, open, isAppOpen = navigator.current.run { isWeb || isFullScreen }, isLost = isLost && !navigator.current.saysWhenLost, onAlarm)
                val top = WindowInsets.safeDrawing.only(WindowInsetsSides.Top)
                Box(if (isCovered) Modifier.consumeWindowInsets(top) else Modifier) {
                    // Each boat has its own pages, so nothing of the last one's shows for a moment.
                    key(open.id) {
                        CompositionLocalProvider(LocalPhonePlaces provides if (navigator.opensOver) places else null, LocalEditor provides editor, LocalPhoto provides photo) {
                            NavDisplay(navigator.behind.told, onBack = navigator::back) { page ->
                                val screen = page.first
                                NavEntry(page, contentKey = page.second) {
                                    PhonePage(screen, servers, open, pictures, navigator, full, { waitingNow }, { isLostNow }, onAlarm) {
                                        Destination(screen, servers, open, pictures, alerts, navigator, full, leaving, { waitingNow }, { inAppsMenu }, servers::open, chosen, onAppearance)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

/** Each page with what tells it from the others. The same one can be open twice, and has its own place in the list each time. */
private val List<Screen>.told: List<Pair<Screen, String>>
    get() = mapIndexed { at, screen ->
        val before = take(at).count { it == screen }
        screen to if (before == 0) screen.address else "${screen.address} $before"
    }

/** The places a phone's pages lead to, or none beside a main menu. An open page only reads this, since it is made just once. */
private val LocalPhonePlaces = compositionLocalOf<MenuPlaces?> { null }

/** Puts around a page what it has on a phone: the bell, a line for an alarm, and the row under a dashboard. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PhonePage(
    screen: Screen, servers: Servers, session: Session, pictures: ImageLoader, navigator: Navigator, full: FullScreen, waiting: () -> Int,
    isLost: () -> Boolean, onAlarm: (Session, BoatNotification) -> Unit, content: @Composable () -> Unit,
) {
    val places = LocalPhonePlaces.current
    val isDashboard = screen.isDashboard
    val finding = rememberSearchBarState()
    val scope = rememberCoroutineScope()
    val editing = LocalEditor.current?.now?.takeIf { isDashboard }
    val frame = if (places == null) null else PhoneFrame(
        // Adding a boat and a form have their own way to close, and leaving them halfway would lose what was entered. A
        // dashboard's name takes the room of the bell while it is changed.
        bell = if (editing != null || screen == Screen.Notifications || screen.isFullScreen && !screen.isApp) null else ({
            IconButton(places.notifications.go) {
                // The button is as large at any text size, and cuts off what is outside it.
                val density = LocalDensity.current
                CompositionLocalProvider(LocalDensity provides Density(density.density, density.fontScale.coerceAtMost(1.2f))) {
                    BadgedBox({ Waiting(waiting()) }) { Icon(painterResource(R.drawable.ic_notifications), "Notifications") }
                }
            }
        }),
        back = (navigator::back).takeIf { !isDashboard && Place.entries.any { it.start == screen } },
        line = {
            // Notifications lists the open boat's own, and an alarm's page is about that one.
            if (full.view == null) PhoneNotice(
                servers, session, hasOwn = screen != Screen.Notifications, besides = (screen as? Screen.Alarm)?.key,
                isLost = isLost() && !screen.saysWhenLost, isOverRow = isDashboard, onAlarm,
            )
        },
        row = if (!isDashboard) null else PhoneRow(
            places.dashboards, places.ids.indexOf(editing?.shown ?: (screen as? Screen.Dashboard)?.id).coerceAtLeast(0), places.besides, editing,
        ) { scope.launch { finding.animateToExpanded() } },
    )
    // The page is drawn in one place with a frame and without, or turning the phone would make it again and lose what was typed.
    CompositionLocalProvider(LocalPhoneFrame provides frame, content)
    if (places != null && isDashboard) FindOnBoat(finding, session, pictures, places.dashboards) { navigator.open(Screen.App(it.id)) }
}

/**
 * A place in the main menu.
 *
 * @param key keeps a touch with the place it began on when the boat's dashboards arrive and move the others along. Every list
 * of places needs it, right in its loop: inside what the loop calls, it does nothing.
 */
class MenuPlace(val key: String, val label: String, @param:DrawableRes val icon: Int, val isOpen: Boolean, val isNotifications: Boolean = false, val go: () -> Unit)

/** The main menu in order: the dashboards, Data and an admin's Plugins, then Notifications and Settings. */
private class MenuPlaces(
    val dashboards: List<MenuPlace>, /** What tells each dashboard from the others. */ val ids: List<String>,
    data: MenuPlace, plugins: MenuPlace?, val notifications: MenuPlace, val settings: MenuPlace,
) {
    /** The places for what is on the boat, after the dashboards. */
    val middle = listOfNotNull(data, plugins)
    /** What a phone's menu has. Its dashboards are in the row, and its Notifications at the top. */
    val besides = middle + settings
    val all = dashboards + middle + notifications + settings
}

/** Until Home is known there is one dashboard. */
@Composable
private fun placesOf(known: List<Dashboard>, isWhole: Boolean, isAdmin: Boolean, navigator: Navigator, editing: DashboardEditing?, leave: (() -> Unit) -> Unit): MenuPlaces {
    val dashboards = known.ifEmpty { listOf(Dashboard("home", "Home", "home", emptyList())) }
    // One that is gone, or another boat's, shows the first.
    val shown = dashboards.find { it.id == (editing?.shown ?: navigator.dashboard) } ?: dashboards.first()
    // Once all the boat's dashboards are known. Until then the one that was open may only be on its way.
    LaunchedEffect(known, isWhole, navigator.dashboard) {
        if (known.isNotEmpty() && isWhole && navigator.dashboard != null && dashboards.drop(1).none { it.id == navigator.dashboard }) navigator.leaveDashboard()
    }
    fun place(to: Place) = MenuPlace(to.name, to.label, to.icon, isOpen = navigator.place == to, isNotifications = to == Place.NOTIFICATIONS) { leave { navigator.go(to) } }
    return MenuPlaces(
        dashboards.mapIndexed { index, each ->
            // The first can get another id when the boat's arrive, and stays the first.
            MenuPlace(if (index == 0) Place.HOME.name else "dashboard ${each.id}", each.name, iconOf(each.icon), isOpen = navigator.place == Place.HOME && each === shown) {
                if (editing == null) leave { navigator.goToDashboard(each.id.takeIf { index > 0 }) }
                else {
                    // Another dashboard takes the changes along.
                    editing.shown = each.id
                    if (navigator.place != Place.HOME) navigator.goToDashboard(navigator.dashboard)
                }
            }
        },
        dashboards.map { it.id }, place(Place.DATA), place(Place.PLUGINS).takeIf { isAdmin }, place(Place.NOTIFICATIONS), place(Place.SETTINGS),
    )
}

/** Material's symbol for each icon a dashboard can have on the web, by meaning. It has none for an engine or a fish. */
internal fun iconOf(icon: String?) = when (icon) {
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
 * in sight at the foot, which Material's own rail doesn't do.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun Rail(isNarrow: Boolean, places: MenuPlaces, waiting: Int) =
    Surface(color = if (isNarrow) NavigationRailDefaults.ContainerColor else WideNavigationRailDefaults.colors().containerColor) {
        val width = if (isNarrow) NARROW_RAIL_WIDTH else RAIL_WIDTH
        // The names that are ours, which the menu shows whole. A dashboard's is as long as someone made it.
        val labels = labelDensity(width, (places.besides + places.notifications).map { it.label })
        val place: @Composable (MenuPlace) -> Unit = {
            val icon = @Composable { BadgedBox({ if (it == places.notifications) Waiting(waiting) }) { Icon(painterResource(it.icon), contentDescription = null) } }
            val label = @Composable {
                CompositionLocalProvider(LocalDensity provides labels) { Text(it.label, maxLines = 1, overflow = TextOverflow.Ellipsis) }
            }
            if (isNarrow) NavigationRailItem(it.isOpen, it.go, icon, label = label)
            else WideNavigationRailItem(it.isOpen, it.go, icon, label = label, railExpanded = false)
        }
        val spaced = Arrangement.spacedBy(4.dp)
        Column(
            Modifier.fillMaxHeight().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Start + WindowInsetsSides.Vertical))
                .width(width).padding(top = if (isNarrow) 4.dp else 40.dp, bottom = 12.dp).selectableGroup(),
            spaced, Alignment.CenterHorizontally,
        ) {
            Column(Modifier.weight(1f).verticalScroll(rememberScrollState()), spaced, Alignment.CenterHorizontally) {
                places.dashboards.forEach { key(it.key) { place(it) } }
                if (places.dashboards.size > 1) HorizontalDivider(Modifier.padding(horizontal = 16.dp, vertical = 4.dp))
                places.middle.forEach { key(it.key) { place(it) } }
            }
            for (each in listOf(places.notifications, places.settings)) key(each.key) { place(each) }
        }
    }

/** How much waits in Notifications. */
@Composable
private fun Waiting(count: Int) {
    if (count > 0) Badge(Modifier.semantics { contentDescription = if (count == 1) "1 needs attention" else "$count need attention" }) { Text("$count") }
}

/** The largest text, up to the size someone chose, that shows every one of our own [labels] whole in a menu of this [width]. */
@Composable
private fun labelDensity(width: Dp, labels: List<String>): Density {
    val density = LocalDensity.current
    val style = MaterialTheme.typography.labelMedium
    val measurer = rememberTextMeasurer()
    return remember(density, style, width) {
        val plain = Density(density.density, fontScale = 1f)
        val widest = labels.maxOf { measurer.measure(it, style, density = plain).size.width }
        val fits = with(plain) { (width - LABEL_MARGIN).toPx() } / widest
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
        for (place in menu()) key(place.key) {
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
        is Screen.Form -> SettingsFile.all[screen.name]?.let { file ->
            if (screen.name == "data-logs") DataLogsPage(session, file, leave) else SettingsFormPage(session, file, onClose = leave)
        }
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
        Screen.Background -> BackgroundPage(session, back)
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
        is Screen.Device -> DevicePage(session, screen.source, back) { navigator.open(Screen.DeviceData(screen.source)) }
        is Screen.DeviceData -> DeviceDataPage(session, screen.source, back, openData)
    }
}
