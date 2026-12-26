package io.openwaters.signalk.core

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin

/** The side of the boat an angle from the bow or the centerline is on. Negative is to port. */
enum class Side { PORT, STARBOARD }

/** A value in words, or one part of a value that has several. */
data class ValuePart(
    val name: String? = null,
    val text: String,
    val side: Side? = null,
    /** Whether it can be on a side, though dead ahead and dead astern are on neither. */
    val isSided: Boolean = false,
)

internal object Angles {
    /** For an angle that Signal K has no preferred unit for. */
    val DEGREES = DisplayUnits("value * 180 / 3.141592653589793", "°", "0")

    /** Whether an angle is to one side of the boat or the other, which its range says by running either side of zero. */
    fun hasSides(meta: Meta?, path: String): Boolean {
        if (meta?.units != "rad") return false
        val known = Defaults.at(path)
        val range = meta.fields["displayScale"]
        return (range["lower"].number ?: known?.lower ?: 0.0) < 0 && (range["upper"].number ?: known?.upper ?: 0.0) > 0
    }

    /**
     * An angle as its size and its side, in whole degrees unless [decimals] or someone's preferences say another number of them.
     */
    fun part(value: Double, display: DisplayUnits?, decimals: Int? = null): ValuePart {
        val chosen = display?.takeIf { it.formula != null && Units.convert(value, it.formula) != null } ?: DEGREES
        val isUsual = chosen.symbol in setOf("°", "deg") && !chosen.isFormatChosen
        val units = if (isUsual) chosen.copy(displayFormat = "0") else chosen
        fun read(angle: Double) = Units.format(angle, units, "rad", decimals)
        // Some devices report 350° for 10° to port.
        val angle = if (abs(value) > PI) atan2(sin(value), cos(value)) else value
        val text = read(abs(angle))
        val side = if (text == read(0.0) || text == read(PI)) null else if (angle < 0) Side.PORT else Side.STARBOARD
        return ValuePart(text = text, side = side, isSided = true)
    }
}
