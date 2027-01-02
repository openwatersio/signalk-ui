package io.openwaters.signalk.core

import org.junit.Assert.assertEquals
import org.junit.Test

/** Every answer here is what `new RegExp(pattern, 'u').test(text)` gives. */
class JavaScriptPatternTest {
    private fun check(pattern: String, takes: List<String>, refuses: List<String>) {
        val regex = javaScriptRegex(pattern)
        assertEquals("$pattern takes", takes, (takes + refuses).filter(regex::containsMatchIn))
    }

    @Test fun theEndIsTheEndOfTheText() = check("^a$", listOf("a"), listOf("a\n", "a\r\n", "a\u0085", "a\u2028"))

    @Test fun aDollarThatIsWrittenOutOrInBracketsIsADollar() {
        check("""^a\$$""", listOf("a$"), listOf("a"))
        check("^[$]$", listOf("$"), listOf("a", ""))
    }

    @Test fun whiteSpaceIsWhatUnicodeSays() {
        val spaces = listOf(" ", "\t", "\u000B", "\u00A0", "\u1680", "\u2003", "\u2028", "\u202F", "\u3000", "\uFEFF")
        val others = listOf("\u0085", "\u200B", "\u180E", "a")
        check("""^\s$""", spaces, others)
        check("""^[x\s]$""", spaces, others)
        check("""^\S$""", others, spaces)
        check("""^[^\s]$""", others, spaces)
        check("""^[^\S]$""", spaces, others)
    }

    @Test fun digitsAndLettersAreTheOnesOfAscii() {
        check("""^\d$""", listOf("7"), listOf("٧", "a"))
        check("""^[\D]$""", listOf("٧", "a"), listOf("7"))
        check("""^\w$""", listOf("a", "_", "7"), listOf("é", "-"))
        check("""^\W$""", listOf("é", "-"), listOf("a"))
        check("""\bb""", listOf("éb", "a b"), listOf("ab"))
        check("""\Bb""", listOf("ab"), listOf("éb"))
    }

    @Test fun aDotIsAnythingButTheEndOfALine() = check("^.$", listOf("a", "\u0085", "😀"), listOf("\n", "\r", "\u2028", "\u2029"))

    @Test fun bracketsHoldWhatIsInThem() {
        check("^[a&&b]$", listOf("a", "&", "b"), listOf("c"))
        check("^[[a]$", listOf("[", "a"), listOf("b"))
        check("""^[\]a]$""", listOf("]", "a"), listOf("b"))
        check("a[]", emptyList(), listOf("a", "a]"))
        check("^[^]$", listOf("\n", "😀"), listOf(""))
    }

    @Test fun readsACharacterByItsNumber() {
        check("""^\u{1F600}$""", listOf("😀"), listOf("u"))
        check("""^[\u0041\0]$""", listOf("A", "\u0000"), listOf("0"))
    }
}
