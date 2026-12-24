package io.openwaters.signalk.core

import java.text.Normalizer

private val WORD_START = Regex("([a-z0-9])([A-Z])")
private val ACCENTS = Regex("\\p{Mn}+")

/** The last part of a path, as words: navigation.speedOverGround is "Speed over ground". */
fun pathName(path: String): String = wordsOf(path.substringAfterLast('.')).replaceFirstChar { it.uppercase() }

private fun wordsOf(part: String) = part.replace(WORD_START, "$1 $2").lowercase()

/** Words a path puts after its noun and people say before it: speedApparent is "apparent speed". */
private val QUALIFIERS = setOf("apparent", "true", "magnetic", "compass")

/** Parts of a path that only hold other values, and say nothing a name needs. */
private val HOLDERS = setOf("calcValues")

/** What a battery's capacity holds that is named well enough alone: "House state of charge". */
private val OF_CAPACITY = setOf("stateOfCharge", "stateOfHealth", "timeRemaining")

/**
 * A value's name as someone would say it, made from its path: electrical.batteries.house.voltage is "House voltage". The
 * path's order is kept but for a qualifier, which goes first, so a path this has never seen still reads well.
 */
internal fun spokenName(path: String): String {
    val parts = path.split('.')
    if (parts.size == 1) return pathName(path)
    // The group is a heading elsewhere. A battery with a name of its own is known by it, where a numbered one, or any
    // other kind of device, needs its kind said: "Batteries 0 voltage", "Chargers house voltage".
    val isNamedBattery = parts.size > 3 && parts[0] == "electrical" && parts[1] == "batteries" && parts[2].firstOrNull() !in '0'..'9'
    val between = parts.dropLast(1).drop(if (isNamedBattery) 2 else 1)
        .filter { it !in HOLDERS && !(it == "capacity" && parts.last() in OF_CAPACITY) }
    val (first, rest) = wordsOf(parts.last()).split(' ').partition { it in QUALIFIERS }
    val all = first + between.flatMap { wordsOf(it).split(' ') } + rest
    // A leaf often starts with the word above it, as in depth.depthBelowKeel.
    return all.filterIndexed { index, word -> word != all.getOrNull(index - 1) }.joinToString(" ").replaceFirstChar { it.uppercase() }
}

/**
 * A value's name within its level. One with a qualifier reads as speech only with its noun, so environment.wind.speedApparent
 * is "Apparent wind speed" here too. Deeper down that would repeat the whole way there, and it is "True bearing".
 */
internal fun spokenLeafName(path: String): String {
    val parts = path.split('.')
    if (wordsOf(parts.last()).split(' ').none { it in QUALIFIERS }) return pathName(path)
    return spokenName(if (parts.size > 3) "${parts.first()}.${parts.last()}" else path)
}

/** Orders names as people expect: capitals and accents only break a tie. */
internal val nameOrder: Comparator<String> =
    compareBy<String> { ACCENTS.replace(Normalizer.normalize(it, Normalizer.Form.NFD), "").lowercase() }
        .thenDescending(naturalOrder())
