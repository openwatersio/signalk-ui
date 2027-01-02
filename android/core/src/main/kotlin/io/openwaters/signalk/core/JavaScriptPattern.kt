package io.openwaters.signalk.core

/** What JavaScript counts as white space, for inside brackets. */
private const val SPACE = """\t\n\x0B\f\r \u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000\uFEFF"""
private const val WORD = "A-Za-z0-9_"
private const val ANYTHING = """\x{0}-\x{10FFFF}"""

/**
 * A schema's pattern as JavaScript reads it. Java on a computer and ICU on a device each have their own idea of `$`, `.`,
 * `\s`, `\d`, `\w` and `\b`, so those are written out in what both read alike.
 */
internal fun javaScriptRegex(pattern: String): Regex {
    val text = StringBuilder()
    var isInBrackets = false
    var at = 0
    fun escaped(name: Char): String {
        fun set(members: String) = if (isInBrackets) members else "[$members]"
        return when (name) {
            's' -> set(SPACE)
            'd' -> set("0-9")
            'w' -> set(WORD)
            'S' -> "[^$SPACE]"
            'D' -> "[^0-9]"
            'W' -> "[^$WORD]"
            'b' -> if (isInBrackets) """\x08""" else "(?:(?<=[$WORD])(?![$WORD])|(?<![$WORD])(?=[$WORD]))"
            'B' -> "(?:(?<=[$WORD])(?=[$WORD])|(?<![$WORD])(?![$WORD]))"
            '0' -> """\x00"""
            // A character by its number in braces.
            'u' -> if (pattern.getOrNull(at) == '{') """\x""" else """\u"""
            else -> "\\$name"
        }
    }
    while (at < pattern.length) {
        val next = pattern[at++]
        when {
            next == '\\' && at < pattern.length -> text.append(escaped(pattern[at++]))
            isInBrackets -> {
                if (next == ']') isInBrackets = false
                // These two have a meaning of their own inside brackets, which JavaScript doesn't give them.
                if (next == '[' || next == '&') text.append('\\')
                text.append(next)
            }
            // Brackets with nothing in them take nothing, or anything.
            pattern.startsWith("[]", at - 1) -> { text.append("[^$ANYTHING]"); at += 1 }
            pattern.startsWith("[^]", at - 1) -> { text.append("[$ANYTHING]"); at += 2 }
            next == '[' -> { isInBrackets = true; text.append(next) }
            next == '$' -> text.append("""\z""")
            next == '.' -> text.append("""[^\n\r\u2028\u2029]""")
            else -> text.append(next)
        }
    }
    return Regex(text.toString())
}
