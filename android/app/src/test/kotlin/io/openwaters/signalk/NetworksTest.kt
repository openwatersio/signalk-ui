package io.openwaters.signalk

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class NetworksTest {
    private val networks = Networks<String>()

    @Test fun usesWifiWithoutInternetOverMobileData() {
        assertNull(networks.best)
        networks.usual = "mobile"
        assertEquals("mobile", networks.best)
        networks.nearby += "wifi"
        assertEquals("wifi", networks.best)
        networks.nearby -= "wifi"
        assertEquals("mobile", networks.best)
    }

    @Test fun prefersTheUsualOfTwoNearby() {
        networks.nearby += listOf("wifi", "ethernet")
        networks.usual = "ethernet"
        assertEquals("ethernet", networks.best)
    }

    @Test fun usesAVpnOverWifi() {
        networks.nearby += "wifi"
        networks.usual = "vpn"
        networks.isPrivate = true
        assertEquals("vpn", networks.best)
        networks.usual = null
        assertEquals("wifi", networks.best)
    }
}
