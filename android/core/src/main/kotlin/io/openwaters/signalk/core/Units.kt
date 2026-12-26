package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlin.math.abs
import kotlin.math.exp
import kotlin.math.floor
import kotlin.math.ln
import kotlin.math.log10
import kotlin.math.pow

/** How the server says a value should be shown, from its unit preferences. The value itself is always in SI units. */
data class DisplayUnits(
    val formula: String? = null,
    val symbol: String? = null,
    /** Such as "0.0" for one decimal place. */
    val displayFormat: String? = null,
    val targetUnit: String? = null,
    /**
     * Whether someone chose this number of decimals. The server's own presets
     * show every angle with one, so that counts only when it is stored for the value, or the server can't say.
     */
    val isFormatChosen: Boolean = displayFormat != null,
) {
    companion object {
        fun from(json: JsonElement): DisplayUnits {
            val format = json["displayFormat"].string
            val stored = json["override"]?.takeUnless { it is JsonNull }
            return DisplayUnits(
                json["formula"].string, json["symbol"].string, format, json["targetUnit"].string,
                isFormatChosen = format != null && (format !in setOf("0.0", ".0") || stored == null || stored["displayFormat"] != null),
            )
        }
    }
}

object Units {
    private val DURATION = Regex("""formatDuration(\w+)\(\s*value\s*\)""")
    private val DECIMALS = Regex("""\.(0+)""")

    /** Converts an SI value for display, or gives nothing when the formula can't be used. */
    fun convert(value: Double, formula: String): Double? =
        Formula.parse(formula)?.run(value)?.takeIf { it.isFinite() }

    /** A number in the units the server's preferences ask for, or in SI units when they can't be used. */
    fun format(value: Double, display: DisplayUnits? = null, units: String? = null, decimals: Int? = null): String {
        val (text, unit) = partsOf(value, display, units, decimals)
        return withUnit(unit, text)
    }

    /** The same, with the unit apart from the number. A duration says its own. */
    internal fun partsOf(value: Double, display: DisplayUnits?, units: String?, decimals: Int? = null): Pair<String, String?> {
        val formula = display?.formula
        if (formula != null) {
            DURATION.matchEntire(formula)?.let { duration(value, it.groupValues[1]) }?.let { return it to null }
            convert(value, formula)?.let {
                return fixed(it, decimals ?: decimalsIn(display.displayFormat) ?: defaultDecimals(it)) to display.symbol
            }
        }
        return (if (decimals != null) fixed(value, decimals) else plain(significant(value, 6))) to units
    }

    /** Whether a unit belongs against the number, where a longer one stands apart. */
    internal fun isSign(unit: String) = unit in setOf("°", "deg", "%")

    private const val LONGEST_DURATION = 1e12

    /** Seconds as the server's duration formats show them, or nothing when there are too many to be a duration. */
    fun duration(seconds: Double, style: String): String? {
        val size = abs(seconds)
        if (!(size < LONGEST_DURATION)) return null
        var rest = floor(size).toLong()
        var thousandths = Math.round(size % 1 * 1000)
        if (thousandths == 1000L && style.endsWith("Millis")) {
            rest += 1
            thousandths = 0
        }
        val millis = "." + thousandths.toString().padStart(3, '0')
        val d = rest / 86400
        val h = rest % 86400 / 3600
        val m = rest % 3600 / 60
        val s = rest % 60
        fun two(number: Long) = number.toString().padStart(2, '0')
        val text = when (style) {
            "DHMS" -> "${d}d ${two(h)}:${two(m)}:${two(s)}"
            "MS" -> "${two(rest / 60)}:${two(s)}"
            "MSMillis" -> "${two(rest / 60)}:${two(s)}$millis"
            "HMSMillis" -> "${two(rest / 3600)}:${two(m)}:${two(s)}$millis"
            "Verbose" -> listOf(d to "d", h to "h", m to "min").filter { it.first > 0 }
                .joinToString("") { "${it.first} ${it.second} " } + "$s s"
            "Compact" -> when {
                d > 0 -> "${d}d ${h}h"
                h > 0 -> "${h}h ${m}m"
                m > 0 -> "${m}m ${s}s"
                else -> "${s}s"
            }
            else -> "${two(rest / 3600)}:${two(m)}:${two(s)}"
        }
        return if (seconds < 0) "-$text" else text
    }

