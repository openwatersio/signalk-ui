package io.openwaters.signalk.alerts

import io.openwaters.signalk.core.UrgentLevel

/**
 * Which alert has the sound. Android plays one at a time, so while one sounds until someone answers, the others come up
 * silently. Otherwise each would cut it off, and a steady run of them could keep it quiet.
 */
class Sounding {
    private data class One(val priority: UrgentLevel, val insists: Boolean)

    /** Those that still have a sound to make, oldest first. */
    private val waiting = linkedMapOf<String, One>()

    /** Notes one that wants to make a sound, and says whether it may now. */
    fun wants(tag: String, priority: UrgentLevel, insists: Boolean): Boolean {
        waiting.remove(tag)
        val mayNow = insists || waiting.values.none { it.insists }
        if (insists || !mayNow) waiting[tag] = One(priority, insists)
        return mayNow
    }

    fun isWaiting(tag: String) = tag in waiting

    /** One that ended, or that someone stopped. Says whether it had the sound, which is then free for another. */
    fun ended(tag: String) = waiting.remove(tag)?.insists == true

    /** The one to sound next: the newest of the most urgent. One that doesn't insist gets its sound once. */
    fun next(): String? {
        val insists = waiting.values.any { it.insists }
        val tag = waiting.entries.filter { it.value.insists == insists }.sortedBy { it.value.priority }.lastOrNull()?.key ?: return null
        // The sound of the most urgent speaks for the rest.
        if (!insists) waiting.clear()
        return tag
    }
}
