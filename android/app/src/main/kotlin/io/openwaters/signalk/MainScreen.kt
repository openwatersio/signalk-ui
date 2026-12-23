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
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.adaptive.currentWindowAdaptiveInfoV2
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffold
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffoldDefaults
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteType
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation3.runtime.NavEntry
import androidx.navigation3.ui.NavDisplay
import coil3.ImageLoader
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.pages.AccountPage
import io.openwaters.signalk.pages.AddServerPage
import io.openwaters.signalk.pages.AlertsPage
import io.openwaters.signalk.pages.AppPage
import io.openwaters.signalk.pages.DataPage
import io.openwaters.signalk.pages.HomePage
import io.openwaters.signalk.pages.NotificationsPage
import io.openwaters.signalk.pages.ServersPage
import io.openwaters.signalk.pages.SignInPage
import io.openwaters.signalk.pages.WhileClosed
import io.openwaters.signalk.pages.picturesOf
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.Session

/** The main menu and the page it has open: a bar at the bottom of a phone, a rail beside a tablet. */
@Composable
fun MainScreen(servers: Servers, alerts: Alerts, navigator: Navigator, appearance: Appearance, onAppearance: (Appearance) -> Unit) {
    val session by servers.open.collectAsStateWithLifecycle()
    val open = session ?: return AddServerPage(servers, onBack = null, onAdded = navigator::startOver)
    // Before anything is drawn, or the last boat's page would show this one's data for a moment.
    remember(open.id) { open.id.also(navigator::show) }
    val state by open.state.collectAsStateWithLifecycle()
    val waiting = state.notifications.ordered.count { !it.isAcknowledged }
    val context = LocalContext.current
    val pictures = remember(open) { picturesOf(open, context) }
    LaunchedEffect(open) { open.closings.collect { navigator.closeApps() } }
    NavigationSuiteScaffold(
        layoutType = if (navigator.current.isFullScreen) NavigationSuiteType.None
        else NavigationSuiteScaffoldDefaults.navigationSuiteType(currentWindowAdaptiveInfoV2()),
        navigationSuiteItems = {
            for (place in Place.entries) item(
                selected = place == navigator.place,
                onClick = { navigator.go(place) },
                icon = {
                    val count = if (place == Place.NOTIFICATIONS) waiting else 0
                    BadgedBox({ if (count > 0) Badge(Modifier.semantics { contentDescription = if (count == 1) "1 needs attention" else "$count need attention" }) { Text("$count") } }) {
                        Icon(painterResource(place.icon), contentDescription = null)
                    }
                },
                label = { Text(place.label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
            )
        },
    ) {
        Column {
            val isCovered = Notices(servers, open, isFullScreen = navigator.current.isFullScreen) {
                servers.open(it)
                navigator.showNotifications()
            }
            val top = WindowInsets.safeDrawing.only(WindowInsetsSides.Top)
            Box(if (isCovered) Modifier.consumeWindowInsets(top) else Modifier) {
                // Each boat has its own pages, so nothing of the last one's shows for a moment.
                key(open.id) {
                    NavDisplay(navigator.behind, onBack = navigator::back) { screen ->
                        NavEntry(screen, contentKey = screen.address) {
                            Destination(screen, servers, open, pictures, alerts, navigator, servers::open, appearance, onAppearance)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun Destination(
    screen: Screen,
    servers: Servers,
    session: Session,
    pictures: ImageLoader,
    alerts: Alerts,
    navigator: Navigator,
    onServer: (Session) -> Unit,
    appearance: Appearance,
    onAppearance: (Appearance) -> Unit,
) {
    val back = navigator::back
    val openData = { path: String -> navigator.open(Screen.Data(path)) }
    when (screen) {
        Screen.Home -> HomePage(servers, session, pictures, onServer, onServers = { navigator.go(Place.ACCOUNT); navigator.open(Screen.Servers) }) {
            navigator.open(Screen.App(it.id))
        }
        is Screen.App -> AppPage(session, screen.id, back)
        is Screen.Data -> WhileClosed(session, title = { Text("Data") }) {
            DataPage(session, screen.path, onBack = back.takeIf { screen.path.isNotEmpty() }, openData)
        }
        Screen.Notifications -> WhileClosed(session, title = { Text("Notifications") }) { NotificationsPage(session, openData) }
        Screen.Account -> AccountPage(servers, session, alerts, onServer, navigator::open, appearance, onAppearance)
        Screen.Servers -> ServersPage(servers, back, onAdd = { navigator.open(Screen.AddServer) }) {
            onServer(it)
            navigator.go(Place.HOME)
        }
        Screen.AddServer -> AddServerPage(servers, back) {
            navigator.startOver()
            if (navigator.place != Place.HOME) navigator.go(Place.HOME)
        }
        Screen.SignIn -> SignInPage(session, back)
        Screen.Alerts -> AlertsPage(alerts, back)
    }
}
