package io.openwaters.signalk

import io.openwaters.signalk.core.Conditions
import io.openwaters.signalk.core.Look
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Test

class AppearanceTest {
    private val nightAtSea = Conditions(mode = JsonPrimitive("night"), state = JsonPrimitive("sailing"))

    @Test fun aChoiceWinsOverTheBoat() =
        assertEquals(Look.LIGHT, Appearance.LIGHT.look(nightAtSea, last = Look.NIGHT, devicePrefersDark = true))

    @Test fun automaticFollowsTheBoat() =
        assertEquals(Look.NIGHT, Appearance.AUTOMATIC.look(nightAtSea, last = Look.LIGHT, devicePrefersDark = false))

    @Test fun automaticKeepsItsLastLookUntilTheBoatAnswers() {
        assertEquals(Look.NIGHT, Appearance.AUTOMATIC.look(null, last = Look.NIGHT, devicePrefersDark = false))
        assertEquals(Look.DARK, Appearance.AUTOMATIC.look(null, last = null, devicePrefersDark = true))
    }
}
