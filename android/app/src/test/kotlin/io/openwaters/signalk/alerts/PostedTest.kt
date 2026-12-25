package io.openwaters.signalk.alerts

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PostedTest {
    private val posted = Posted<String>()

    @Test fun oneThatIsUpIsLeftAlone() {
        posted.add("fire", "loud", at = 100)
        assertEquals(emptyMap<String, String>(), posted.dropped(mapOf("fire" to 100L), now = 200))
        assertTrue(posted.isEmpty)
    }

    @Test fun oneThatIsMissingIsPostedAgain() {
        posted.add("fire", "loud", at = 100)
        assertEquals(mapOf("fire" to "loud"), posted.dropped(emptyMap(), now = 200))
        assertEquals(emptyMap<String, String>(), posted.dropped(mapOf("fire" to 201L), now = 300))
    }

    /** The one before it is still up, so only the time tells that the change was dropped. */
    @Test fun aChangeThatWasDroppedIsPostedAgain() {
        posted.add("fire", "loud", at = 100)
        assertEquals(mapOf("fire" to "loud"), posted.dropped(mapOf("fire" to 50L), now = 200))
    }

    @Test fun oneThatEndedStaysDown() {
        posted.add("fire", "loud", at = 100)
        posted.ended("fire")
        assertTrue(posted.dropped(emptyMap(), now = 200).isEmpty())
    }

    /** Someone can have turned the app's notifications off, and Android takes only so many from one app. */
    @Test fun givesUpOnOneThatNeverComesUp() {
        posted.add("fire", "loud", at = 100)
        repeat(Posted.MOST_TRIES - 1) { assertEquals(1, posted.dropped(emptyMap(), now = 200).size) }
        assertTrue(posted.dropped(emptyMap(), now = 200).isEmpty())
        assertTrue(posted.isEmpty)
    }

    @Test fun saysOnceWhenItGivesUp() {
        val refused = mutableListOf<String>()
        posted.add("fire", "loud", at = 100)
        assertFalse(posted.isRefused("fire"))
        repeat(Posted.MOST_TRIES + 1) { posted.dropped(emptyMap(), now = 200, refused::add) }
        assertEquals(listOf("fire"), refused)
        assertTrue(posted.isRefused("fire"))
        posted.ended("fire")
        assertFalse(posted.isRefused("fire"))
    }

    @Test fun givingItsSoundBackDoesNotStartOver() {
        posted.add("fire", "silent", at = 100)
        repeat(Posted.MOST_TRIES - 1) {
            assertEquals(1, posted.dropped(emptyMap(), now = 200).size)
            posted.again("fire", "loud", at = 300)
        }
        assertTrue(posted.dropped(emptyMap(), now = 400).isEmpty())
    }

    @Test fun oneIsInDoubtOnlyOnceItShouldBeUp() {
        assertFalse(posted.isInDoubt("bilge", 0))
        posted.add("bilge", "Bilge", 1000)
        assertFalse(posted.isInDoubt("bilge", 1200))
        assertTrue(posted.isInDoubt("bilge", 1000 + Posted.USUAL_WAIT))
        posted.dropped(mapOf("bilge" to 1100), 3000)
        assertFalse(posted.isInDoubt("bilge", 3500))
    }

    @Test fun oneThatAndroidNeverTookStaysInDoubt() {
        posted.add("bilge", "Bilge", 0)
        repeat(Posted.MOST_TRIES) { posted.dropped(emptyMap(), 2000L * (it + 1)) }
        assertTrue(posted.isEmpty)
        assertTrue(posted.isInDoubt("bilge", 60_000))
        posted.add("bilge", "Bilge", 60_000)
        assertFalse(posted.isInDoubt("bilge", 60_100))
    }
}
