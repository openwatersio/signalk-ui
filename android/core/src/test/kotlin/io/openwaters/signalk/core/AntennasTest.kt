package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The web's tests for the antennas form, in src/settings/antennas.test.ts, and the list they are in. */
class AntennasTest {
    private fun json(text: String): JsonObject = Json.parseToJsonElement(text).jsonObject

    private val settings = json(
        """{"correction":"replace","sensors":[{"sensorId":"gnss1","${'$'}source":"n2k.115","fromBow":4,"fromCenter":-0.5},{"sensorId":"gnss2","${'$'}source":"serial.GP","fromBow":null,"fromCenter":null}]}""",
    )
    private val list = listOf("antennas")
    private val file = SettingsFile.all.getValue("antennas")
    private val form = SchemaForm(file, settings, mapOf("positionSources" to listOf("n2k.115", "serial.GP")))
    private val values = form.filled(file.values(settings))

    @Test fun asksForASideAndADistanceInsteadOfASignedNumber() =
        assertEquals("""{"id":"gnss1","source":"n2k.115","fromBow":4,"side":"port","fromCenter":0.5}""", Antennas.toForm(settings)["antennas"].array[0].text)

    /** As the web has it, so that it shows as wrong and isn't lost. */
    @Test fun keepsADistanceThatIsNoNumber() {
        val given = json("""{"correction":"off","sensors":[{"sensorId":"gnss1","${'$'}source":"n2k.115","fromBow":"far","fromCenter":null}]}""")
        val values = file.values(given)
        assertEquals("far", values["antennas"].array[0]["fromBow"].string)
        assertEquals(mapOf(".antennas.0.fromBow" to "Must be number"), form.errors(values))
        assertEquals(given.text, Antennas.toServer(values).text)
    }

    @Test fun onlySignalKsOwnYesIsASave() {
        assertTrue(file.isSaved(json("""{"result":"ok","restartRequired":false}""")))
        for (other in listOf("{}", """{"error":"upstream unavailable"}""", """{"restartRequired":true}""", """{"result":"failed"}""", "\"<!doctype html>\"", "[]"))
            assertFalse(other, file.isSaved(Json.parseToJsonElement(other)))
        val timeouts = SettingsFile.all.getValue("timeouts")
        assertTrue("Another page's answer is its own", timeouts.isSaved(Json.parseToJsonElement("\"Saved\"")))
        val asks = json("""{"result":"ok","restartRequired":true}""")
        assertEquals(listOf("GPS antennas", null), listOf(file, timeouts).map { it.restartIn(asks) })
    }

    @Test fun givesBackWhatItWasGiven() = assertEquals(settings.text, Antennas.toServer(Antennas.toForm(settings)).text)

    @Test fun namesANewAntennaWithoutTakingANameInUse() {
        val form = json("""{"correction":"off","antennas":[{"id":"gnss1","source":"a"},{"source":"b","fromCenter":1,"side":"port"}]}""")
        assertEquals("""{"sensorId":"gnss2","${'$'}source":"b","fromBow":null,"fromCenter":-1}""", Antennas.toServer(form)["sensors"].array[1].text)
    }

    @Test fun offersSourcesThatReportAPositionAndQuietOnesAlreadySetUp() =
        assertEquals(listOf("n2k.115", "n2k.3", "serial.GP"), Antennas.sourcesFor(listOf("n2k.3", "n2k.115"), settings))

    @Test fun offersOnlyWhatIsSetUpWhenNothingReports() = assertEquals(listOf("n2k.115", "serial.GP"), Antennas.sourcesFor(emptyList(), settings))

    @Test fun leavesOutThePositionsThatSignalKCorrected() {
        assertEquals(listOf("n2k.115", "serial.GP"), Antennas.sourcesFor(listOf("gnss1.ccrp", "n2k.115"), settings))
        // One that an antenna already has stays, or the form would say that it isn't listed.
        val saved = json("""{"correction":"both","sensors":[{"sensorId":"gnss2","${'$'}source":"gnss1.ccrp"}]}""")
        assertEquals(listOf("gnss1.ccrp", "n2k.115"), Antennas.sourcesFor(listOf("gnss1.ccrp", "gnss2.ccrp", "n2k.115"), saved))
    }

    @Test fun readsOnlyAListOfSources() {
        fun read(answer: String) = Antennas.reporting(Json.parseToJsonElement(answer))
        assertEquals(listOf("n2k.115", "serial.GP"), read("""["n2k.115","serial.GP"]"""))
        assertEquals(emptyList<String>(), read("[]"))
        for (other in listOf("{}", """{"error":"upstream unavailable"}""", "null", "\"<!doctype html>\"", "[1]", """["n2k.115",null]""")) assertEquals(other, null, read(other))
    }

    private val antennas get() = form.groups(values).flatMap { it.fields }.single { it.kind is SchemaForm.Kind.List }

    @Test fun drawsTheAntennasAsAList() {
        assertEquals(listOf("Reported position", "Antennas"), form.groups(values).single().fields.map { it.title })
        val settings = form.itemForm(antennas)!!.groups(values["antennas"].array[1]).single().fields
        assertEquals(listOf("Source", "From the bow (m)", "Side", "From the centerline (m)"), settings.map { it.title })
        assertEquals(listOf("n2k.115", "serial.GP"), (settings[0].kind as SchemaForm.Kind.Choice).options.map { it.title })
    }

