package io.openwaters.signalk.alerts

import io.openwaters.signalk.core.UrgentLevel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SoundingTest {
    private val sounding = Sounding()
    private fun emergency(tag: String) = sounding.wants(tag, UrgentLevel.EMERGENCY, insists = true)
    private fun warning(tag: String) = sounding.wants(tag, UrgentLevel.WARN, insists = false)

    @Test fun nothingLesserTakesTheSoundFromAnEmergency() {
        assertTrue(emergency("fire"))
        repeat(5) { assertFalse(warning("bilge $it")) }
        assertEquals("fire", sounding.next())
        assertEquals("fire", sounding.next())
    }

    @Test fun eachSoundsWhenNothingInsists() {
        assertTrue(warning("bilge"))
        assertTrue(warning("depth"))
        assertNull(sounding.next())
    }

    @Test fun theMostUrgentThatWasKeptQuietSoundsOnceAfterward() {
        emergency("fire")
        sounding.wants("anchor", UrgentLevel.ALARM, insists = false)
        warning("bilge")
        assertTrue(sounding.ended("fire"))
        assertEquals("anchor", sounding.next())
        assertNull(sounding.next())
    }

    @Test fun oneThatEndedMakesNoSound() {
        emergency("fire")
        warning("bilge")
        assertFalse(sounding.ended("bilge"))
        sounding.ended("fire")
        assertNull(sounding.next())
    }

    @Test fun theNewestOfTheMostUrgentHasTheSound() {
        sounding.wants("anchor", UrgentLevel.ALARM, insists = true)
        emergency("fire")
        emergency("flood")
        sounding.wants("engine", UrgentLevel.ALARM, insists = true)
        assertEquals("flood", sounding.next())
        sounding.ended("flood")
        assertEquals("fire", sounding.next())
    }
}
