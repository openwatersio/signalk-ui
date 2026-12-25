package io.openwaters.signalk.alerts

import io.openwaters.signalk.core.UrgentLevel

/**
 * The alerts someone stopped on this phone while the boat goes on raising them. Each stays stopped
 * until its priority rises. Going unanswered for longer doesn't bring it back, since someone here has seen it.
 */
class StoppedAlerts {
    /** The priority each had last, so one that calms down and then gets worse again counts. */
    private val levels = mutableMapOf<String, UrgentLevel>()

    fun stop(tag: String, level: UrgentLevel) {
        levels[tag] = level
    }

    /** Says whether one that now has a priority is still stopped. */
    fun staysStopped(tag: String, level: UrgentLevel): Boolean {
        val last = levels[tag] ?: return false
        if (level > last) levels.remove(tag) else levels[tag] = level
        return level <= last
    }

    /** It ended on the boat, so the next one is new. */
    fun forget(tag: String) {
        levels.remove(tag)
    }
}