    /** One rule says which lists a form draws, for a plugin's settings and the boat's. `x-choices` is only for the files. */
    @Test fun aPluginCouldHaveTheAntennasList() {
        val schema = json(form.schema.text.replace(""","x-choices":"positionSources"""", ""))
        assertEquals(PluginSettings.FORM, PluginSettings.of(JsonObject(mapOf("schema" to schema))))
    }

    @Test fun aNewAntennaStartsWithItsDefaultsAndNeedsASource() {
        val added = form.newItem(antennas)
        assertEquals("""{"side":"starboard"}""", added.text)
        val more = values.writing(JsonArray(values["antennas"].array + added), list)
        assertEquals(mapOf(".antennas.2.source" to "Choose a source"), form.errors(more))
        assertEquals("Must be >= 0", form.errors(more.writing(Json.parseToJsonElement("-1"), list + "2" + "fromBow"))[".antennas.2.fromBow"])
    }

    /** The same cases as in ios/Core/Tests/SignalKCoreTests/AntennasTests.swift, so that both apps call an item the same. */
    @Test fun namesAnItem() {
        val sensors = SchemaForm(json("""{"properties":{"sensors":{"type":"array","items":{"type":"object","title":"Sensor","properties":{
            "place":{"type":"string"},"label":{"type":"string"},"note":{"type":"string"},"side":{"type":"string","default":"starboard"},
            "unit":{"type":"string","oneOf":[{"const":"c","title":"Celsius"},{"const":"f","title":"Fahrenheit"}]},"mode":{"type":"string","enum":["auto","manual"]},
            "pin":{"type":"string","format":"password"},"wifiToken":{"type":"string"},"depth":{"type":"number"}}}}}}"""))
        val cases = Json.parseToJsonElement("""[
            ["sensors", 0, {"place":"Bow","label":"Fridge"}, "Fridge"],
            ["sensors", 0, {"place":"Bow"}, "Bow"],
            ["sensors", 0, {"note":"Old","place":"Bow"}, "Old"],
            ["sensors", 0, {"label":" ","place":"Bow"}, "Bow"],
            ["sensors", 0, {"side":"port"}, "port"],
            ["sensors", 1, {"side":"starboard"}, "Sensor 2"],
            ["sensors", 0, {"unit":"f"}, "Sensor 1"],
            ["sensors", 1, {"mode":"manual"}, "Sensor 2"],
            ["sensors", 0, {"mode":"manual","unit":"f","place":"Bow"}, "Bow"],
            ["sensors", 2, {"pin":"1234","wifiToken":"abc"}, "Sensor 3"],
            ["sensors", 0, {"depth":"4x"}, "Sensor 1"],
            ["sensors", 0, {"other":"Bow"}, "Sensor 1"],
            ["sensors", 0, {}, "Sensor 1"],
            ["antennas", 0, {"side":"starboard"}, "Antenna 1"],
            ["antennas", 0, {"side":"port"}, "Antenna 1"],
            ["antennas", 1, {"id":"gnss1","source":"n2k.115","side":"port"}, "n2k.115"],
            ["antennas", 0, {"source":"n2k.115"}, "n2k.115"]
        ]""").array
        for (case in cases) {
            val (name, index, item, expected) = case.array
            val of = if (name.string == "antennas") form else sensors
            val field = of.groups(JsonObject(emptyMap())).flatMap { it.fields }.single { it.id == ".${name.string}" }
            assertEquals(case.text, expected.string, of.itemName(field, item, index.number!!.toInt()))
        }
    }

    @Test fun changesOneAntennaAndKeepsOneWithNothingInIt() {
        val source = list + "0" + "source"
        val changed = values.writing(Json.parseToJsonElement("\"n2k.3\""), source)
        assertEquals("n2k.3", changed.read(source).string)
        assertEquals(values["antennas"].array[1], changed["antennas"].array[1])
        val bare = json("""{"antennas":[{"fromBow":1},{"fromBow":2}]}""").writing(null, list + "0" + "fromBow")
        assertEquals("""{"antennas":[{},{"fromBow":2}]}""", bare.text)
    }

    @Test fun aChoiceWithADefaultCannotBeTakenBack() {
        val inItem = form.itemForm(antennas)!!.groups(values["antennas"].array[0]).flatMap { it.fields }
        val fields = form.groups(values).flatMap { it.fields }.filter { it.id == ".correction" } + inItem.filter { it.id == ".side" || it.id == ".source" }
        assertEquals(listOf(false, false, false), fields.map { it.canBeEmpty })
        val choices = json("""{"properties":{"a":{"enum":["x"]},"b":{"enum":["x"],"default":null},"c":{"enum":["x"],"default":"x"}}}""")
        assertEquals(listOf(true, true, false), SchemaForm(choices).groups(json("{}")).single().fields.map { it.canBeEmpty })
    }

    @Test fun readsOnlyAnAnswerAboutAntennas() {
        assertTrue(file.canRead(settings))
        assertTrue(file.canRead(json("""{"correction":"off","sensors":[]}""")))
        for (other in listOf("{}", """{"correction":"off"}""", """{"correction":"off","sensors":null}""", """{"correction":"off","sensors":{}}""", """{"sensors":[]}""", """{"correction":null,"sensors":[]}"""))
            assertFalse(other, file.canRead(json(other)))
        assertTrue("Another page's answer is its own", SettingsFile.all.getValue("timeouts").canRead(json("{}")))
    }

    @Test fun writingToAnAntennaThatIsNotThereChangesNothing() {
        for (item in listOf("2", "-1")) {
            assertEquals(values, values.writing(Json.parseToJsonElement("1"), list + item + "fromBow"))
            assertEquals(values, values.writing(null, list + item + "fromBow"))
        }
        assertEquals(values, values.writing(Json.parseToJsonElement("1"), list + "0"))
    }
}
