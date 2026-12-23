package io.openwaters.signalk.alerts

import io.openwaters.signalk.core.BoatNotification
import io.openwaters.signalk.core.UrgentLevel
import org.junit.Assert.assertEquals
import org.junit.Test

class AlertLevelTest {
    private fun notification(level: UrgentLevel, hasSound: Boolean = true, isSilenced: Boolean = false) = BoatNotification(
        path = "notifications.navigation.anchor", source = null, id = null, level = level, message = "", timestamp = null,
        createdAt = null, hasSound = hasSound, isSilenced = isSilenced, isAcknowledged = false, acknowledgedAt = null,
        canSilence = false, canAcknowledge = false,
    )

    @Test fun startsAsLoudAsItsLevel() = assertEquals(
        listOf(AlertLevel.LISTED, AlertLevel.SHOWN, AlertLevel.SOUNDING, AlertLevel.REACHING_OUT),
        UrgentLevel.entries.map { AlertLevel.of(notification(it)) },
    )

    @Test fun makesNoSoundWhenTheBoatDoesNot() {
        assertEquals(AlertLevel.LISTED, AlertLevel.of(notification(UrgentLevel.EMERGENCY, hasSound = false)))
        assertEquals(AlertLevel.LISTED, AlertLevel.of(notification(UrgentLevel.EMERGENCY, isSilenced = true)))
    }
}
