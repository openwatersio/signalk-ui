package io.openwaters.signalk

import android.content.Context
import androidx.core.content.edit
import io.openwaters.signalk.core.Conditions
import io.openwaters.signalk.core.Look

/** The colors someone chose for this device. */
enum class Appearance(val label: String, private val look: Look?) {
    AUTOMATIC("Automatic", null),
    LIGHT("Light", Look.LIGHT),
    DARK("Dark", Look.DARK),
    NIGHT("Night", Look.NIGHT);

    fun look(conditions: Conditions, devicePrefersDark: Boolean) = look ?: Look.of(conditions, devicePrefersDark)

    companion object {
        private const val KEY = "appearance"
        private fun preferences(context: Context) = context.getSharedPreferences("device", Context.MODE_PRIVATE)

        fun saved(context: Context) =
            preferences(context).getString(KEY, null).let { name -> entries.find { it.name == name } } ?: AUTOMATIC

        fun save(context: Context, appearance: Appearance) =
            preferences(context).edit { putString(KEY, appearance.name) }
    }
}
