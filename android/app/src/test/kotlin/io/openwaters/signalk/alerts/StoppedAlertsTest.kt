package io.openwaters.signalk.alerts

import io.openwaters.signalk.core.UrgentLevel
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StoppedAlertsTest {
    private val stopped = StoppedAlerts().apply { stop("anchor", UrgentLevel.ALARM) }

    @Test fun staysStoppedWhileNothingGetsWorse() {
        assertTrue(stopped.staysStopped("anchor", UrgentLevel.ALARM))
        assertTrue(stopped.staysStopped("anchor", UrgentLevel.ALARM))
        assertFalse(stopped.staysStopped("depth", UrgentLevel.ALARM))
    }

    @Test fun soundsAgainWhenItGetsWorse() {
        assertFalse(stopped.staysStopped("anchor", UrgentLevel.EMERGENCY))
        assertFalse(stopped.staysStopped("anchor", UrgentLevel.EMERGENCY))
    }

    @Test fun soundsAgainWhenItCalmedDownFirst() {
        assertTrue(stopped.staysStopped("anchor", UrgentLevel.WARN))
        assertFalse(stopped.staysStopped("anchor", UrgentLevel.ALARM))
    }

    @Test fun theNextOneIsNew() {
        stopped.forget("anchor")
        assertFalse(stopped.staysStopped("anchor", UrgentLevel.ALARM))
    }
}
