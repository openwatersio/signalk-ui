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
    /** The values whose usual range runs either side of zero, from src/data/metadata.json. A `*` stands for one part of a path. */
    private val SIDED = listOf(
        "environment.wind.angleApparent", "environment.wind.angleTrueGround", "environment.wind.angleTrueWater", "design.keel.angle",
        "navigation.attitude.roll", "propulsion.*.drive.thrustAngle", "steering.autopilot.target.windAngleApparent",
        "steering.autopilot.target.windAngleTrue", "steering.rudderAngle", "steering.rudderAngleTarget",
    ).map { it.split('.') }

    /** For an angle that Signal K has no preferred unit for. */
    val DEGREES = DisplayUnits("value * 180 / 3.141592653589793", "°", "0")

    /** Whether an angle is to one side of the boat or the other, which its range says by running either side of zero. */
    fun hasSides(meta: Meta?, path: String): Boolean {
        if (meta?.units != "rad") return false
        val parts = path.split('.')
        val isUsual = SIDED.any { it.size == parts.size && it.zip(parts).all { (known, part) -> known == "*" || known == part } }
        val range = meta.fields["displayScale"]
        return (range["lower"].number ?: if (isUsual) -1.0 else 0.0) < 0 && (range["upper"].number ?: if (isUsual) 1.0 else 0.0) > 0
    }

    /**
     * An angle as its size and its side. One decimal is what Signal K uses for all angles, bearings too, and reads as whole
     * degrees here. Any other number of decimals is one somebody chose.
     */
    fun part(value: Double, display: DisplayUnits?): ValuePart {
        val chosen = display?.takeIf { it.formula != null && Units.convert(value, it.formula) != null } ?: DEGREES
        val isUsual = chosen.symbol in setOf("°", "deg") && (chosen.displayFormat ?: "0.0") in setOf("0.0", ".0")
        val units = if (isUsual) chosen.copy(displayFormat = "0") else chosen
        fun read(angle: Double) = Units.format(angle, units, "rad")
        // Some devices report 350° for 10° to port.
        val angle = if (abs(value) > PI) atan2(sin(value), cos(value)) else value
        val text = read(abs(angle))
        val side = if (text == read(0.0) || text == read(PI)) null else if (angle < 0) Side.PORT else Side.STARBOARD
        return ValuePart(text = text, side = side, isSided = true)
    }
}
