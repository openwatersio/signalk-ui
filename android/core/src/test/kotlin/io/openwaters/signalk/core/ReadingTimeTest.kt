package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ReadingTimeTest {
    private fun delta(time: String, value: String, more: String = "") = Delta.from(
        Json.parseToJsonElement("""{"updates":[{"${'$'}source":"gps","timestamp":"$time","values":[{"path":"a.b","value":$value$more}]}]}"""),
    )
    private val tree = BoatData.from(Json.parseToJsonElement("""{"a":{"b":{"value":2,"${'$'}source":"gps","timestamp":"2026-01-01T12:00:00Z"}}}"""))
    private fun BoatData.after(delta: Delta) = apply(delta, now = 9000).items.getValue("a.b")

    @Test fun whatTheServerHadAllAlongIsNotNews() {
        assertNull(tree.after(delta("2026-01-01T12:00:00Z", "2")).reading.heardAt)
        assertNull(tree.after(delta("2026-01-01T12:00:00Z", "2")).values.getValue("gps").heardAt)
        assertEquals(9000L, tree.after(delta("2026-01-01T12:00:00Z", "3")).reading.heardAt)
        // One that starts with a log's old times still counts once it moves.
        assertEquals(9000L, tree.after(delta("2001-01-01T12:00:00Z", "2")).reading.heardAt)
    }

    @Test fun aTimeoutKeepsTheTimeOfTheLastReading() {
        val state = ""","state":{"timedOut":true,"lastValue":{"timestamp":"2026-01-01T11:00:00Z","value":2}}"""
        val reading = tree.after(delta("2026-01-01T12:15:00Z", "null", state)).reading
        assertTrue(reading.isTimedOut)
        assertNull(reading.heardAt)
        assertEquals("2026-01-01T11:00:00Z", reading.lastTimestamp)
    }

    @Test fun aTimeTooFarAwayCountsAsNone() {
        val value = Json.parseToJsonElement("""{"state":"alarm","message":"x","createdAt":"+999999999-12-31T23:59:59Z"}""")
        assertEquals(0L, BoatNotification.read("notifications.x", value)!!.raised)
    }

    @Test fun knowsWhichAddressesAreNearby() {
        assertTrue(Address.isNearby("https://192.168.1.10:3443"))
        assertTrue(Address.isNearby("https://boat.local"))
        assertTrue(Address.isNearby("https://[fd12::7]:3443"))
        assertFalse(Address.isNearby("https://boat.example.com"))
    }
}
