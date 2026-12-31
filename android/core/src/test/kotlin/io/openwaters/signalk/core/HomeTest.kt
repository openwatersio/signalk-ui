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

    @Test fun eachDashboardHasItsOwnNumbers() {
        fun speed(id: String) = """{"type":"widget","id":"$id","widget":"number","paths":{"value":{"path":"navigation.speedOverGround"}}}"""
        val home = Json.parseToJsonElement("""{"pages":[{"items":[${speed("one")}]},{"name":"Sailing","icon":"sailboat","items":[${speed("two")}]}]}""")
        val dashboards = Home.of(emptyList(), home, null).dashboards(null)
        assertEquals(listOf("Home" to listOf("one"), "Sailing" to listOf("two")), dashboards.map { each -> each.name to each.items.map { it.id } })
        assertEquals(listOf("home", "sailboat"), dashboards.map { it.icon })
        assertEquals(listOf("home", "page-2"), dashboards.map { it.id })
    }

    @Test fun aStarterHasAValueWhereOneOfItsPathsDoes() {
        val speeds = setOf("navigation.speedOverGround", "navigation.speedThroughWater")
        assertEquals(listOf("navigation.speedThroughWater"), Home.starters(speeds, setOf("navigation.speedThroughWater")))
        assertEquals(listOf("navigation.speedOverGround"), Home.starters(speeds, emptySet()))
    }
}
