package io.openwaters.signalk.core

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import org.junit.Assert.assertEquals
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized

/**
 * Runs the cases in test/contract/saved where they are, beside the web's own tests of them. The web UI saves dashboards that
 * this app shows, so a change to what it saves has to pass here too.
 */
@RunWith(Parameterized::class)
class SavedDashboardsTest(private val name: String, private val case: JsonElement) {
    @Test fun `shows what a phone shows`() {
        val installed = case["installed"].array.map { BoatApp(it.string!!, it.string!!, null, "/") }
        val shown = Home.of(installed, case["own"], case["boat"]).items(null).map {
            when (it) {
                is Home.Item.App -> mapOf("app" to it.id)
                is Home.Item.Tile -> mapOf("widget" to it.id, "size" to it.size.run { "${columns}x$rows" })
            }
        }
        assertEquals(name, case["expected"].array.map { thing -> thing.fields.mapValues { it.value.string } }, shown)
    }

    companion object {
        @JvmStatic @Parameterized.Parameters(name = "{0}")
        fun cases(): List<Array<Any>> {
            val file = File(System.getProperty("saved"), "dashboards.json")
            return Json.parseToJsonElement(file.readText())["phone"].array.map { arrayOf(it["name"].string!!, it) }
        }
    }
}
