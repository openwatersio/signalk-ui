package io.openwaters.signalk.alerts

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RoomTest {
    private val room = Room<Int>(most = 2)
    private val cameDown = mutableListOf<String>()
    private fun enter(tag: String, urgency: Int, isAlwaysIn: Boolean = false) = room.enter(tag, urgency, isAlwaysIn, cameDown::add)

    @Test fun theLeastUrgentMakesWay() {
        enter("bilge", 1)
        enter("depth", 2)
        assertTrue(enter("fire", 3))
        assertEquals(listOf("bilge"), cameDown)
    }

    @Test fun oneNoMoreUrgentWaitsForRoom() {
        enter("anchor", 2)
        enter("depth", 2)
        assertFalse(enter("wind", 2))
        assertFalse(enter("bilge", 1))
        assertNull(room.next())
        room.leave("depth")
        assertEquals("wind", room.next())
        assertTrue(enter("wind", 2))
        assertNull(room.next())
    }

    @Test fun oneThatMadeWayComesBack() {
        enter("bilge", 1)
        enter("depth", 2)
        enter("fire", 3)
        room.leave("fire")
        assertEquals("bilge", room.next())
    }

    @Test fun oneThatEndedDoesNotComeBack() {
        enter("anchor", 2)
        enter("depth", 2)
        enter("wind", 2)
        room.leave("wind")
        room.leave("depth")
        assertNull(room.next())
    }

    @Test fun oneThatIsUpStaysAsItChanges() {
        enter("anchor", 2)
        enter("depth", 2)
        assertTrue(enter("depth", 1))
        assertTrue(cameDown.isEmpty())
    }

    @Test fun oneThatCalmsDownMakesWay() {
        enter("anchor", 3)
        enter("depth", 3)
        enter("wind", 3)
        enter("depth", 1)
        assertEquals("wind", room.next())
        assertTrue(enter("wind", 3))
        assertEquals(listOf("depth"), cameDown)
        assertNull(room.next())
    }

    @Test fun losingTheBoatAlwaysShows() {
        enter("anchor", 2)
        enter("depth", 2)
        assertTrue(enter("lost", 2, isAlwaysIn = true))
        assertTrue(cameDown.isEmpty())
    }
}
