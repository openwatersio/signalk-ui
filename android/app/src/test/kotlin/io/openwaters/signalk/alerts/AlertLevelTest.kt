package io.openwaters.signalk.alerts

import io.openwaters.signalk.core.Attention
import org.junit.Assert.assertEquals
import org.junit.Test

class AlertLevelTest {
    @Test fun hasAChannelForEachRungButTheLowest() =
        assertEquals(listOf(null) + AlertLevel.entries, Attention.entries.map(AlertLevel::of))
}
