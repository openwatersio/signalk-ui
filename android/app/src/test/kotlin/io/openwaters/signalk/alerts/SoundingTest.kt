package io.openwaters.signalk.alerts

import io.openwaters.signalk.core.UrgentLevel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class SoundingTest {
    private val sounding = Sounding()
    private var now = 0L
    private fun later(by: Long = Sounding.GAP) { now += by }
    private fun emergency(tag: String) = sounding.wants(tag, UrgentLevel.EMERGENCY, AlertLevel.REACHING_OUT, now)
    private fun unanswered(tag: String) = sounding.wants(tag, UrgentLevel.ALARM, AlertLevel.REACHING_OUT, now)
    private fun alarm(tag: String) = sounding.wants(tag, UrgentLevel.ALARM, AlertLevel.SOUNDING, now)
    private fun warning(tag: String) = sounding.wants(tag, UrgentLevel.WARN, AlertLevel.SHOWN, now)
    private fun giveBack(): String? { later(); return sounding.giveBack(now) }

    @Test fun aRunOfOthersCannotKeepAnEmergencyQuiet() {
        assertTrue(emergency("fire"))
        assertEquals("fire", giveBack())
        later()
        assertFalse(warning("bilge"))
        assertEquals("fire", giveBack())
        later(by = Sounding.HOLD)
        assertTrue(warning("bilge"))
        repeat(5) { assertFalse(warning("depth $it")) }
        assertEquals("fire", giveBack())
    }

    /** New words posted right after the sound came back would be silent, and end it. */
    @Test fun newWordsWaitForASoundThatJustCameBack() {
        emergency("fire")
        val worded = now
        assertEquals(Sounding.RING, sounding.untilNewWords(worded, now))
        assertEquals("fire", giveBack())
        later(by = Sounding.RING - Sounding.GAP - 1300)
        assertTrue(warning("bilge"))
        assertEquals("fire", giveBack())
        later(by = 100)
        assertEquals(Sounding.GAP - 100, sounding.untilNewWords(worded, now))
        later(by = Sounding.GAP - 100)
        assertEquals(0L, sounding.untilNewWords(worded, now).coerceAtLeast(0))
        assertTrue(emergency("fire"))
    }

    /** Opening the shade ends an emergency's sound without a word to the app, so it can't hold back others for long. */
    @Test fun othersSoundOnceTheEmergencyHadItsTurn() {
        emergency("fire")
        giveBack()
        later(by = Sounding.HOLD)
        assertTrue(warning("bilge"))
        assertTrue(sounding.isOwed)
    }

    @Test fun anAlarmNobodyAnsweredWaitsForAnEmergency() {
        emergency("fire")
        assertFalse(unanswered("anchor"))
        assertEquals("fire", giveBack())
        sounding.ended("fire")
        assertEquals("anchor", giveBack())
    }

    @Test fun anEmergencyWaitsForNothingLesser() {
        unanswered("anchor")
        later()
        assertTrue(emergency("fire"))
        assertEquals("fire", giveBack())
    }

    @Test fun oneThatCameUpSilentlySoundsWhenNothingInsistsAnymore() {
        emergency("fire")
        assertFalse(alarm("anchor"))
        assertFalse(warning("bilge"))
        sounding.ended("fire")
        assertEquals("anchor", giveBack())
        assertNull(giveBack())
    }

    @Test fun oneThatEndedMakesNoSound() {
        emergency("fire")
        warning("bilge")
        sounding.ended("bilge")
        sounding.ended("fire")
        assertNull(giveBack())
    }

    @Test fun newWordsDoNotMakeAnOlderOneTheNewest() {
        emergency("fire")
        emergency("flood")
        emergency("fire")
        assertEquals("flood", giveBack())
    }

    @Test fun eachSoundsWhenNothingInsists() {
        assertTrue(warning("bilge"))
        later()
        assertTrue(warning("depth"))
        assertFalse(sounding.isOwed)
    }

    @Test fun oneThatAndroidWouldMuteGetsItsTurn() {
        assertTrue(warning("bilge"))
        later(by = 300)
        assertFalse(alarm("anchor"))
        assertTrue(sounding.isOwed)
        assertEquals("anchor", giveBack())
    }

    @Test fun aWarningCannotEndAnAlarmsSound() {
        assertTrue(alarm("anchor"))
        later(by = 300)
        assertFalse(warning("bilge"))
        later()
        assertFalse(warning("depth"))
        assertFalse(sounding.isOwed)
        later(by = Sounding.RING)
        assertTrue(warning("bilge"))
    }

    @Test fun aWarningThatIsOwedASoundWaitsForAnAlarm() {
        warning("bilge")
        later(by = 300)
        assertFalse(warning("depth"))
        later()
        assertTrue(alarm("anchor"))
        assertNull(giveBack())
        sounding.ended("anchor")
        assertTrue(sounding.isOwed)
        assertEquals("depth", giveBack())
    }

    @Test fun anAlarmHeldBackSoundsAfterTheEmergency() {
        emergency("fire")
        later(by = 300)
        assertFalse(alarm("anchor"))
        assertEquals("fire", giveBack())
        later()
        sounding.ended("fire")
        assertTrue(sounding.isOwed)
        assertEquals("anchor", giveBack())
    }

    @Test fun anotherAlarmSoundsOverTheLast() {
        alarm("anchor")
        later()
        assertTrue(alarm("depth"))
    }
}
