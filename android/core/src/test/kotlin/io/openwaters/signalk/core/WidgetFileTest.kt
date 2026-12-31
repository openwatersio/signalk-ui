package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

/** The web's cases for which values a widget draws at a size, run against the same files the app reads. */
class WidgetFileTest {
    private fun contract(name: String): JsonElement = Json.parseToJsonElement(File(System.getProperty("contract"), "widgets/$name.json").readText())

    @Test fun hasEveryBuiltInWidget() = assertEquals(contract("index").array.map { it.string }.toSet(), WidgetFile.ALL.keys)

    @Test fun drawsWhatTheWebDoes() {
        val cases = contract("cases")["cases"].array
        assertTrue(cases.isNotEmpty())
        for (case in cases) {
            val file = WidgetFile.ALL.getValue(case["widget"].string!!)
            val reported = case["reported"].array.map { it.string }
            val part = file.layOut(CellSize.of(case["size"].string)!!, file.slots.filter { !it.isRequired && it.id !in reported }.map { it.id }.toSet()) { slot ->
                UrgentLevel.entries.indexOfFirst { it.name.lowercase() == case["states"][slot].string } + 1
            }
            assertEquals(case["name"].string, case["shows"].array.map { it.string }, part?.slots.orEmpty())
            assertEquals(case["name"].string, case["main"].string, part?.main)
        }
    }

    /** What it leads with, or nothing when its values matter alike. */
    private val WidgetPart.main: String?
        get() = when (this) {
            is WidgetPart.Row -> parts.first().main
            is WidgetPart.Column -> parts.first().main
            is WidgetPart.Readings, is WidgetPart.Equals -> null
            else -> slots.first()
        }

    private fun drawing(kind: String, choice: String, tree: String) =
        BoatData.from(Json.parseToJsonElement(tree)).draw(Widget("w", Json.parseToJsonElement("""{"widget": "$kind", $choice}""")))

    /** The switch of something, by what the boat reports of it. */
    private fun light(reported: String, puts: Boolean = true): WidgetSlot {
        val tree = """{"electrical": {"light": {$reported, "${'$'}source": "a", "meta": {"supportsPut": $puts}}}}"""
        val drawing = drawing("switch", """"paths": {"value": {"path": "electrical.light"}}""", tree)
        assertTrue(drawing.hasControl && drawing.opens == "electrical.light")
        return drawing.slots.getValue("value")
    }

    @Test fun aSwitchIsOnOffOrNeither() {
        assertTrue(light(""""value": true""").run { isOn == true && canSwitch })
        assertEquals("Off", light(""""value": false""").number.text)
        assertFalse(light(""""value": true""", puts = false).canSwitch)
        // It is neither, and nothing says that a write of on or off would be right for it.
        assertFalse(light(""""value": 3""").canSwitch)
        // A pump may have to stop when its sensor goes quiet.
        assertTrue(light(""""value": null, "state": {"timedOut": true}""").run { isStale && isOn == null && canSwitch })
        // It keeps the place it was in, without saying that it still is.
        val quiet = light(""""value": null, "state": {"timedOut": true, "lastValue": {"value": true}}""")
        assertTrue(quiet.isOn == true && quiet.canSwitch)
        assertEquals("—", quiet.number.text)
        assertFalse(light(""""value": null, "state": {"timedOut": true, "lastValue": {"value": 1}}""").canSwitch)
    }

    @Test fun keepsWhatAQuietSwitchLastWas() {
        val delta = """{"updates": [{"${'$'}source": "a", "values": [{"path": "a.light", "value": null,
            "state": {"timedOut": true, "lastValue": {"value": true}}}]}]}"""
        val light = BoatData().apply(Delta.from(Json.parseToJsonElement(delta)), now = 0).items.getValue("a.light")
        assertEquals(JsonPrimitive(true), light.reading.lastValue)
        assertEquals(JsonPrimitive(true), light.values["a"]?.lastValue)
    }

    /** The range of a dial where the boat says nothing of one, or only part of one. */
    @Test fun fillsARangeFromTheDefaults() {
        fun dial(path: String, value: Double, meta: String) = drawing(
            "gauge", """"paths": {"value": {"path": "$path"}}""",
            path.split('.').foldRight("""{"value": $value, "meta": {$meta}}""") { part, inside -> """{"$part": $inside}""" },
        ).slots.getValue("value")
        val engine = dial("propulsion.port.revolutions", 58.33335, """"units": "Hz"""")
        assertEquals(0.5, engine.share!!, 1e-9)
        assertEquals("0" to "117", engine.ends)
        val rudder = dial("steering.rudderAngle", 0.0, """"units": "rad"""")
        assertEquals(0.5, rudder.share!!, 1e-9)
        assertEquals(-70.0, rudder.dial.sweep, 0.001)
        assertEquals(215.0, rudder.dial.start, 0.001)
        val own = dial("steering.rudderAngle", 0.0, """"units": "rad", "displayScale": {"upper": 0.8, "zero": "top"}""")
        assertTrue(own.dial.sweep > 80 && own.dial.start < 0)
    }

    @Test fun saysEverythingItShows() {
        val tank = """{"tanks": {"fuel": {"0": {"currentLevel": {"value": 0.62, "meta": {"units": "ratio"}},
            "currentVolume": {"value": 0.124, "meta": {"units": "m3"}}, "capacity": {"value": 0.2, "meta": {"units": "m3"}}}}}}"""
        assertTrue(drawing("tank", """"root": "tanks.fuel.0"""", tank).spoken.endsWith("0.124 m3 of 0.2 m3"))
        val engine = """{"propulsion": {"port": {"revolutions": {"value": 30, "meta": {"units": "Hz"}},
            "oilPressure": {"value": 1000, "meta": {"units": "Pa", "zones": [{"upper": 2000, "state": "alarm", "message": "Low"}]}}}}}"""
        val drawn = drawing("engine", """"root": "propulsion.port"""", engine)
        assertEquals("30 Hz, Oil 1000 Pa", drawn.spoken)
        assertEquals(listOf(UrgentLevel.ALARM, "Low", "propulsion.port.revolutions"), listOf(drawn.level, drawn.message, drawn.opens))
        val nothing = drawing("number", """"paths": {"value": {"path": "a.b"}}""", "{}")
        assertEquals("No value", nothing.spoken)
        assertNull(nothing.level)
    }
}
