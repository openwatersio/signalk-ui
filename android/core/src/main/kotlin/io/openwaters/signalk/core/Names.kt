package io.openwaters.signalk.core

import java.text.Normalizer

private val WORD_START = Regex("([a-z0-9])([A-Z])")
private val ACCENTS = Regex("\\p{Mn}+")

/** The last part of a path, as words: navigation.speedOverGround is "Speed over ground". */
fun pathName(path: String): String =
    path.substringAfterLast('.').replace(WORD_START, "$1 $2").lowercase().replaceFirstChar { it.uppercase() }

/** Orders names as people expect: capitals and accents only break a tie. */
internal val nameOrder: Comparator<String> =
    compareBy<String> { ACCENTS.replace(Normalizer.normalize(it, Normalizer.Form.NFD), "").lowercase() }
        .thenDescending(naturalOrder())
