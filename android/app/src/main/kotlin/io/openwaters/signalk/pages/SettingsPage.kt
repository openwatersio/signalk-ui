package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalUriHandler
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.Appearance
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.RowIcon
import io.openwaters.signalk.Screen
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.deviceName
import io.openwaters.signalk.group
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.single

/** The boat that is open and who is signed in to it, then how this device behaves. */
@Composable
fun SettingsPage(session: Session, alerts: Alerts, appearance: Appearance, onOpen: (Screen) -> Unit) {
    val saved by session.saved.collectAsStateWithLifecycle()
    val state by session.state.collectAsStateWithLifecycle()
    val isAlerting by alerts.state.collectAsStateWithLifecycle()
    val browser = LocalUriHandler.current
    val device = LocalConfiguration.current.deviceName
    ListPage("Settings") {
        group(listOf(Screen.Boat, Screen.Servers)) { screen, index ->
            if (screen == Screen.Boat) Row(saved.name, index, 2, { onOpen(screen) }, R.drawable.ic_design, line = { Text(SignIn(saved, state).who) })
            else Row("Boats", index, 2, { onOpen(screen) }, R.drawable.ic_providers)
        }
        group(listOf(Screen.Appearance, Screen.Alerts), title = "This $device") { screen, index ->
            if (screen == Screen.Appearance) Row("Appearance", index, 2, { onOpen(screen) }, R.drawable.ic_appearance, line = { Text(appearance.label) })
            else Row("Alerts", index, 2, { onOpen(screen) }, R.drawable.ic_alerts, line = { Text(if (isAlerting) "On" else "Off") })
        }
        single {
            Row(
                "Privacy policy", end = { RowIcon(R.drawable.ic_external, "Opens in the browser") },
                // A device without a browser has nowhere to open it.
                onClick = { try { browser.openUri(PRIVACY_POLICY) } catch (_: IllegalArgumentException) {} },
            )
        }
    }
}

private const val PRIVACY_POLICY = "https://github.com/openwatersio/signalk-ui/blob/main/PRIVACY.md"

@Composable
fun AppearancePage(appearance: Appearance, onAppearance: (Appearance) -> Unit, onBack: () -> Unit) = ListPage("Appearance", onBack) {
    single(footer = "Automatic follows the boat, then this device.") {
        Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap)) {
            Appearance.entries.forEachIndexed { index, option ->
                Row(
                    option.label, index, Appearance.entries.size, { onAppearance(option) },
                    end = { RadioButton(option == appearance, onClick = null) }, isSelected = option == appearance,
                )
            }
        }
    }
}
