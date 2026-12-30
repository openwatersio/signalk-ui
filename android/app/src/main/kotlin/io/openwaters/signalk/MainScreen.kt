package io.openwaters.signalk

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
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation3.runtime.NavEntry
import androidx.navigation3.ui.NavDisplay
import coil3.ImageLoader
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.core.BoatApp
import io.openwaters.signalk.pages.AccessDevicePage
import io.openwaters.signalk.pages.AccessDevicesPage
import io.openwaters.signalk.pages.AddServerPage
import io.openwaters.signalk.pages.AlarmPage
import io.openwaters.signalk.pages.AlertsPage
import io.openwaters.signalk.pages.AppPage
import io.openwaters.signalk.pages.AppearancePage
import io.openwaters.signalk.pages.BoatPage
import io.openwaters.signalk.pages.DataPage
import io.openwaters.signalk.pages.FullScreen
import io.openwaters.signalk.pages.HomePage
import io.openwaters.signalk.pages.JoinPage
import io.openwaters.signalk.pages.Joining
import io.openwaters.signalk.pages.Leaving
import io.openwaters.signalk.pages.NewUserPage
import io.openwaters.signalk.pages.NoticePage
import io.openwaters.signalk.pages.NotificationsPage
import io.openwaters.signalk.pages.RequestPage
import io.openwaters.signalk.pages.RestartDialogs
import io.openwaters.signalk.pages.ServersPage
import io.openwaters.signalk.pages.SettingsPage
import io.openwaters.signalk.pages.SignInPage
import io.openwaters.signalk.pages.SourcePriorityPage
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
    val isAtSide = menu == NavigationSuiteType.WideNavigationRailCollapsed
    val labels = labelDensity(isAtSide)
    NavigationSuiteScaffold(
        layoutType = menu,
        navigationSuiteItems = {
            for (place in Place.entries) item(
                selected = place == navigator.place,
                onClick = { leaving.leave { navigator.go(place) } },
                icon = {
                    BadgedBox({ if (place == Place.NOTIFICATIONS) Waiting(waiting) }) {
                        Icon(painterResource(place.icon), contentDescription = null)
                    }
                },
                label = { CompositionLocalProvider(LocalDensity provides labels) { Text(place.label, maxLines = 1) } },
            )
        },
    ) {
        // The menu at the side has already made room for a camera there.
        val beside = WindowInsets.safeDrawing.only(WindowInsetsSides.Start)
        // The menu at the bottom has made room for the system's bar, and the keyboard covers it.
        val height = LocalWindowInfo.current.containerSize.height
        var below by remember { mutableIntStateOf(0) }
        Column(
            Modifier.onGloballyPositioned { below = (height - it.boundsInWindow().bottom.toInt()).coerceAtLeast(0) }
                .consumeWindowInsets(WindowInsets(bottom = below)).then(if (isAtSide) Modifier.consumeWindowInsets(beside) else Modifier),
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
                            Destination(screen, servers, open, pictures, alerts, navigator, full, leaving, { waitingNow }, servers::open, chosen, onAppearance)
                        }
                    }
                }
            }
        }
    }
}

/** How much waits in Notifications. */
@Composable
private fun Waiting(count: Int) {
    if (count > 0) Badge(Modifier.semantics { contentDescription = if (count == 1) "1 needs attention" else "$count need attention" }) { Text("$count") }
}

/** The largest text, up to the size someone chose, that shows every label in the main menu whole. */
@Composable
private fun labelDensity(isAtSide: Boolean): Density {
    val density = LocalDensity.current
    val style = MaterialTheme.typography.labelMedium
    val measurer = rememberTextMeasurer()
    val room = if (isAtSide) RAIL_WIDTH else LocalWindowInfo.current.containerDpSize.width / Place.entries.size
    return remember(density, style, room) {
        val plain = Density(density.density, fontScale = 1f)
        val widest = Place.entries.maxOf { measurer.measure(it.label, style, density = plain).size.width }
        val fits = with(plain) { (room - LABEL_MARGIN).toPx() } / widest
        Density(density.density, density.fontScale.coerceAtMost(fits.coerceAtLeast(1f)))
    }
}

private val RAIL_WIDTH = 96.dp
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
        for (place in Place.entries - navigator.place) DropdownMenuItem(
            { Text(place.label) }, { close(); navigator.go(place) },
            trailingIcon = if (place == Place.NOTIFICATIONS && waiting() > 0) ({ Waiting(waiting()) }) else null,
        )
    }
    when (screen) {
        Screen.Home -> HomePage(servers, session, pictures, onServer, onServers = { navigator.go(Place.SETTINGS); navigator.open(Screen.Servers) }, onValue = openData) {
            navigator.open(Screen.App(it.id))
        }
        is Screen.App -> AppPage(session, full, leaving, back, places = places) { home -> home.installed.find { it.id == screen.id } }
        Screen.StandardAdmin -> AppPage(session, full, leaving, back, places = places) { BoatApp.STANDARD_ADMIN }
        Screen.Help -> AppPage(session, full, leaving, back, places = places) { BoatApp.HELP }
        // Named as the web's menu names the place it is in.
        is Screen.Web -> AppPage(session, full, leaving, back, navigator::open) { home ->
            home.hasWebUI?.let { BoatApp.page(screen.page, webPlace(screen.page), it) }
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
        Screen.Units -> UnitsPage(session, back)
        Screen.Users -> UsersPage(session, leave, navigator::open)
        Screen.NewUser -> NewUserPage(session, leave, navigator::open)
        is Screen.User -> UserPage(session, screen.id, leave, navigator::open)
        Screen.AccessDevices -> AccessDevicesPage(session, leave, navigator::open)
        is Screen.AccessDevice -> AccessDevicePage(session, screen.id, leave, navigator::open)
        Screen.SourcePriority -> SourcePriorityPage(session, leave, navigator::open)
    }
}