    /** An imported preset can hold anything as its format. */
    private const val MOST_DECIMALS = 100

    private fun decimalsIn(format: String?): Int? =
        if (format.isNullOrEmpty()) null else (DECIMALS.find(format)?.groupValues?.get(1)?.length ?: 0).coerceAtMost(MOST_DECIMALS)

    private fun defaultDecimals(value: Double) = if (abs(value) >= 100) 0 else if (abs(value) >= 10) 1 else 2

    internal fun withUnit(unit: String?, text: String) = when (unit) {
        null, "" -> text
        "°", "deg" -> "$text°"
        "%" -> "$text%"
        else -> "$text $unit"
    }
}

/**
 * A formula the way the server allows them: numbers, `value`, + - * / ^, brackets, and exp, log and log10. Anything else
 * is refused rather than run, because preferences can hold formulas anyone with access wrote.
 */
internal fun interface Formula {
    fun run(value: Double): Double

    companion object {
        private const val MAX_LENGTH = 256
        private val TOKEN = Regex(
            """[0-9]+\.?[0-9]*(?:[eE][+\-]?[0-9]+)?|\.[0-9]+(?:[eE][+\-]?[0-9]+)?|[A-Za-z_][A-Za-z0-9_]*|\S""",
        )
        private val FUNCTIONS = mapOf<String, (Double) -> Double>("exp" to ::exp, "log" to ::ln, "log10" to ::log10)

        fun parse(text: String): Formula? {
            if (text.length > MAX_LENGTH) return null
            val reader = Reader(TOKEN.findAll(text).map { it.value }.toList())
            return try {
                reader.sum().takeIf { reader.isDone }
            } catch (_: Refused) {
                null
            }
        }
    }

    private class Refused : Exception()

    /** Lowest to highest: + -, then * /, then a sign, then ^ from right to left, then single things. */
    private class Reader(private val tokens: List<String>) {
        private var at = 0
        val isDone get() = at == tokens.size

        private fun take(vararg options: String): String? =
            tokens.getOrNull(at)?.takeIf { it in options }?.also { at++ }

        fun sum(): Formula {
            var left = product()
            while (true) {
                val sign = take("+", "-") ?: return left
                val (a, b) = left to product()
                left = if (sign == "+") Formula { a.run(it) + b.run(it) } else Formula { a.run(it) - b.run(it) }
            }
        }

        private fun product(): Formula {
            var left = signed()
            while (true) {
                val sign = take("*", "/") ?: return left
                val (a, b) = left to signed()
                left = if (sign == "*") Formula { a.run(it) * b.run(it) } else Formula { a.run(it) / b.run(it) }
            }
        }

        private fun signed(): Formula {
            if (take("-") != null) return signed().let { inner -> Formula { -inner.run(it) } }
            take("+")
            return power()
        }

        private fun power(): Formula {
            val base = single()
            if (take("^") == null) return base
            val exponent = signed()
            return Formula { base.run(it).pow(exponent.run(it)) }
        }

        private fun bracketed(): Formula {
            take("(") ?: throw Refused()
            return sum().also { take(")") ?: throw Refused() }
        }

        private fun single(): Formula {
            val token = tokens.getOrNull(at) ?: throw Refused()
            if (token == "(") return bracketed()
            at++
            if (token == "value") return Formula { it }
            FUNCTIONS[token]?.let { function -> return bracketed().let { inner -> Formula { function(inner.run(it)) } } }
            if (token[0] !in '0'..'9' && token[0] != '.') throw Refused()
            val number = token.toDoubleOrNull() ?: throw Refused()
            return Formula { number }
        }
    }
}
