package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** A boat that reports these. */
internal fun reporting(values: Map<String, JsonElement>): BoatData {
    val said = JsonArray(values.map { (path, value) -> JsonObject(mapOf("path" to JsonPrimitive(path), "value" to value)) })
    return BoatData().apply(Delta.from(JsonObject(mapOf("updates" to JsonArray(listOf(JsonObject(mapOf("values" to said))))))), now = 0)
}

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
        val (ground, water) = "navigation.speedOverGround" to "navigation.speedThroughWater"
        assertEquals(listOf(water), Home.starters(reporting(mapOf(ground to JsonNull, water to JsonPrimitive(1)))))
        assertEquals(listOf(ground), Home.starters(reporting(mapOf(water to JsonNull, ground to JsonNull))))
    }

    @Test fun aHomeNobodyArrangedHasWhatTheBoatReports() {
        val home = Home.of(listOf(BoatApp("@signalk/freeboard-sk", "Freeboard", null, "/")), null, null)
        assertEquals(listOf("Home"), home.dashboards(null).map { it.name })
        val dashboards = home.dashboards(reporting((1..25).associate { "propulsion.$it.revolutions" to JsonPrimitive(1) }))
        assertEquals(listOf("Home", "Underway", "Engines", "Dashboard 4"), dashboards.map { it.name })
        assertEquals(listOf("home", "sailboat", "engine", null), dashboards.map { it.icon })
        // The chart that the web shows in place is its icon here.
        assertEquals(listOf("@signalk/freeboard-sk"), dashboards[1].items.map { it.id })
        assertEquals(listOf("engines:propulsion.25"), dashboards[3].items.map { it.id })
    }

    @Test fun aDashboardSavedByItsTemplateWaitsForTheBoat() {
        val home = Home.of(emptyList(), Json.parseToJsonElement("""{"pages":[{"id":"one","preset":"engines","items":[]},{"id":"two","items":[]}]}"""), null)
        assertTrue(home.readsData)
        assertEquals(listOf(true, false), home.dashboards(null).map { it.isWaiting })
        val found = home.dashboards(reporting(mapOf("propulsion.port.revolutions" to JsonPrimitive(1))))
        assertEquals(listOf(listOf("one:engines:propulsion.port"), emptyList()), found.map { each -> each.items.map { it.id } })
        assertEquals(listOf(false, false), found.map { it.isWaiting })
    }

    /** Underway opens the chart this person opened last, also right after they take their dashboards away. */
    @Test fun takingDashboardsAwayKeepsTheChart() {
        val apps = listOf("@signalk/freeboard-sk", "signalk-binnacle").map { BoatApp(it, it, null, "/") }
        val own = Json.parseToJsonElement("""{"pages":[],"lastUsed":{"@signalk/freeboard-sk":100,"signalk-binnacle":200}}""")
        val home = Home.of(apps, own, null).replacing(null, null)
        assertFalse(home.isArranged)
        assertEquals("signalk-binnacle", home.chart?.id)
    }
}
