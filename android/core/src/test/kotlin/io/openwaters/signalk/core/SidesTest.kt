package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Test

/** Angles from the bow or the centerline, which people read as a size and a side. */
class SidesTest {
    @Test fun `points without a sign`() {
        val meta = Meta(JsonObject(mapOf("units" to JsonPrimitive("rad"))))
        fun read(value: Double, path: String) = BoatData.partsOf(JsonPrimitive(value), meta, path)
        assertEquals(listOf(ValuePart(text = "43°", side = Side.PORT, isSided = true)), read(-0.75, "environment.wind.angleApparent"))
        assertEquals(listOf(ValuePart(text = "0°", isSided = true)), read(0.0, "environment.wind.angleApparent"))
        assertEquals(listOf(ValuePart(text = "-0.75 rad")), read(-0.75, "navigation.leewayAngle"))
    }

    private fun read(path: String, units: String, value: Double = 3.7856): String {
        val usual = """{"targetUnit":"degree","formula":"value * 57.29578","symbol":"°"}"""
        val all = JsonObject(Json.parseToJsonElement(usual).fields + Json.parseToJsonElement(units).fields)
        return BoatData.text(JsonPrimitive(value), Meta(JsonObject(mapOf("units" to JsonPrimitive("rad"), "displayUnits" to all))), path)
    }

    /** The web's cases are in src/data/metadata.test.ts. */
    @Test fun `has the decimals someone chose`() {
        val heading = "navigation.headingTrue"
        val wind = "environment.wind.angleApparent"
        assertEquals("217°", read(heading, """{"displayFormat":"0.0","override":{}}"""))
        assertEquals("216.9°", read("navigation.magneticVariation", """{"displayFormat":"0.0","override":{}}"""))
        assertEquals("216.9°", read(heading, """{"displayFormat":"0.0","override":{"displayFormat":"0.0"}}"""))
        assertEquals("216.90°", read(heading, """{"displayFormat":"0.00","override":{}}"""))
        assertEquals("216.9°", read(heading, """{"displayFormat":"0.0"}"""))
        assertEquals("29° starboard", read(wind, """{"displayFormat":"0.0","override":{}}""", 0.5))
        assertEquals("28.6° starboard", read(wind, """{"displayFormat":"0.0","override":{"displayFormat":"0.0"}}""", 0.5))
        assertEquals("3.8 rad", read(heading, """{"targetUnit":"rad","formula":"value","symbol":"rad","displayFormat":"0.0","override":{"targetUnit":"rad"}}"""))
        assertEquals(105, read(heading, """{"displayFormat":"0.${"0".repeat(400)}","override":{}}""").length)
    }
}
