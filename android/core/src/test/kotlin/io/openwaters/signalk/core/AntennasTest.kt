package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** The web's tests for the antennas form, in src/settings/antennas.test.ts, and the list that the form is. */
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

    @Test fun givesBackWhatItWasGiven() = assertEquals(settings.text, Antennas.toServer(Antennas.toForm(settings)).text)

    @Test fun namesANewAntennaWithoutTakingANameInUse() {
        val form = json("""{"correction":"off","antennas":[{"id":"gnss1","source":"a"},{"source":"b","fromCenter":1,"side":"port"}]}""")
        assertEquals("""{"sensorId":"gnss2","${'$'}source":"b","fromBow":null,"fromCenter":-1}""", Antennas.toServer(form)["sensors"].array[1].text)
    }

    @Test fun offersSourcesThatReportAPositionAndQuietOnesAlreadySetUp() =
        assertEquals(listOf("n2k.115", "n2k.3", "serial.GP"), Antennas.sourcesFor(listOf("n2k.3", "n2k.115"), settings))

    @Test fun drawsEachAntennaAndAWayToAddOne() {
        val groups = form.groups(values)
        assertEquals(listOf(null, "Antenna 1", "Antenna 2", "Antennas"), groups.map { it.title })
        assertEquals(listOf(SchemaForm.Part.SETTINGS, SchemaForm.Part.ITEM, SchemaForm.Part.ITEM, SchemaForm.Part.ADD), groups.map { it.part })
        assertEquals(listOf("Source", "From the bow (m)", "Side", "From the centerline (m)"), groups[1].fields.map { it.title })
        assertEquals(listOf(".antennas.1.source", ".antennas.1.fromBow", ".antennas.1.side", ".antennas.1.fromCenter"), groups[2].fields.map { it.id })
        assertEquals(listOf("n2k.115", "serial.GP"), (groups[1].fields[0].kind as SchemaForm.Kind.Choice).options.map { it.title })
        assertEquals(listOf(null, "Antennas"), form.groups(json("""{"correction":"off","antennas":[]}""")).map { it.title })
    }

    @Test fun aNewAntennaStartsWithItsDefaultsAndNeedsASource() {
        val added = form.adding(list, values)
        assertEquals("""{"side":"starboard"}""", added["antennas"].array[2].text)
        assertEquals(mapOf(".antennas.2.source" to "Choose a source"), form.errors(added))
        val deep = added.writing(Json.parseToJsonElement("-1"), list + "2" + "fromBow")
        assertEquals("Must be >= 0", form.errors(deep)[".antennas.2.fromBow"])
        assertTrue(values.holdsSameAs(added.removing(list + "2")))
    }

    @Test fun changesOneAntennaAndKeepsOneWithNothingInIt() {
        val source = list + "0" + "source"
        val changed = values.writing(Json.parseToJsonElement("\"n2k.3\""), source)
        assertEquals("n2k.3", changed.read(source).string)
        assertEquals(values["antennas"].array[1], changed["antennas"].array[1])
        val bare = json("""{"antennas":[{"fromBow":1},{"fromBow":2}]}""").writing(null, list + "0" + "fromBow")
        assertEquals("""{"antennas":[{},{"fromBow":2}]}""", bare.text)
    }

    @Test fun whatIsWrongFollowsItsAntenna() {
        val errors = mapOf(".correction" to "a", ".antennas.0.source" to "b", ".antennas.1.source" to "c", ".antennas.2.fromBow" to "d")
        assertEquals(mapOf(".correction" to "a", ".antennas.0.source" to "b", ".antennas.1.fromBow" to "d"), errors.withoutItem(list + "1"))
    }

    @Test fun drawsNoListOfAnythingElse() {
        fun titles(list: String) = SchemaForm(json("""{"properties":{"a":$list}}""")).groups(json("""{"a":[{}]}""")).map { it.title }
        assertEquals(listOf("Item 1", "a"), titles("""{"type":"array","items":{"properties":{"b":{"type":"string"}}}}"""))
        for (other in listOf(
            """{"type":"array","items":{"type":"string"}}""",
            """{"type":"array","items":{"properties":{"b":{"type":"array","items":{"type":"string"}}}}}""",
            """{"type":"array","items":{"properties":{"b":{"properties":{"c":{"type":"string"}}}}}}""",
            """{"type":"array","maxItems":2,"items":{"properties":{"b":{"type":"string"}}}}""",
        )) assertEquals(other, emptyList<String>(), titles(other))
    }
}
