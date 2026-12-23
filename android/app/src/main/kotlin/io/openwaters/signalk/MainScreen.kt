package io.openwaters.signalk

import androidx.annotation.DrawableRes
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LargeTopAppBar
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.adaptive.navigationsuite.NavigationSuiteScaffold
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

private enum class Place(val label: String, @param:DrawableRes val icon: Int) {
    HOME("Home", R.drawable.ic_home),
    DATA("Data", R.drawable.ic_data),
    NOTIFICATIONS("Notifications", R.drawable.ic_notifications),
    ACCOUNT("Account", R.drawable.ic_account),
}

/** The main menu and the place it has open: a bar at the bottom of a phone, a rail beside a tablet. */
@Composable
fun MainScreen(appearance: Appearance, onAppearance: (Appearance) -> Unit) {
    var place by rememberSaveable { mutableStateOf(Place.HOME) }
    NavigationSuiteScaffold(
        navigationSuiteItems = {
            for (item in Place.entries) item(
                selected = item == place,
                onClick = { place = item },
                icon = { Icon(painterResource(item.icon), contentDescription = null) },
                label = { Text(item.label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
            )
        },
    ) {
        Page(place.label) { inside ->
            if (place == Place.ACCOUNT) {
                Column(inside.verticalScroll(rememberScrollState())) { AppearanceSetting(appearance, onAppearance) }
            } else {
                NoServer(inside)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Page(title: String, content: @Composable (Modifier) -> Unit) {
    val scroll = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    Scaffold(
        modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
        topBar = { LargeTopAppBar(title = { Text(title) }, scrollBehavior = scroll) },
    ) { padding ->
        content(Modifier.padding(padding).fillMaxSize())
    }
}

@Composable
private fun NoServer(modifier: Modifier) = Column(
    modifier.padding(32.dp).wrapContentSize(Alignment.Center),
    horizontalAlignment = Alignment.CenterHorizontally,
) {
    Text("No server yet", style = MaterialTheme.typography.titleLarge)
    Text(
        "This version can’t connect to Signal K.",
        Modifier.padding(top = 8.dp),
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        textAlign = TextAlign.Center,
    )
}

@Composable
private fun AppearanceSetting(appearance: Appearance, onAppearance: (Appearance) -> Unit) {
    Text(
        "Appearance",
        Modifier.padding(start = 32.dp, end = 32.dp, top = 8.dp, bottom = 8.dp),
        color = MaterialTheme.colorScheme.primary,
        style = MaterialTheme.typography.titleSmall,
    )
    Card(
        Modifier.padding(horizontal = 16.dp).selectableGroup(),
        colors = CardDefaults.cardColors(MaterialTheme.colorScheme.surfaceContainer),
    ) {
        Appearance.entries.forEachIndexed { index, option ->
            if (index > 0) HorizontalDivider(Modifier.padding(start = 16.dp))
            ListItem(
                modifier = Modifier.selectable(option == appearance, role = Role.RadioButton) { onAppearance(option) },
                trailingContent = { RadioButton(option == appearance, onClick = null) },
                colors = ListItemDefaults.colors(containerColor = Color.Transparent),
            ) { Text(option.label) }
        }
    }
}
