package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test

class HomeTest {
    @Test fun anAppShownOnAPageIsAnIcon() {
        val home = Json.parseToJsonElement(
            """{"pages":[{"items":[{"type":"frame","id":"x1","app":"b"},{"type":"app","id":"a"},{"type":"app","id":"b"},{"type":"frame","id":"x2"}]}]}""",
        )
        val apps = listOf("a", "b").map { BoatApp(it, it, null, "/") }
        assertEquals(listOf("b", "a"), Home.of(apps, home, null).items(null).map { it.id })
    }
}
