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
        /** What it answers in place of its list, such as a page from a proxy. */
        var list: String? = null
        val ask: Ask = { path, body, method ->
            asked += listOfNotNull(method, path.removePrefix(api), body?.toString()).joinToString(" ")
            failing["$method ${path.removePrefix(api)}"]?.let { throw ServerError(it, "Disk full") }
            when {
                method == "PUT" && path == "$api/config" -> body!!.also { config = it.toString() }
                method != "GET" -> json("{}")
                path == "$api/config" -> json(config)
                path == "$api/presets" && list != null -> json(list!!)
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

    @Test fun aNewPresetGetsAnIdNothingHasNow() = runBlocking {
        // Another admin made one called Summer after the form opened.
        val boat = Boat(custom = """[{"name":"ours","displayName":"Ours"},{"name":"summer","displayName":"Summer"}]""")
        val new = json("""{"name":"Summer!","categories":{}}""") as JsonObject
        assertNull(saveNewPreset(boat.ask, UnitPresetNotes(), new))
        assertEquals(listOf("GET /presets", "PUT /presets/custom/summer-2 $new"), boat.asked.take(2))
    }

    @Test fun aNewPresetWithANameSomeoneHasTakenSinceIsNotSaved() {
        val boat = Boat()
        val error = assertThrows(ServerError::class.java) { runBlocking { saveNewPreset(boat.ask, UnitPresetNotes(), preset) } }
        assertEquals("Another preset has this name", error.message)
        assertEquals(listOf("GET /presets"), boat.asked)
    }

    private fun named(name: String) = json("""{"version":"1.0.0","name":"$name","categories":{"depth":{"baseUnit":"m","targetUnit":"ft"}}}""") as JsonObject
    private val summer = """[{"name":"ours","displayName":"Ours"},{"name":"summer","displayName":"Summer"}]"""

    @Test fun aChangedPresetIsSavedWhereItIsUnderItsOwnNameOrAFreeOne() = runBlocking {
        for (name in listOf("Ours", "Winter")) {
            val boat = Boat(custom = summer)
            assertNull(saveChangedPreset(boat.ask, UnitPresetNotes(), "ours", named(name)))
            assertEquals(listOf("GET /presets", "PUT /presets/custom/ours ${named(name)}"), boat.asked.take(2))
        }
    }

    @Test fun aDeletedPresetIsNotMadeAgain() {
        val boat = Boat(custom = summer)
        // One of the server's own can't be changed either.
        for (id in listOf("winter", "nautical-metric")) {
            val error = assertThrows(ServerError::class.java) { runBlocking { saveChangedPreset(boat.ask, UnitPresetNotes(), id, named("Winter")) } }
            assertEquals("There’s no such preset", error.message)
        }
        assertEquals(listOf("GET /presets", "GET /presets"), boat.asked)
    }

    @Test fun aChangedPresetDoesNotTakeAnothersName() {
        val boat = Boat(custom = summer)
        for (name in listOf("Summer", "Nautical (Metric)")) {
            val error = assertThrows(ServerError::class.java) { runBlocking { saveChangedPreset(boat.ask, UnitPresetNotes(), "ours", named(name)) } }
            assertEquals("Another preset has this name", error.message)
        }
        assertEquals(listOf("GET /presets", "GET /presets"), boat.asked)
    }

    @Test fun aChangedPresetIsNotSavedWithoutTheList() {
        val boat = Boat()
        for (list in listOf(""""<html>Sign in</html>"""", """{"builtIn":[]}""", """{"custom":[{"name":"ours"}]}""")) {
            boat.list = list
            val error = assertThrows(ServerError::class.java) { runBlocking { saveChangedPreset(boat.ask, UnitPresetNotes(), "ours", preset) } }
            assertEquals("Signal K answered with something else.", error.message)
        }
        assertEquals(emptyList<String>(), boat.asked.filter { it.startsWith("PUT") })
    }

    @Test fun aNewPresetIsNotSavedWithoutTheList() {
        val boat = Boat().apply { list = """"<html>Sign in</html>"""" }
        val new = json("""{"name":"Winter","categories":{}}""") as JsonObject
        assertThrows(ServerError::class.java) { runBlocking { saveNewPreset(boat.ask, UnitPresetNotes(), new) } }
        assertThrows(ServerError::class.java) { runBlocking { readPreset(boat.ask, "ours") } }
        // Without the boat's own presets, every ID of theirs would look free.
        boat.list = """{"builtIn":[]}"""
        assertThrows(ServerError::class.java) { runBlocking { saveNewPreset(boat.ask, UnitPresetNotes(), new) } }
        assertEquals(emptyList<String>(), boat.asked.filter { it.startsWith("PUT") })
    }

    @Test fun theDefaultIsOnlyWhatTheBoatSays() = runBlocking {
        assertEquals("nautical-metric", defaultNow(Boat().ask))
        val page: Ask = { _, _, _ -> json(""""<html>Sign in</html>"""") }
        assertThrows(ServerError::class.java) { runBlocking { defaultNow(page) } }
        Unit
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
