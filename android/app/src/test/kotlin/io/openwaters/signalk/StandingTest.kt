package io.openwaters.signalk

import io.openwaters.signalk.core.BoatNotification
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class StandingTest {
    private fun silenced(state: String) = BoatNotification.read(
        "notifications.navigation.anchor",
        Json.parseToJsonElement("""{"state":"$state","id":"1","method":["sound"],"status":{"silenced":true,"canSilence":true}}"""),
    )!!

    @Test fun anEmergencyIsNeverSilenced() {
        assertEquals("Alarm · silenced", silenced("alarm").standing(0))
        assertEquals("Emergency", silenced("emergency").standing(0))
        assertFalse(silenced("emergency").canSilence)
    }
}
