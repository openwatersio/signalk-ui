package io.openwaters.signalk.core

import java.text.Normalizer

/** What can be searched in one thing, from what counts most to what counts least. */
class SearchText(
    val name: String,
    val line: String? = null,
    val other: String? = null,
    val id: String? = null,
    /** Where it is, such as the page a setting is on. It helps narrow a search, but isn't enough to be found by. */
    val context: String? = null,
)

/**
 * Finds things by their words, as the web's src/lib/search.ts does. Every word has to match, in any order. One wrong letter
 * is forgiven when nothing matches exactly. The best matches come first, and equal ones stay in the order given.
 */
class TextSearch<T>(private val items: List<T>, textOf: (T) -> SearchText, private val boost: (T) -> Double = { 0.0 }) {
    private class Indexed(text: SearchText) {
        val name = words(text.name)
        /** Joined so that "nodered" and "node red" find the same thing. */
        val joined = name.joinToString("")
        val line = words(text.line)
        val other = words(text.other)
        val id = words(text.id).joinToString("")
        val context = words(text.context)
    }

    private val indexed = items.map { it to Indexed(textOf(it)) }

    fun find(query: String): List<T> {
        val wanted = words(query)
        if (wanted.isEmpty()) return items
        fun run(typos: Boolean) = indexed.mapNotNull { (item, text) ->
            val scores = wanted.map { matchWord(text, it, typos) }
            if (0.0 in scores || scores.max() <= CONTEXT_SCORE) null else item to scores.sum() / wanted.size + boost(item)
        }.sortedByDescending { it.second }.map { it.first }
        return run(typos = false).ifEmpty { run(typos = true) }
    }

    private companion object {
        const val CONTEXT_SCORE = 0.5

        private val MARKS = Regex("\\p{M}")
        private val BETWEEN = Regex("[^\\p{L}\\p{N}]+")

        fun words(text: String?) =
            Normalizer.normalize(text.orEmpty(), Normalizer.Form.NFD).replace(MARKS, "").lowercase().split(BETWEEN).filter { it.isNotEmpty() }

        /** True when the words differ by one added, missing, wrong or swapped letter. */
        fun oneTypo(a: String, b: String): Boolean {
            if (kotlin.math.abs(a.length - b.length) > 1) return false
            var i = 0
            while (i < a.length && a.getOrNull(i) == b.getOrNull(i)) i++
            val x = a.drop(i)
            val y = b.drop(i)
            return x.drop(1) == y.drop(1) || x.drop(1) == y || x == y.drop(1) ||
                (x.getOrNull(0) == y.getOrNull(1) && x.getOrNull(1) == y.getOrNull(0) && x.drop(2) == y.drop(2))
        }

        fun startsWith(list: List<String>, word: String) = list.any { it.startsWith(word) }
        fun isNear(list: List<String>, word: String) = word.length > 3 && list.any { oneTypo(word, it) || oneTypo(word, it.take(word.length)) }

        /** How well one word matches, best in the name. Zero means it doesn't. */
        fun matchWord(x: Indexed, word: String, typos: Boolean): Double = when {
            word in x.name -> 8.0
            startsWith(x.name, word) -> 6.0
            word.length > 2 && word in x.joined -> 5.0
            typos && isNear(x.name, word) -> 4.0
            startsWith(x.line, word) -> 3.0
            startsWith(x.other, word) || (word.length > 3 && word in x.id) -> 1.5
            typos && isNear(x.other, word) -> 1.0
            startsWith(x.context, word) -> CONTEXT_SCORE
            else -> 0.0
        }
    }
}
