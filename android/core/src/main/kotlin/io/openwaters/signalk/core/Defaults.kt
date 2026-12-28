package io.openwaters.signalk.core

/** What we say about a value where Signal K says nothing. The table is in MetaDefaults.kt. */
internal class Defaults(
    /** The range a gauge shows, in the units the value is stored in. */
    val lower: Double? = null,
    val upper: Double? = null,
    /** Where zero is on a dial, when it isn't at the top. */
    val zero: String? = null,
    /** The unit that [displayFormat] is for. */
    val targetUnit: String? = null,
    val displayFormat: String? = null,
) {
    companion object {
        private val WILD = metaDefaults.filterKeys { '*' in it }.map { (path, known) -> path.split('.') to known }

        fun at(path: String): Defaults? = metaDefaults[path] ?: path.split('.').let { parts ->
            WILD.find { (known, _) -> known.size == parts.size && known.zip(parts).all { (a, b) -> a == "*" || a == b } }?.second
        }
    }
}

/** How to show the value at a path. A default number of decimals is for one unit, and only for a value whose decimals nobody chose. */
internal fun DisplayUnits.withDefaultAt(path: String): DisplayUnits {
    val known = Defaults.at(path)
    return if (isFormatChosen || known?.displayFormat == null || known.targetUnit != targetUnit) this
    else copy(displayFormat = known.displayFormat)
}

internal fun Meta.displayUnitsAt(path: String) = displayUnits?.withDefaultAt(path)
