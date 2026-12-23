package io.openwaters.signalk

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AgoTest {
    @Test fun aTimeTooFarAwayIsNoTime() {
        assertNull(ago("+999999999-12-31T23:59:59Z", 0))
        assertNull(ago("soon", 0))
        assertEquals("2 min ago", ago("1970-01-01T00:00:00Z", 120_000))
    }
}
