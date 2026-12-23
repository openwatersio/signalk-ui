package io.openwaters.signalk

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import io.openwaters.signalk.core.Conditions
import io.openwaters.signalk.core.Look

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            var appearance by remember { mutableStateOf(Appearance.saved(this)) }
            val look = appearance.look(Conditions(), isSystemInDarkTheme())
            LaunchedEffect(look) {
                val bars = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT) { look != Look.LIGHT }
                enableEdgeToEdge(bars, bars)
            }
            SignalKTheme(look) {
                MainScreen(appearance) {
                    appearance = it
                    Appearance.save(this, it)
                }
            }
        }
    }
}
