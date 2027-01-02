package io.openwaters.signalk

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.cancel
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LookupsTest {
    private val scope = CoroutineScope(Dispatchers.Unconfined)
    private var now = Nearby()
    private val names get() = now.boats.map { it.name }
    private fun lookups(atOnce: Int = 2) = Lookups(scope, atOnce) { now = it }
    private fun boat(name: String) = NearbyBoat(name, null, listOf("http://$name.local:3000"))

    @After fun stop() = scope.cancel()

    @Test fun aBoatThatNeverAnswersDoesNotHoldUpTheRest() {
        val lookups = lookups()
        lookups.start("Ghost") { awaitCancellation() }
        assertTrue(now.isLookingUp)
        lookups.start("Aurora") { boat("Aurora") }
        assertEquals(listOf("Aurora"), names)
    }

    @Test fun aBoatThatGoesWhileItIsLookedUpDoesNotComeBack() = listOf(1, 2).forEach { atOnce ->
        val lookups = lookups(atOnce)
        val answer = CompletableDeferred<NearbyBoat>()
        lookups.start("Wren") { answer.await() }
        lookups.forget("Wren")
        assertFalse(now.isLookingUp)
        answer.complete(boat("Wren"))
        assertEquals(emptyList<String>(), names)
    }

    @Test fun anOlderAndroidLooksUpOneAtATime() {
        val lookups = lookups(atOnce = 1)
        val first = CompletableDeferred<NearbyBoat?>()
        var hasAskedForGone = false
        var hasAsked = false
        lookups.start("Wren") { first.await() }
        lookups.start("Gone") { hasAskedForGone = true; null }
        lookups.start("Aurora") { hasAsked = true; boat("Aurora") }
        // Android goes on looking for it, so the next one still has to wait.
        lookups.forget("Wren")
        lookups.forget("Gone")
        assertFalse(hasAsked)
        first.complete(null)
        assertEquals(listOf("Aurora"), names)
        assertFalse(hasAskedForGone)
        assertFalse(now.isLookingUp)
    }

    @Test fun aLookupThatIsStoppedGivesUpItsTurn() {
        val lookups = lookups()
        lookups.start("Ghost") { awaitCancellation() }
        lookups.start("Another ghost") { awaitCancellation() }
        lookups.start("Aurora") { boat("Aurora") }
        assertEquals(emptyList<String>(), names)
        lookups.forget("Ghost")
        assertEquals(listOf("Aurora"), names)
    }

    @Test fun oneThatCannotBeFoundEndsTheSearch() {
        lookups().start("Ghost") { null }
        assertEquals(Nearby(), now)
    }
}
