package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.ExpandedFullScreenSearchBar
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SearchBarDefaults
import androidx.compose.material3.SearchBarState
import androidx.compose.material3.SearchBarValue
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat
import io.openwaters.signalk.BackButton
import io.openwaters.signalk.MenuPlace
import io.openwaters.signalk.Message
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.core.BoatApp
import io.openwaters.signalk.group
import kotlinx.coroutines.launch

/** Every app on the boat, since Home can leave some out. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FindApp(state: SearchBarState, apps: List<BoatApp>, dashboards: List<MenuPlace>, onApp: (BoatApp) -> Unit, icon: @Composable (BoatApp) -> Unit) {
    val scope = rememberCoroutineScope()
    val search = rememberTextFieldState()
    val close: () -> Unit = { scope.launch { state.animateToCollapsed() } }
    // The next search starts with every app again.
    LaunchedEffect(state.currentValue) { if (state.currentValue == SearchBarValue.Collapsed) search.clearText() }
    val found = remember(apps, search.text) { BoatApp.matching(apps, search.text.toString()) }
    val foundDashboards = dashboards.filter { BoatApp.isMatch(it.label, search.text.toString()) }
    fun open(app: BoatApp) {
        close()
        onApp(app)
    }
    ExpandedFullScreenSearchBar(
        state,
        inputField = {
            SearchBarDefaults.InputField(
                search, state, onSearch = {
                    val only = (foundDashboards + found).singleOrNull()
                    if (only is BoatApp) open(only) else if (only is MenuPlace) run { close(); only.go() }
                },
                placeholder = { Text(if (dashboards.isEmpty()) FIND_AN_APP else "Search") },
                leadingIcon = { BackButton(close) },
                trailingIcon = if (search.text.isEmpty()) null else {
                    { IconButton({ search.clearText() }) { Icon(painterResource(R.drawable.ic_close), "Clear") } }
                },
            )
        },
    ) {
        val view = LocalView.current
        val isLight = MaterialTheme.colorScheme.surface.luminance() > 0.5f
        // It opens in a window of its own, which goes by the device's colors and not the app's.
        SideEffect {
            val window = (view.parent as? DialogWindowProvider)?.window ?: return@SideEffect
            WindowCompat.getInsetsController(window, view).isAppearanceLightStatusBars = isLight
        }
        if (found.isEmpty() && foundDashboards.isEmpty()) Message("Nothing matches", "Try part of the app’s name.")
        else LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(
                start = 16.dp, end = 16.dp, bottom = WindowInsets.safeDrawing.asPaddingValues().calculateBottomPadding() + 24.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
        ) {
            group(foundDashboards, "Dashboards", key = { it.key }) { place, index ->
                Row(place.label, index, foundDashboards.size, { close(); place.go() }, icon = place.icon)
            }
            group(found, "Apps".takeIf { dashboards.isNotEmpty() }, key = { it.id }) { app, index -> Row(app.name, index, found.size, { open(app) }, leading = { icon(app) }) }
        }
    }
}

const val FIND_AN_APP = "Find an app"
