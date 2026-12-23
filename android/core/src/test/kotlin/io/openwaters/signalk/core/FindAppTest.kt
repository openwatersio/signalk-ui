package io.openwaters.signalk.core

import org.junit.Assert.assertEquals
import org.junit.Test

class FindAppTest {
    private val apps = listOf("Freeboard-SK", "Instrument Panel", "Météo").map { BoatApp(it, it, icon = null, open = "/") }
    private fun find(search: String) = BoatApp.matching(apps, search).map { it.name }

    @Test fun listsEveryAppBeforeAnyoneTypes() = assertEquals(apps.map { it.name }, find(" "))

    @Test fun findsPartOfAName() {
        assertEquals(listOf("Freeboard-SK"), find("BOARD"))
        assertEquals(listOf("Instrument Panel"), find("panel inst"))
        assertEquals(listOf("Météo"), find("meteo"))
        assertEquals(emptyList<String>(), find("radar"))
    }
}
