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

    @Test fun aRunOfOthersCannotKeepAnEmergencyQuiet() {
        assertTrue(emergency("fire"))
        assertEquals("fire", sounding.giveBack())
        assertTrue(warning("bilge"))
        repeat(5) { assertFalse(warning("depth $it")) }
        assertEquals("fire", sounding.giveBack())
    }

    /** Opening the shade ends an emergency's sound without a word to the app, so it can't hold back others for long. */
    @Test fun othersSoundOnceTheEmergencyHadItsTurn() {
        emergency("fire")
        sounding.giveBack()
        assertTrue(warning("bilge"))
        assertTrue(sounding.isOwed)
    }

    @Test fun anAlarmNobodyAnsweredWaitsForAnEmergency() {
        emergency("fire")
        assertFalse(sounding.wants("anchor", UrgentLevel.ALARM, insists = true))
        assertEquals("fire", sounding.giveBack())
        sounding.ended("fire")
        assertEquals("anchor", sounding.giveBack())
    }

    @Test fun anEmergencyWaitsForNothingLesser() {
        sounding.wants("anchor", UrgentLevel.ALARM, insists = true)
        assertTrue(emergency("fire"))
        assertEquals("fire", sounding.giveBack())
    }

    @Test fun oneThatCameUpSilentlySoundsWhenNothingInsistsAnymore() {
        emergency("fire")
        assertFalse(sounding.wants("anchor", UrgentLevel.ALARM, insists = false))
        assertFalse(warning("bilge"))
        sounding.ended("fire")
        assertEquals("anchor", sounding.giveBack())
        assertNull(sounding.giveBack())
    }

    @Test fun oneThatEndedMakesNoSound() {
        emergency("fire")
        warning("bilge")
        sounding.ended("bilge")
        sounding.ended("fire")
        assertNull(sounding.giveBack())
    }

    @Test fun newWordsDoNotMakeAnOlderOneTheNewest() {
        emergency("fire")
        emergency("flood")
        emergency("fire")
        assertEquals("flood", sounding.giveBack())
    }

    @Test fun eachSoundsWhenNothingInsists() {
        assertTrue(warning("bilge"))
        assertTrue(warning("depth"))
        assertFalse(sounding.isOwed)
    }
}
