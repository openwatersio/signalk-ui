package io.openwaters.signalk.core

import java.util.Locale
import kotlin.math.PI

private val STATES = mapOf(
    "anchored" to "At anchor", "moored" to "Moored", "sailing" to "Sailing", "motoring" to "Motoring", "aground" to "Aground",
    "not-under-way" to "Not under way", "fishing" to "Fishing",
)
private val AT_REST = setOf("anchored", "moored", "aground", "not-under-way")

/** The values that [doing] takes. */
val DOING_PATHS = listOf("navigation.state", "navigation.speedOverGround", "navigation.courseOverGroundTrue")

/** What the boat is doing, in a few words, with its speed and course when it is moving. Nothing when it doesn't say. */
val BoatData.doing: String?
    get() {
        val said = items["navigation.state"]?.value.string?.lowercase(Locale.ROOT)
        val state = STATES[said]
        val speed = items["navigation.speedOverGround"]
        val course = items["navigation.courseOverGroundTrue"]
        // By what it says it is doing, or by its speed when it doesn't say.
        val isUnderway = if (state == null) (speed?.value.number ?: 0.0) > 0.5 else said !in AT_REST
        if (!isUnderway) return state
        return listOfNotNull(
            state ?: "Under way",
            speed?.value.number?.let { speed?.shown(it) ?: "${fixed(it * 1.943844, 1)} kn" },
            course?.value.number?.let { courseOf(it, course!!) },
        ).joinToString(" · ")
    }

private val DEGREES = Regex("""(\d+)((\.\d+)?°)""")

/** Its degrees are said with three digits, from 000 up to 359. */
private fun courseOf(value: Double, item: Item): String {
    val around = value.mod(2 * PI)
    val text = item.shown(around) ?: "${fixed(around * 180 / PI, 0)}°"
    val (whole, rest) = DEGREES.matchEntire(text)?.destructured ?: return text
    return (if (whole == "360") "0" else whole).padStart(3, '0') + rest
}

/** A number in the units chosen for the value, or nothing where none are. */
private fun Item.shown(value: Double): String? {
    val units = meta?.displayUnitsAt(path)?.takeIf { it.formula != null } ?: return null
    return Units.format(value, units, meta.units)
}
