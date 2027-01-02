package io.openwaters.signalk.core

import org.junit.Assert.assertEquals
import org.junit.Test

class TextSearchTest {
    private class Thing(val name: String, val line: String = "", val other: String = "", val boost: Double = 0.0)

    private val things = listOf(
        Thing("Node-RED", "Wires things together", "signalk-node-red automation"),
        Thing("Hoeken's Anchor Alarm", "Anchor alarm with a scope calculator"),
        Thing("Battery Guard", "Watches voltage", "anchor"),
        Thing("Café Lights"),
    )
    private val search = TextSearch(things, { SearchText(it.name, it.line, it.other, it.other.substringBefore(' ')) }, { it.boost })
    private fun found(query: String) = search.find(query).map { it.name }

    @Test fun anEmptySearchFindsEverythingInTheOrderGiven() = assertEquals(things.map { it.name }, found("  "))

    @Test fun everyWordHasToMatchInAnyOrder() {
        assertEquals(listOf("Hoeken's Anchor Alarm"), found("alarm anchor"))
        assertEquals(emptyList<String>(), found("anchor voltage lights"))
    }

    @Test fun aNameCountsMoreThanALineAndALineMoreThanTheRest() {
        assertEquals(listOf("Hoeken's Anchor Alarm", "Battery Guard"), found("anchor"))
        assertEquals(listOf("Battery Guard"), found("watch"))
    }

    @Test fun findsANameWrittenAsOneWordAndWithoutItsAccents() {
        assertEquals(listOf("Node-RED"), found("nodered"))
        assertEquals(listOf("Café Lights"), found("CAFE"))
    }

    @Test fun forgivesOneWrongLetterOnlyWhenNothingMatchesExactly() {
        assertEquals(listOf("Battery Guard"), found("batery"))
        assertEquals(listOf("Battery Guard"), found("battrey"))
        assertEquals(emptyList<String>(), found("bxtxery"))
    }

    @Test fun aBoostPutsOneOfTwoEqualMatchesFirst() {
        val boosted = TextSearch(listOf(Thing("Tides one"), Thing("Tides two", boost = 1.0)), { SearchText(it.name) }, { it.boost })
        assertEquals(listOf("Tides two", "Tides one"), boosted.find("tides").map { it.name })
    }
}
