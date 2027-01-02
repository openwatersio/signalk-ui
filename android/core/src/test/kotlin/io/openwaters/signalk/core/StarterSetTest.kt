package io.openwaters.signalk.core

import org.junit.Assert.assertEquals
import org.junit.Test

class StarterSetTest {
    @Test fun readsTheNamesLinesAndCategoriesFromTheTable() {
        assertEquals(10, StarterSet.categories.size)
        assertEquals("Charts and places", StarterSet.categories.first())
        assertEquals(StarterSet.Entry("Anchor Alarm", "Watches for a dragging anchor", 1), StarterSet.entries["signalk-anchoralarm-plugin"])
    }

    /** The names also come from the table by way of a generated file, which Home uses. */
    @Test fun hasTheSameNamesAsTheGeneratedOnes() = assertEquals(appNames, StarterSet.entries.mapValues { it.value.name })
}
