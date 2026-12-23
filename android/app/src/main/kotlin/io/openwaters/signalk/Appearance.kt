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

    /**
     * @param conditions what the open boat says, or null while there is no telling.
     * @param last what Automatic chose last, so opening the app at night stays dark until the boat answers.
     */
    fun look(conditions: Conditions?, last: Look?, devicePrefersDark: Boolean) =
        look ?: conditions?.let { Look.of(it, devicePrefersDark) } ?: last ?: Look.of(Conditions(), devicePrefersDark)

    companion object {
        private const val KEY = "appearance"
        private const val LAST = "automatic"
        private fun preferences(context: Context) = context.getSharedPreferences("device", Context.MODE_PRIVATE)

        fun saved(context: Context) =
            preferences(context).getString(KEY, null).let { name -> entries.find { it.name == name } } ?: AUTOMATIC

        fun save(context: Context, appearance: Appearance) =
            preferences(context).edit { putString(KEY, appearance.name) }

        fun last(context: Context) = preferences(context).getString(LAST, null).let { name -> Look.entries.find { it.name == name } }

        fun saveLast(context: Context, look: Look) = preferences(context).edit { putString(LAST, look.name) }
    }
}
