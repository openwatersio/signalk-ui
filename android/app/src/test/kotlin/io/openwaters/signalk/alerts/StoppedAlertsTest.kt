package io.openwaters.signalk.alerts

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StoppedAlertsTest {
    private val stopped = StoppedAlerts().apply { stop("anchor", AlertLevel.SOUNDING) }

    @Test fun staysStoppedWhileNothingGetsWorse() {
        assertTrue(stopped.staysStopped("anchor", AlertLevel.SOUNDING))
        assertTrue(stopped.staysStopped("anchor", AlertLevel.SOUNDING))
        assertFalse(stopped.staysStopped("depth", AlertLevel.SOUNDING))
    }

    @Test fun soundsAgainWhenItGetsWorse() {
        assertFalse(stopped.staysStopped("anchor", AlertLevel.REACHING_OUT))
        assertFalse(stopped.staysStopped("anchor", AlertLevel.REACHING_OUT))
    }

    @Test fun soundsAgainWhenItCalmedDownFirst() {
        assertTrue(stopped.staysStopped("anchor", AlertLevel.SHOWN))
        assertFalse(stopped.staysStopped("anchor", AlertLevel.SOUNDING))
    }

    @Test fun theNextOneIsNew() {
        stopped.forget("anchor")
        assertFalse(stopped.staysStopped("anchor", AlertLevel.SOUNDING))
    }
}
