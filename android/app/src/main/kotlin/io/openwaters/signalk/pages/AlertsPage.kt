package io.openwaters.signalk.pages

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.getSystemService
import androidx.core.net.toUri
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.NotAllowed
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.alerts.AlertLevel
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.deviceName
import io.openwaters.signalk.group
import io.openwaters.signalk.single
import kotlinx.coroutines.launch

/** Something about this phone that keeps an alarm from being heard, and the setting that changes it. */
private class Obstacle(val title: String, val line: String, val setting: Intent)

/** Alarms from the boats while the phone is locked. */
@Composable
fun AlertsPage(alerts: Alerts, onBack: () -> Unit) {
    val context = LocalContext.current
    val device = LocalConfiguration.current.deviceName
    val isOn by alerts.state.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    var obstacles by remember { mutableStateOf(emptyList<Obstacle>()) }
    var isRefused by rememberSaveable { mutableStateOf(false) }
    // Whoever left to change a setting comes back to see whether it helped.
    LifecycleResumeEffect(isOn) {
        obstacles = obstacles(context, alerts)
        if (alerts.isAllowed) isRefused = false
        onPauseOrDispose {}
    }
    val launcher = rememberLauncherForActivityResult(RequestPermission()) { isAllowed ->
        isRefused = !isAllowed
        if (isAllowed) alerts.turn(on = true)
    }
    fun turn(on: Boolean) {
        if (on && !alerts.isAllowed && Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) launcher.launch(Manifest.permission.POST_NOTIFICATIONS)
        else alerts.turn(on)
    }
    ListPage("Alerts on this $device", onBack, snackbar) {
        single(
            footer = "The $device stays connected to your boats while it’s locked, and sounds an alarm when one of them does. It uses more battery.",
        ) {
            Row("Alerts", onClick = { turn(!isOn) }, line = { Text(if (isOn) "On" else "Off") }, end = { Switch(isOn, onCheckedChange = null) })
        }
        if (isRefused) single { NotAllowed("Android shows no notifications from this app, so it can’t sound an alarm.", notificationSettings(context)) }
        if (isOn) {
            group(obstacles, title = "What can get in the way") { obstacle, index ->
                Row(
                    obstacle.title, index, obstacles.size, { context.startActivity(obstacle.setting) }, R.drawable.ic_warning,
                    line = { Text(obstacle.line) },
                )
            }
            single(footer = "Lock the $device right after. The alarm comes in 10 seconds.") {
                Row("Send a test", icon = R.drawable.ic_alerts, onClick = {
                    alerts.sendTest()
                    scope.launch { snackbar.showSnackbar("Lock the $device now") }
                })
            }
        }
        single(title = "Never your only alarm") {
            Row("A $device can miss one", line = {
                Text(
                    "Its battery runs out, its Wi-Fi drops, or Android stops the app. Keep an alarm on board that doesn’t need this $device.",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            })
        }
    }
}

private fun obstacles(context: Context, alerts: Alerts) = buildList {
    val manager = context.getSystemService<NotificationManager>()!!
    if (!alerts.isAllowed)
        add(Obstacle("Notifications are off", "Android shows none from this app.", notificationSettings(context)))
    for (level in AlertLevel.entries.filter { it.isAlarm }) {
        val channel = manager.getNotificationChannel(level.channel) ?: continue
        if (channel.importance < NotificationManager.IMPORTANCE_DEFAULT || channel.sound == null) add(
            Obstacle(
                "“${level.label}” makes no sound", "${level.description}. It was turned off in Android’s settings.",
                Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
                    .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName).putExtra(Settings.EXTRA_CHANNEL_ID, level.channel),
            ),
        )
    }
    if (context.getSystemService<AudioManager>()!!.getStreamVolume(AudioManager.STREAM_ALARM) == 0)
        add(Obstacle("The alarm volume is off", "Alarms use the volume of the alarm clock.", Intent(Settings.ACTION_SOUND_SETTINGS)))
    if (manager.currentInterruptionFilter == NotificationManager.INTERRUPTION_FILTER_NONE)
        add(Obstacle("Do Not Disturb silences alarms", "It’s set to total silence.", Intent(Settings.ACTION_SOUND_SETTINGS)))
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE && !manager.canUseFullScreenIntent()) add(
        Obstacle(
            "Emergencies can’t take over the screen", "They still sound, and show as a notification.",
            Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, "package:${context.packageName}".toUri()),
        ),
    )
}

private fun notificationSettings(context: Context) =
    Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
