package io.openwaters.signalk.alerts

import android.Manifest
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import io.openwaters.signalk.SignalKApp
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** Alerts on this phone while the app is closed: whether someone turned them on, and whether Android lets them through. */
class Alerts(private val context: Context, private val onChange: () -> Unit) {
    private val preferences = context.getSharedPreferences("alerts", Context.MODE_PRIVATE)
    private val _state = MutableStateFlow(preferences.getBoolean("on", false))
    val state: StateFlow<Boolean> = _state.asStateFlow()
    val isOn get() = state.value

    /** Whether Android shows this app's notifications at all. */
    val isAllowed: Boolean
        get() = context.getSystemService(NotificationManager::class.java).areNotificationsEnabled() &&
            (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED)

    fun turn(on: Boolean) {
        preferences.edit { putBoolean("on", on) }
        _state.value = on
        onChange()
        if (on) keepRunning() else context.stopService(AlertService.intent(context))
    }

    /** Starts listening when it should be and isn't. Android allows this while the app shows, and as the phone starts. */
    fun keepRunning() {
        if (isOn) ContextCompat.startForegroundService(context, AlertService.intent(context))
    }

    /** Sounds an alarm in a while, so the phone can be locked first. */
    fun sendTest() {
        ContextCompat.startForegroundService(context, AlertService.intent(context).setAction(AlertService.TEST))
    }
}

/** Listens again after the phone restarts or the app is updated. */
class StartAlerts : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED && intent.action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        (context.applicationContext as SignalKApp).alerts.turn(on = (context.applicationContext as SignalKApp).alerts.isOn)
    }
}
