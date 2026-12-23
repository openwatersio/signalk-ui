package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement

/** The colors in use. */
enum class Look(val palette: Palette) {
    LIGHT(Palette.light),
    DARK(Palette.dark),
    NIGHT(Palette.night);

    companion object {
        /**
         * The colors to use when the boat decides. The display's own mode comes first, then day or night outside, then
         * what the device prefers. Night is dark, and the red that keeps night vision while underway.
         */
        fun of(conditions: Conditions, devicePrefersDark: Boolean): Look {
            // A chartplotter's display mode comes as a word, or with its backlight level as { mode, backlight }.
            val displayMode = conditions.displayMode["mode"] ?: conditions.displayMode
            val light = listOf(displayMode, conditions.mode).firstOrNull { it.string == "day" || it.string == "night" }
            return when (light.string) {
                "day" -> LIGHT
                "night" -> if (conditions.isUnderway) NIGHT else DARK
                else -> if (devicePrefersDark) DARK else LIGHT
            }
        }
    }
}

/** What the boat says about the light outside and whether it is moving. */
data class Conditions(
    val displayMode: JsonElement? = null,
    val mode: JsonElement? = null,
    val state: JsonElement? = null,
) {
    fun with(path: String, value: JsonElement) = when (path) {
        "environment.displayMode" -> copy(displayMode = value)
        "environment.mode" -> copy(mode = value)
        "navigation.state" -> copy(state = value)
        else -> this
    }

    fun apply(delta: Delta) =
        delta.updates.flatMap { it.values }.fold(this) { conditions, value -> conditions.with(value.path, value.value) }

    internal val isUnderway: Boolean
        get() {
            val state = state.string?.lowercase() ?: return false
            // Values the specification keeps for later or uses as an example say nothing about the boat.
            val saysNothing = state.startsWith("reserved") || state.startsWith("not defined")
            return !saysNothing && state !in setOf("anchored", "moored", "aground", "not-under-way")
        }

    companion object {
        /** The Signal K path behind each condition. */
        val PATHS = listOf("environment.displayMode", "environment.mode", "navigation.state")
    }
}
