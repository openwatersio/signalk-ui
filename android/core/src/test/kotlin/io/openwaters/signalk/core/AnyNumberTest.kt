package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Numbers JSON allows and a boat never has. */
class AnyNumberTest {
    @Test fun survivesAnyNumber() {
        for (text in listOf("1e19", "1e400", "-1e400")) {
            val number = Json.parseToJsonElement(text).number!!
            assertFalse(text, "°" in BoatData.text(Json.parseToJsonElement("""{"latitude":$text,"longitude":0}""")))
            assertNull(text, Units.duration(number, "HMSMillis"))
            assertTrue(text, Units.format(number, DisplayUnits(formula = "formatDurationHMS(value)")).isNotEmpty())
            assertTrue(text, BoatData.ago(number).isNotEmpty())
            val wind = BoatData.partsOf(JsonPrimitive(number), Meta(JsonObject(mapOf("units" to JsonPrimitive("rad")))), "environment.wind.angleApparent")
            assertTrue(text, number.isFinite() || wind.single().side == null)
        }
    }
}
