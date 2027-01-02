package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** The web's cases for the pages of settings that are files, run against the same files the app reads. */
class SettingsFileTest {
    private val all = Json.parseToJsonElement(File(System.getProperty("contract"), "settings/cases.json").readText())["cases"].array

    /** The cases whose values the file itself maps. One with `convert` has code for that. */
    private val cases = all.filter { fileOf(it).convert == null }.also { assertTrue(it.isNotEmpty()) }

    private fun fileOf(case: JsonElement) = SettingsFile.all.getValue(case["form"].string!!)

    /** Where each setting's value is in the form, in order. */
    private fun settings(schema: JsonElement, path: List<String> = emptyList()): List<String> =
        schema["properties"].fields.flatMap { (name, child) ->
            if (child["properties"] == null) listOf((path + name).joinToString(".")) else settings(child, path + name)
        }

    /** Whether two values are the same, in whatever order their fields are and however their numbers are written. */
    private fun assertSame(message: String, expected: JsonElement?, actual: JsonElement?) =
        assertEquals(message, expected?.let(::sorted)?.text, actual?.let(::sorted)?.text)

    private fun sorted(value: JsonElement): JsonElement = when (value) {
        is JsonObject -> JsonObject(value.toSortedMap().mapValues { sorted(it.value) })
        is JsonArray -> JsonArray(value.map(::sorted))
        else -> value
    }

    @Test fun aNumberWrittenAnotherWayIsNoChange() {
        fun json(text: String) = Json.parseToJsonElement(text)
        assertTrue(json("""{"a":{"b":45.0,"c":"x"},"d":1}""").holdsSameAs(json("""{"d":1,"a":{"c":"x","b":45}}""")))
        assertFalse(json("""{"a":{"b":45.0}}""").holdsSameAs(json("""{"a":{"b":46}}""")))
        assertFalse(json("""{"a":1}""").holdsSameAs(json("""{"a":1,"b":2}""")))
    }

    @Test fun keepsTheBoatsIdentityAsItIs() {
        assertEquals(setOf(".mmsi"), SettingsFile.all.getValue("boat").fixed)
        assertEquals(emptySet<String>(), SettingsFile.all.getValue("timeouts").fixed)
    }

    @Test fun hasEveryFile() = assertEquals(all.map { it["form"].string }.toSet(), SettingsFile.all.keys)

    @Test fun showsTheSettingsForThisServer() = cases.forEach { c ->
        val name = c["name"].string!!
        val loaded = c["loaded"]!!
        assertEquals(name, c["shows"].array.map { it.string }, settings(fileOf(c).schema(loaded)))
        assertSame(name, c["values"], fileOf(c).values(loaded))
    }

    @Test fun sendsEachSave() = cases.forEach { c ->
        val file = fileOf(c)
        val loaded = c["loaded"]!!
        c["saves"].array.also { assertTrue(it.isNotEmpty()) }.forEachIndexed { index, save ->
            val name = "save $index of ${c["name"].string}"
            val form = save["form"]!!
            assertSame("body of $name", save["body"], file.body(form, loaded))
            assertEquals("restart of $name", save["restart"].string, file.restart(form, loaded))
            if ("asks" !in save.fields) return@forEachIndexed
            val losses = file.losses(form, loaded)
            assertEquals("losses of $name", save["losses"].array.map { it.string }, losses.map { it.title })
            assertEquals("question of $name", save["asks"].string, file.question(losses)?.title)
        }
    }

    @Test fun saysWhatEachSettingTurnedOffWouldLose() {
        val file = SettingsFile.all.getValue("features")
        val loaded = Json.parseToJsonElement("""{"options":{},"interfaces":{"rest":true,"tcp":true,"logfiles":true}}""")
        fun question(form: String) = file.question(file.losses(Json.parseToJsonElement(form), loaded))
        assertEquals(
            SettingsFile.Question("Disable Data over HTTP?", "The boat’s data can’t be read here, or by many apps.", "Disable"),
            question("""{"sharing":{"rest":false,"tcp":true},"tools":{"logfiles":true}}"""),
        )
        assertEquals(
            SettingsFile.Question(
                "Disable 2 features?",
                "Data over HTTP: The boat’s data can’t be read here, or by many apps.\n\n" +
                    "Download data logs: Data logs can’t be listed or downloaded. They’re still kept.",
                "Disable",
            ),
            question("""{"sharing":{"rest":false,"tcp":false},"tools":{"logfiles":false}}"""),
        )
        assertEquals("Nothing is lost with this one", null, question("""{"sharing":{"rest":true,"tcp":false},"tools":{"logfiles":true}}"""))
    }

