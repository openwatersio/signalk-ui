package io.openwaters.signalk.server

import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

/** Saving and deleting a preset, and what each leaves undone. */
class UnitPresetsTest {
    private val api = "/signalk/v1/unitpreferences"
    private fun json(text: String) = Json.parseToJsonElement(text)

    /** A boat that answers from [answers], or fails where [failing] says, and remembers what it was asked. */
    private inner class Boat(var config: String = """{"activePreset":"nautical-metric","other":1}""", var custom: String = """[{"name":"ours","displayName":"Ours"}]""") {
        val asked = mutableListOf<String>()
        val failing = mutableMapOf<String, Int>()
        val ask: Ask = { path, body, method ->
            asked += listOfNotNull(method, path.removePrefix(api), body?.toString()).joinToString(" ")
            failing["$method ${path.removePrefix(api)}"]?.let { throw ServerError(it, "Disk full") }
            when {
                method == "PUT" && path == "$api/config" -> body!!.also { config = it.toString() }
                method != "GET" -> json("{}")
                path == "$api/config" -> json(config)
                path == "$api/presets" -> json("""{"builtIn":[{"name":"nautical-metric","displayName":"Nautical (Metric)"}],"custom":$custom}""")
                path == "$api/definitions" -> json("""{"m":{"conversions":{}}}""")
                else -> json("""{"name":"Ours","categories":{}}""")
            }
        }
    }

    private val preset = json("""{"version":"1.0.0","name":"Ours","categories":{}}""") as JsonObject

    @Test fun savingTellsOpenPagesBySavingTheBoatsSettingAgain() = runBlocking {
        val boat = Boat()
        assertNull(savePreset(boat.ask, UnitPresetNotes(), "our own", preset))
        assertEquals(listOf("PUT /presets/custom/our%20own $preset", "GET /config", """PUT /config {"activePreset":"nautical-metric","other":1}"""), boat.asked)
    }

    @Test fun aSaveThatFailsIsAFailure() {
        val boat = Boat().apply { failing["PUT /presets/custom/ours"] = 500 }
        assertThrows(ServerError::class.java) { runBlocking { savePreset(boat.ask, UnitPresetNotes(), "ours", preset) } }
    }

    @Test fun aSaveThatOpenPagesWerentToldOfSaysSo() = runBlocking {
        val boat = Boat().apply { failing["PUT /config"] = 500 }
        assertEquals("Pages already open may show the old units until they reload.", savePreset(boat.ask, UnitPresetNotes(), "ours", preset))
    }

    @Test fun deletingOneThatIsNotTheDefaultLeavesTheDefault() = runBlocking {
        val boat = Boat()
        assertNull(deletePreset(boat.ask, UnitPresetNotes(), "ours"))
        assertEquals(listOf("DELETE /presets/custom/ours", "GET /config", "GET /config", """PUT /config {"activePreset":"nautical-metric","other":1}"""), boat.asked)
    }

    @Test fun deletingTheDefaultGoesBackToTheServersOwn() = runBlocking {
        val boat = Boat(config = """{"activePreset":"ours","other":1}""")
        assertNull(deletePreset(boat.ask, UnitPresetNotes(), "ours"))
        assertEquals("""{"activePreset":"nautical-metric","other":1}""", json(boat.config).toString())
    }

    @Test fun oneThatIsAlreadyGoneIsDeleted() = runBlocking {
        val boat = Boat().apply { failing["DELETE /presets/custom/ours"] = 404 }
        assertNull(deletePreset(boat.ask, UnitPresetNotes(), "ours"))
        boat.failing["DELETE /presets/custom/ours"] = 500
        assertThrows(ServerError::class.java) { runBlocking { deletePreset(boat.ask, UnitPresetNotes(), "ours") } }
        Unit
    }

    @Test fun aDefaultThatCouldNotBeCheckedIsSaidUntilItIsKnownToBeThere() = runBlocking {
        val boat = Boat(config = """{"activePreset":"ours"}""", custom = "[]").apply { failing["GET /config"] = 500 }
        val notes = UnitPresetNotes()
        val unchecked = "Couldn’t check the default units. If it was the default, choose another in Settings › Units."
        assertEquals("$unchecked Pages already open may show the old units until they reload.", deletePreset(boat.ask, notes, "ours"))
        // The next change still can't tell.
        assertEquals("$unchecked Pages already open may show the old units until they reload.", savePreset(boat.ask, notes, "other", preset))
        // It can read the setting now, which names the one that went.
        boat.failing.clear()
        assertEquals(unchecked, savePreset(boat.ask, notes, "other", preset))
        // Someone chose a default that is there.
        boat.config = """{"activePreset":"nautical-metric"}"""
        assertNull(savePreset(boat.ask, notes, "other", preset))
        assertNull(notes.mayNameDeleted)
    }

    @Test fun aDefaultThatCouldNotBeChangedSaysSo() = runBlocking {
        val boat = Boat(config = """{"activePreset":"ours"}""").apply { failing["PUT /config"] = 500 }
        assertEquals(
            "Couldn’t change the default units. If it was the default, choose another in Settings › Units. Pages already open may show the old units until they reload.",
            deletePreset(boat.ask, UnitPresetNotes(), "ours"),
        )
    }

    @Test fun readsAPresetWithWhatItsPageNeeds() = runBlocking {
        val boat = Boat()
        val page = readPreset(boat.ask, "ours")
        assertEquals("Ours", page.preset["name"].string)
        assertTrue(page.isCustom("ours"))
        assertFalse(page.isCustom("nautical-metric"))
        assertEquals("nautical-metric", page.boat)
        assertTrue(page.definitions is JsonObject)
    }

    @Test fun aPresetThatIsGoneIsNotAFailure() = runBlocking {
        val boat = Boat().apply { failing["GET /presets/gone"] = 404; failing["GET /definitions"] = 500; failing["GET /config"] = 403 }
        val page = readPreset(boat.ask, "gone")
        assertNull(page.preset)
        assertNull(page.definitions)
        assertNull(page.boat)
        boat.failing["GET /presets/gone"] = 500
        assertThrows(ServerError::class.java) { runBlocking { readPreset(boat.ask, "gone") } }
        Unit
    }
}
