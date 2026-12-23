package io.openwaters.signalk.alerts

/** The alerts someone stopped on this phone while the boat goes on raising them. Each stays stopped until it gets worse. */
class StoppedAlerts {
    /** The level each was at last, so one that calms down and then gets worse again counts. */
    private val levels = mutableMapOf<String, AlertLevel>()

    fun stop(tag: String, level: AlertLevel) {
        levels[tag] = level
    }

    /** Says whether one that is now at a level is still stopped. */
    fun staysStopped(tag: String, level: AlertLevel): Boolean {
        val last = levels[tag] ?: return false
        if (level > last) levels.remove(tag) else levels[tag] = level
        return level <= last
    }

    /** It ended on the boat, so the next one is new. */
    fun forget(tag: String) {
        levels.remove(tag)
    }
}
