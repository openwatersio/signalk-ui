package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Angles from the bow or the centerline, which people read as a size and a side. */
class SidesTest {
    @Test fun `reads each with its side`() {
        val all = Json.parseToJsonElement(CASES).array
        assertTrue(all.isNotEmpty())
        for (one in all) assertEquals(
            one["name"].string, one["expected"].string,
            BoatData.text(one["value"]!!, (one["meta"] as? JsonObject)?.let(::Meta), one["path"].string!!),
        )
    }

    @Test fun `points without a sign`() {
        val meta = Meta(JsonObject(mapOf("units" to JsonPrimitive("rad"))))
        fun read(value: Double, path: String) = BoatData.partsOf(JsonPrimitive(value), meta, path)
        assertEquals(listOf(ValuePart(text = "43°", side = Side.PORT, isSided = true)), read(-0.75, "environment.wind.angleApparent"))
        assertEquals(listOf(ValuePart(text = "0°", isSided = true)), read(0.0, "environment.wind.angleApparent"))
        assertEquals(listOf(ValuePart(text = "-0.75 rad")), read(-0.75, "navigation.leewayAngle"))
    }
}

private const val CASES = """
[
  {"name": "an angle to port", "path": "environment.wind.angleApparent", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}}, "value": -0.0873, "expected": "5° port"},
  {"name": "an angle to starboard", "path": "environment.wind.angleApparent", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}}, "value": 0.0873, "expected": "5° starboard"},
  {"name": "dead ahead without a side", "path": "environment.wind.angleApparent", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}}, "value": 0, "expected": "0°"},
  {"name": "less than half a degree without a side", "path": "environment.wind.angleApparent", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}}, "value": -0.005, "expected": "0°"},
  {"name": "dead astern without a side", "path": "environment.wind.angleApparent", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}}, "value": -3.1416, "expected": "180°"},
  {"name": "almost dead astern with its side", "path": "environment.wind.angleApparent", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}}, "value": -3.124, "expected": "179° port"},
  {"name": "an angle all the way around as the side it is on", "path": "environment.wind.angleApparent", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}}, "value": 6.1087, "expected": "10° port"},
  {"name": "an angle in degrees when no unit is preferred", "path": "environment.wind.angleApparent", "meta": {"units": "rad"}, "value": -0.5236, "expected": "30° port"},
  {"name": "an angle in the unit someone prefers", "path": "environment.wind.angleApparent", "meta": {"units": "rad", "displayUnits": {"formula": "value * 1", "symbol": "rad", "displayFormat": "0.00"}}, "value": -0.5236, "expected": "0.52 rad port"},
  {"name": "an angle with the decimals someone chose", "path": "environment.wind.angleApparent", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.00"}}, "value": -0.0873, "expected": "5.00° port"},
  {"name": "an angle in degrees when its formula can’t be read", "path": "environment.wind.angleApparent", "meta": {"units": "rad", "displayUnits": {"formula": "nope()", "symbol": "°", "displayFormat": "0.0"}}, "value": -0.0873, "expected": "5° port"},
  {"name": "a rudder", "path": "steering.rudderAngle", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}}, "value": 0.1745, "expected": "10° starboard"},
  {"name": "a canting keel", "path": "design.keel.angle", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}}, "value": -0.5236, "expected": "30° port"},
  {"name": "an autopilot’s wind angle", "path": "steering.autopilot.target.windAngleApparent", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}}, "value": -0.5236, "expected": "30° port"},
  {"name": "a number as it is when nothing says what its sign means", "path": "navigation.leewayAngle", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}}, "value": -0.0873, "expected": "-5.0°"},
  {"name": "an angle from a polar as it is", "path": "performance.targetAngle", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}}, "value": 0.7854, "expected": "45.0°"},
  {"name": "a compass direction as it is", "path": "environment.wind.directionTrue", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}}, "value": 0.7854, "expected": "45.0°"},
  {"name": "a rate of turn as it is", "path": "navigation.rateOfTurn", "meta": {"units": "rad/s", "displayUnits": {"formula": "value * 57.2958", "symbol": "°/s", "displayFormat": "0.0"}}, "value": -0.0175, "expected": "-1.0 °/s"},
  {"name": "a temperature below zero as it is", "path": "environment.outside.temperature", "meta": {"units": "K", "displayUnits": {"formula": "value - 273.15", "symbol": "°C", "displayFormat": "0"}}, "value": 268.15, "expected": "-5 °C"},
  {"name": "heel inside an attitude", "path": "navigation.attitude", "meta": {"properties": {"roll": {"units": "rad", "description": "Vessel roll, +ve is list to starboard"}, "pitch": {"units": "rad", "description": "Pitch, +ve is bow up"}, "yaw": {"units": "rad", "description": "Yaw, +ve is heading change to starboard"}}}, "value": {"roll": -0.2094, "pitch": -0.0349, "yaw": 0.0524}, "expected": "Roll 12° port, Pitch -2°, Yaw 3°"},
  {"name": "a custom angle as it is when nothing says what its sign means", "path": "sensors.wind.angleOffset", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}}, "value": -0.2, "expected": "-11.5°"},
  {"name": "an unknown angle with a range either side of zero", "path": "sensors.boom.angle", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}, "displayScale": {"lower": -1.5708, "upper": 1.5708}}, "value": -0.5236, "expected": "30° port"},
  {"name": "an unknown angle with a range from zero as it is", "path": "sensors.crane.angle", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}, "displayScale": {"lower": 0, "upper": 1.5708}}, "value": 0.5236, "expected": "30.0°"},
  {"name": "a drive’s angle, whichever engine it is", "path": "propulsion.port.drive.thrustAngle", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}}, "value": -0.0873, "expected": "5° port"},
  {"name": "an angle whose range someone set to one side", "path": "steering.rudderAngle", "meta": {"units": "rad", "displayUnits": {"formula": "value * 57.2958", "symbol": "°", "displayFormat": "0.0"}, "displayScale": {"lower": 0}}, "value": 0.1745, "expected": "10.0°"},
  {"name": "pitch a hair under level", "path": "navigation.attitude", "meta": {"properties": {"roll": {"units": "rad"}, "pitch": {"units": "rad"}, "yaw": {"units": "rad"}}}, "value": {"roll": -0.001, "pitch": -0.001, "yaw": 0.001}, "expected": "Roll 0°, Pitch 0°, Yaw 0°"}
]
"""
