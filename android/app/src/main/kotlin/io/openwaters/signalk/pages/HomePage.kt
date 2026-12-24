package io.openwaters.signalk.pages

import android.content.Context
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberSearchBarState
import androidx.compose.runtime.Composable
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
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.R
import io.openwaters.signalk.core.BoatApp
import io.openwaters.signalk.pictureFilter
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.Session
import kotlinx.coroutines.launch

/** The boat's web apps, as whoever arranged them left them. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomePage(servers: Servers, session: Session, pictures: ImageLoader, onServer: (Session) -> Unit, onServers: () -> Unit, onApp: (BoatApp) -> Unit) {
    val home by session.home.collectAsStateWithLifecycle()
    val state by session.state.collectAsStateWithLifecycle()
    val saved by session.saved.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var isRefreshing by remember { mutableStateOf(false) }
    val refresh: () -> Unit = {
        scope.launch {
            isRefreshing = true
            session.reloadHome()
            isRefreshing = false
        }
    }
    val finding = rememberSearchBarState()
    val find: () -> Unit = { scope.launch { finding.animateToExpanded() } }
    val url = saved.addresses.first()
    val title = @Composable { ServerTitle(servers, saved.name, session, onServer, onServers) }
    WhileClosed(session, title) {
        Page(title, actions = {
            if (home.installed.isNotEmpty()) IconButton(find) { Icon(painterResource(R.drawable.ic_search), FIND_AN_APP) }
        }) { inside ->
            when {
                home.error != null && home.installed.isEmpty() -> Message("Couldn’t load Home", home.error!!, Modifier.padding(inside)) {
                    Button(refresh) { Text("Try again") }
                }
                home.isLoading -> Loading(Modifier.padding(inside))
                home.shown.isEmpty() -> if (home.installed.isEmpty()) Message("No apps yet", "Apps installed on the boat show here.", Modifier.padding(inside))
                else Message("Nothing on Home", "Every app is still a search away.", Modifier.padding(inside)) { Button(find) { Text(FIND_AN_APP) } }
                else -> PullToRefreshBox(isRefreshing, refresh, Modifier.padding(top = inside.calculateTopPadding())) {
                    val direction = LocalLayoutDirection.current
                    Apps(
                        home.shown, url, isConnected = state.url != null, pictures, onApp,
                        PaddingValues(
                            start = inside.calculateStartPadding(direction) + 12.dp, end = inside.calculateEndPadding(direction) + 12.dp,
                            top = 8.dp, bottom = inside.calculateBottomPadding() + 24.dp,
                        ),
                    )
                }
            }
        }
        FindApp(finding, home.installed, onApp) { AppIcon(it, url, isConnected = state.url != null, pictures, size = 40.dp) }
    }
}

@Composable
private fun Apps(
    apps: List<BoatApp>, url: String, isConnected: Boolean, pictures: ImageLoader, onApp: (BoatApp) -> Unit, padding: PaddingValues,
) = LazyVerticalGrid(
    // Large text needs wider columns, or names break in the middle of a word.
    GridCells.Adaptive(104.dp * LocalDensity.current.fontScale.coerceIn(1f, 1.5f)), Modifier.fillMaxSize(),
    contentPadding = padding,
    verticalArrangement = Arrangement.spacedBy(8.dp),
) {
    items(apps, key = { it.id }) { app ->
        Column(
            Modifier.clip(MaterialTheme.shapes.large).clickable(role = Role.Button) { onApp(app) }.padding(8.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            AppIcon(app, url, isConnected, pictures)
            Text(
                app.name, style = MaterialTheme.typography.labelLarge, textAlign = TextAlign.Center,
                maxLines = 2, overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Composable
private fun AppIcon(app: BoatApp, url: String, isConnected: Boolean, pictures: ImageLoader, size: Dp = 64.dp) =
    Surface(Modifier.size(size), shape = if (size < 64.dp) MaterialTheme.shapes.small else MaterialTheme.shapes.large, color = MaterialTheme.colorScheme.surfaceContainer) {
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
