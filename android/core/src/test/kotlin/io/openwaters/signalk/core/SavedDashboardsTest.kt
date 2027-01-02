package io.openwaters.signalk.core

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized

/**
 * Runs the cases in test/contract/saved where they are, beside the web's own tests of them. The web UI saves dashboards that
 * this app shows, so a change to what it saves has to pass here too.
 */
@RunWith(Parameterized::class)
class SavedDashboardsTest(private val list: String, private val name: String, private val case: JsonElement) {
    private val installed get() = BoatApp.from(JsonArray(case["installed"].array.map { JsonObject(mapOf("name" to it)) }))

    @Test fun `agrees with the web`() = when (list) {
        "places" -> isWhereTheWebHasIt()
        "bar" -> hasWhatFitsInTheBar()
        "edits" -> savesWhatTheWebSaves()
        else -> showsTheDashboards()
    }

    private fun isWhereTheWebHasIt() {
        for (grid in DashboardGrid.entries) {
            val places = Arrangement.of(case["pages"], case["on"].number!!.toInt(), installed, grid).mapValues { (_, place) -> place.run { listOf(column, row, width, height) } }
            val expected = case["expected"][grid.id].fields.mapValues { (_, place) -> place.array.map { it.number!!.toInt() } }
            assertEquals("$name on ${grid.id}", expected, places)
        }
    }

    private fun hasWhatFitsInTheBar() {
        val before = (case["dashboards"].array + case["after"].array).map { it.string!! }
        val shown = MainMenu.countInBar(before.size)
        val isFull = shown < before.size
        assertEquals(case["expected"]["bar"].array.map { it.string }, before.take(shown) + "Notifications" + if (isFull) "More" else "Settings")
        assertEquals(case["expected"]["more"].array.map { it.string }, if (isFull) before.drop(shown) + "Settings" else emptyList())
    }

    private fun savesWhatTheWebSaves() {
        val saved = case["do"].array.fold(SavedDashboards.of(case["pages"]!!).identified()) { all, step ->
            val at = step["change"].number?.toInt()
            when {
                step["add"] != null -> all.adding("new")
                step["move"] != null -> step["move"].array.map { it.number!!.toInt() }.let { (from, to) -> all.moving(from, to) }
                at == null -> all.removing(step["remove"].number!!.toInt())
                else -> all.let { step["name"].string?.let { name -> it.renaming(at, name) } ?: it }
                    .let { step["icon"].string?.let { icon -> it.settingIcon(at, icon) } ?: it }
            }
        }
        assertEquals(name, case["saved"].array, saved.pages)
    }

    private fun showsTheDashboards() {
        // What the web saved, where the case is about saving.
        val own = case["saved"]?.let { JsonObject(mapOf("pages" to it)) } ?: case["own"]
        val shown = Home.of(installed, own, case["boat"]).dashboards(null).map { dashboard ->
            listOf(dashboard.id, dashboard.name, dashboard.icon, dashboard.items.map {
                when (it) {
                    is Home.Item.App -> mapOf("app" to it.id)
                    is Home.Item.Tile -> mapOf("widget" to it.id, "size" to it.size.run { "${columns}x$rows" })
                }
            })
        }
        val expected = (case["dashboards"] ?: case["expected"]).array.map { each ->
            listOf(each["id"].string, each["name"].string, each["icon"].string, each["things"].array.map { thing -> thing.fields.mapValues { it.value.string } })
        }
        assertEquals(name, expected, shown)
    }

    companion object {
        private val folder = File(System.getProperty("saved"))
        private val lists = listOf("dashboards", "saves", "edits", "places", "bar")

        @JvmStatic @Parameterized.Parameters(name = "{0}: {1}")
        fun cases(): List<Array<Any>> {
            val file = Json.parseToJsonElement(File(folder, "dashboards.json").readText())
            return lists.flatMap { list ->
                file[list].array.also { check(it.isNotEmpty()) { "$list has no cases" } }.map { arrayOf(list, it["name"].string!!, it) }
            }
        }
    }

    /** A new file or list fails here until something runs it. */
    class Whole {
        @Test fun `every file and list is run`() {
            assertEquals(listOf("dashboards.json", "unit-presets.json"), folder.list()!!.filterNot { it.startsWith(".") }.sorted())
            val file = Json.parseToJsonElement(File(folder, "dashboards.json").readText())
            assertEquals(setOf("about") + lists, file.fields.keys)
            assertTrue(file["about"] is JsonPrimitive)
        }
    }
}
