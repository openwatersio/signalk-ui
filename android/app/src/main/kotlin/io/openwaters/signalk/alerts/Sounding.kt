package io.openwaters.signalk.alerts

import io.openwaters.signalk.core.UrgentLevel

/**
 * Whose turn it is to sound. Android plays one alert at a time, so any other ends the one that should go on until someone
 * answers, which then has to be posted again. Until it has been, others come up silently, or a steady run of them could keep
 * it quiet for good.
 */
class Sounding {
    /** Those that go on until someone answers, oldest first. */
    private val insisting = linkedMapOf<String, UrgentLevel>()
    /** Those that came up silently since the sound was last given back. */
    private val quiet = linkedMapOf<String, UrgentLevel>()

    /** The sound has to be given back soon, by posting what [giveBack] says. */
    var isOwed = false
        private set

    /** One wants to sound. Says whether it may. If not, it sounds in place of the others if they end before their turn. */
    fun wants(tag: String, priority: UrgentLevel, insists: Boolean): Boolean {
        val most = insisting.filterKeys { it != tag }.values.maxOrNull()
        val may = !isOwed || most == null || priority > most
        if (insists) insisting[tag] = priority
        if (may) quiet.remove(tag) else if (!insists) quiet[tag] = priority
        if (insisting.isNotEmpty()) isOwed = true
        return may
    }

    /** It ended, or someone stopped it. */
    fun ended(tag: String) {
        quiet.remove(tag)
        if (insisting.remove(tag) != null) isOwed = true
    }

    /** Something else made a sound. */
    fun interrupted() {
        if (insisting.isNotEmpty()) isOwed = true
    }

    /** The one to post now: the newest of the most urgent that insist, or else of those that came up silently. */
    fun giveBack(): String? {
        isOwed = false
        val next = insisting.ifEmpty { quiet }.entries.sortedBy { it.value }.lastOrNull()?.key
        quiet.clear()
        return next
    }
}
