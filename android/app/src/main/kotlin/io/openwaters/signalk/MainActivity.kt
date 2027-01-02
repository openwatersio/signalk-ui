package io.openwaters.signalk

import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.net.Uri
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.core.Conditions
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.server.Servers
import kotlinx.coroutines.flow.MutableStateFlow

class MainActivity : ComponentActivity() {
    /** What someone touched outside the app: a boat's alerts, or one of them. */
    private data class Asked(val server: String, val key: String?)
    private val asked = MutableStateFlow<Asked?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val app = application as SignalKApp
        // Coming back to the app isn't touching the notification again.
        if (savedInstanceState == null) asked.value = askedBy(intent)
        // Android goes back to the first style it was given when the phone is turned right around, so that one follows the look.
        var isDark = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
        val bars = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT) { isDark }
        enableEdgeToEdge(bars, bars)
        setContent {
            var appearance by remember { mutableStateOf(Appearance.saved(this)) }
            val look = look(app.servers, appearance)
            var isOnPhoto by remember { mutableStateOf(false) }
            LaunchedEffect(look, isOnPhoto) {
                isDark = look != Look.LIGHT || isOnPhoto
                enableEdgeToEdge(bars, bars)
            }
            val navigator = rememberNavigator()
            val touched by asked.collectAsStateWithLifecycle()
            LaunchedEffect(touched) {
                val session = app.servers.all.value.find { it.id == touched?.server } ?: return@LaunchedEffect
                app.servers.open(session)
                navigator.showNotifications(session.id, touched?.key)
                asked.value = null
            }
            SignalKTheme(look) {
                MainScreen(app.servers, app.alerts, navigator, appearance, onPhoto = { isOnPhoto = it }) {
                    appearance = it
                    Appearance.save(this, it)
                }
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        asked.value = askedBy(intent)
    }

    private fun askedBy(intent: Intent) = intent.getStringExtra(SERVER)?.let { Asked(it, intent.getStringExtra(KEY)) }

    companion object {
        private const val SERVER = "server"
        private const val KEY = "key"

        /** Opens one boat's Notifications, or the page of the one with a key. */
        fun notificationsOf(context: Context, serverId: String, key: String? = null): Intent = Intent(context, MainActivity::class.java)
            // Android tells intents apart by their data and not by their extras.
            .setData(Uri.fromParts("notifications", serverId, key)).putExtra(SERVER, serverId).putExtra(KEY, key)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }
}

/** The colors to use, which with Automatic follow the open boat. */
@Composable
private fun MainActivity.look(servers: Servers, appearance: Appearance): Look {
    val open by servers.open.collectAsStateWithLifecycle()
    val state = open?.state?.collectAsStateWithLifecycle()?.value
    var last by remember { mutableStateOf(Appearance.last(this)) }
    val conditions = if (open == null) Conditions() else state?.conditions
    val look = appearance.look(conditions, last, isSystemInDarkTheme())
    LaunchedEffect(look, conditions) {
        if (appearance != Appearance.AUTOMATIC || conditions == null || look == last) return@LaunchedEffect
        last = look
        Appearance.saveLast(this@look, look)
    }
    return look
}
