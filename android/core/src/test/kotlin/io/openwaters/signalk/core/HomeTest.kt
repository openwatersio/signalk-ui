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

    @Test fun aNumberOnTwoPagesIsListedOnce() {
        fun speed(id: String, more: String = "") =
            """{"type":"widget","id":"$id","widget":"number","paths":{"value":{"path":"navigation.speedOverGround"}}$more}"""
        val home = Json.parseToJsonElement(
            """{"pages":[{"items":[${speed("one")}]},{"items":[${speed("two", ""","size":"2x1"""")},${speed("three", ""","options":{"name":"short"}""")}]}]}""",
        )
        assertEquals(listOf("one", "three"), Home.of(emptyList(), home, null).items(null).map { it.id })
    }

    @Test fun aStarterHasAValueWhereOneOfItsPathsDoes() {
        val speeds = setOf("navigation.speedOverGround", "navigation.speedThroughWater")
        assertEquals(listOf("navigation.speedThroughWater"), Home.starters(speeds, setOf("navigation.speedThroughWater")))
        assertEquals(listOf("navigation.speedOverGround"), Home.starters(speeds, emptySet()))
    }
}
