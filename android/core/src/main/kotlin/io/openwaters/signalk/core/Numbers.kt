package io.openwaters.signalk.core

import java.math.BigDecimal
import java.math.MathContext
import java.math.RoundingMode

/** A fixed number of decimals, as JavaScript's `toFixed` gives it. */
internal fun fixed(value: Double, decimals: Int): String {
    val size = BigDecimal(value).abs().setScale(decimals, RoundingMode.HALF_UP).toPlainString()
    return if (value < 0) "-$size" else size
}

/** Rounds to so many digits in all. */
internal fun significant(value: Double, digits: Int): Double =
    if (value.isFinite()) BigDecimal(value).round(MathContext(digits, RoundingMode.HALF_UP)).toDouble() else value

/** The shortest text that reads back as the same number, as JavaScript writes it: 3, 0.1, 1.5e-7. */
internal fun plain(value: Double): String {
    if (!value.isFinite()) return value.toString()
    if (value == 0.0) return "0"
    val number = BigDecimal(value.toString()).stripTrailingZeros()
    val digits = number.unscaledValue().abs().toString()
    // Where the decimal point goes, counted from the first digit.
    val point = digits.length - number.scale()
    if (point in -5..21) return number.toPlainString()
    val exponent = point - 1
    val rest = if (digits.length > 1) ".${digits.drop(1)}" else ""
    return "${if (value < 0) "-" else ""}${digits[0]}${rest}e${if (exponent < 0) "-" else "+"}${kotlin.math.abs(exponent)}"
}