    @Test fun leavesTheFormatsOwnWordsOutOfTheForm() {
        val schema = SettingsFile.all.getValue("network").schema(Json.parseToJsonElement("""{"options":{}}"""))
        assertFalse("\"x-" in schema.text)
    }

    @Test fun choosesFromANamedList() {
        val schema = SettingsFile.all.getValue("antennas").schema(JsonObject(emptyMap()), mapOf("positionSources" to listOf("a.1", "b.2")))
        assertTrue(""""enum":["a.1","b.2"]""" in schema.text)
    }

    @Test fun readsANameWithASlashInItAsOneStep() {
        val file = SettingsFile.all.getValue("features")
        val loaded = Json.parseToJsonElement("""{"options":{},"interfaces":{"a/b":true,"c~d":false}}""")
        val form = file.values(loaded)
        assertEquals("""{"tools":{"a/b":true,"c~d":false}}""", form.text)
        assertEquals(loaded["interfaces"], file.body(form, loaded)["interfaces"])
    }

    @Test fun readsANumberKeptAsText() {
        val json = """{"schema":{"properties":{"n":{"type":"number","x-at":"/n","x-restart":"N"}}}}"""
        val file = SettingsFile(Json.parseToJsonElement(json))
        fun form(text: String) = file.values(Json.parseToJsonElement("""{"n":"$text"}""")).toString()
        assertEquals("""{"n":36}""", form("36"))
        assertEquals("""{"n":12.5}""", form(" 12.5 "))
        for (text in listOf("", " ", "12d", "12f", "NaN", "Infinity", "1e999")) assertEquals(text, "{}", form(text))
        val kept = Json.parseToJsonElement("""{"n":"36"}""")
        assertEquals(null, file.restart(Json.parseToJsonElement("""{"n":36.0}"""), kept))
    }

    @Test fun putsWhatSomeoneChangedOntoWhatTheBoatHasByNow() {
        fun settings(text: String) = Json.parseToJsonElement(text) as JsonObject
        val opened = settings("""{"host":"boat.local","port":2000,"tls":{"on":false,"name":"a"},"old":1}""")
        val mine = settings("""{"host":"boat.local","port":2001,"tls":{"on":true,"name":"a"}}""")
        val now = settings("""{"host":"other.local","port":2000,"tls":{"on":false,"name":"b"},"old":1,"new":true}""")
        // The port, the switch and the removal are mine. The host, the name and the new setting are someone else's.
        assertEquals(settings("""{"host":"other.local","port":2001,"tls":{"on":true,"name":"b"},"new":true}"""), mine.rebased(opened, now))
        assertEquals(now, opened.rebased(opened, now))
        // Clearing the last setting of a group here keeps what someone else added to it, and a group removed there stays removed.
        assertEquals(settings("""{"tls":{"enabled":true}}"""), settings("{}").rebased(settings("""{"tls":{"name":"boat"}}"""), settings("""{"tls":{"name":"boat","enabled":true}}""")))
        assertEquals(settings("""{"tls":{"name":"b"}}"""), settings("""{"tls":{"name":"b","port":1}}""").rebased(settings("""{"tls":{"name":"a","port":1}}"""), settings("{}")))
        assertEquals(settings("{}"), settings("{}").rebased(settings("""{"tls":{"name":"boat"}}"""), settings("""{"tls":{"name":"boat"}}""")))
        // A number written another way is no change.
        assertEquals(now, settings("""{"host":"boat.local","port":2000.0,"tls":{"on":false,"name":"a"},"old":1}""").rebased(opened, now))
    }
}
