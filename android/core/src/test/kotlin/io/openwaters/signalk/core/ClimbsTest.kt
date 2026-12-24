package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertSame
import org.junit.Test

class ClimbsTest {
    private fun steps(json: String): List<Long?> {
        val one = ContractTest.notification(Json.parseToJsonElement(json))
        val climbs = Climbs().follow(listOf(one), now = START)
        return listOf(0L, 60_000, 300_000).map { climbs.nextStep(one, START + it)?.minus(START) }
    }

    @Test fun saysWhenToTryHarder() {
        assertEquals(listOf(60_000L, 300_000L, null), steps("""{"level":"warn"}"""))
        assertEquals(listOf(60_000L, null, null), steps("""{"level":"alarm"}"""))
        assertEquals(listOf(null, null, null), steps("""{"level":"alarm","isSilenced":true}"""))
        assertEquals(listOf(null, null, null), steps("""{"level":"emergency"}"""))
    }

    @Test fun isTheSameWhenNothingChanged() {
        val one = ContractTest.notification(Json.parseToJsonElement("""{"level":"warn"}"""))
        val climbs = Climbs().follow(listOf(one), now = START)
        assertSame(climbs, climbs.follow(listOf(one), now = START + 1000))
    }

    private companion object {
        const val START = 1_000_000L
    }
}
