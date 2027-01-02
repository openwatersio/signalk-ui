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

    /** The sizes in the web's chart.test.ts, and each side of the ones its FramePage.tsx goes by. */
    @Test fun aWholeDashboardShowsWhereTheWebShowsOne() {
        val (wide, upright) = DashboardGrid.WIDE to DashboardGrid.UPRIGHT
        val sizes = listOf(
            (940 to 820) to wide, (724 to 1180) to upright, (648 to 1133) to upright, (390 to 786) to null, (748 to 390) to null,
            (1280 to 800) to wide, (768 to 1024) to upright, (600 to 960) to upright, (560 to 480) to wide, (800 to 800) to wide,
            (599 to 960) to null, (559 to 500) to null, (390 to 844) to null, (844 to 390) to null, (1024 to 479) to null,
        )
        for ((size, grid) in sizes) assertEquals("$size", grid, DashboardGrid.fitting(size.first.toFloat(), size.second.toFloat()))
    }

    @Test fun aWholeDashboardHasItsPanesAndItsSpace() {
        val home = Json.parseToJsonElement("""{"pages":[{"spacing":"none","items":[
            {"type":"frame","id":"x1","app":"b","places":{"8x6":[0,0,6,6]}},{"type":"frame","id":"x2","app":"signalk-gone","places":{"8x6":[6,0,2,2]}},
            {"type":"app","id":"b","places":{"8x6":[7,5,1,1]}},{"type":"app","id":"gone","places":{"8x6":[6,5,1,1]}},
            {"type":"widget","id":"w","widget":"number","size":"1x1","places":{"8x6":[6,2,2,2]}}]},{"items":[]},{"spacing":"odd","items":[]}]}""")
        val app = BoatApp("b", "Bee", null, "/")
        val dashboards = Home.of(listOf(app), home, null).dashboards(null)
        assertEquals(listOf("none", "loose", "loose"), dashboards.map { it.spacing.id })
        val placed = dashboards.first().placed(DashboardGrid.WIDE)
        assertEquals(listOf("x1", "x2", "w", "b"), placed.map { it.id })
        assertEquals(Dashboard.Content.Pane(app, "Bee"), placed[0].content)
        assertEquals(Dashboard.Content.Pane(null, "Gone"), placed[1].content)
        assertEquals(DashboardPlace(6, 2, 2, 2), placed[2].place)
        assertEquals("The largest it comes in", CellSize.WIDE, (placed[2].content as Dashboard.Content.Item).item.size)
        assertEquals("As a list", listOf("b", "w"), dashboards.first().listed(4).map { it.id })
    }

    /** As the web reads it, an id counts once. */
    @Test fun aWidgetSavedTwiceIsThereOnce() {
        fun widget(at: String) = """{"type":"widget","id":"w","widget":"number","places":{"8x6":$at}}"""
        val home = Json.parseToJsonElement("""{"pages":[{"items":[${widget("[0,0,2,2]")},${widget("[4,0,2,2]")}]},{"items":[${widget("[0,0,1,1]")}]}]}""")
        val placed = Home.of(emptyList(), home, null).dashboards(null).map { it.placed(DashboardGrid.WIDE) }
        assertEquals(listOf(listOf(DashboardPlace(0, 0, 2, 2)), emptyList()), placed.map { each -> each.map { it.place } })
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
