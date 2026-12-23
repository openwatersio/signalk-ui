package io.openwaters.signalk

import org.junit.Assert.assertEquals
import org.junit.Test

class NearbyTest {
    @Test fun writesAnAddressAsSomeoneWouldTypeIt() {
        assertEquals(listOf("http://aurora.local", "http://192.168.1.10"), urlsOf("http", listOf("Aurora.local", "192.168.1.10"), 80))
        assertEquals(listOf("https://aurora.local:3443"), urlsOf("https", listOf("aurora.local"), 3443))
    }

    @Test fun leavesOutWhatCannotBeUsed() {
        assertEquals(emptyList<String>(), urlsOf("http", emptyList(), 3000))
        assertEquals(emptyList<String>(), urlsOf("http", listOf("[2001:db8::7]"), 3000))
        assertEquals(listOf("http://[fd12::7]:3000"), urlsOf("http", listOf("[2001:db8::7]", "[fd12::7]"), 3000))
    }
}
