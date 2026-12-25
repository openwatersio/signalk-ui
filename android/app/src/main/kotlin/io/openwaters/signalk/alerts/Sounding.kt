package io.openwaters.signalk.alerts

import io.openwaters.signalk.core.UrgentLevel

/**
 * Whose turn it is to sound. Android plays one alert at a time, so any other ends the sound of the one before it, and it
 * mutes one that comes too soon after the last. Without turns, a warning could keep an alarm or an emergency quiet.
 *
 * Times are the phone's, in milliseconds since it started.
 */
class Sounding {
    private data class One(val priority: UrgentLevel, val level: AlertLevel) : Comparable<One> {
        override fun compareTo(other: One) = compareValuesBy(this, other, { it.priority }, { it.level })
    }

    /** Those that go on until someone answers, oldest first. */
    private val insisting = linkedMapOf<String, One>()
    /** Those that came up silently and may still get a turn. */
    private val quiet = linkedMapOf<String, One>()
    /** The alarm that sounded last, until when nothing less urgent may end its sound. */
    private var ringing: Triple<String, One, Long>? = null
    private var soundedAt: Long? = null
    /** When one that insists last got the sound. */
    private var insistedAt: Long? = null

    /** Someone has to sound soon, by posting what [giveBack] says. */
    var isOwed = false
        private set

    /** One wants to sound. Says whether it may. If not, it may get its turn in [giveBack]. */
    fun wants(tag: String, priority: UrgentLevel, level: AlertLevel, now: Long): Boolean {
        val one = One(priority, level)
        val insists = level == AlertLevel.REACHING_OUT
        val isTooSoon = soundedAt?.let { now - it < GAP } == true
        // Someone may have looked at one that insists, which ends its sound without a word, so now and then another may sound.
        val isBehind = (isOwed || insistedAt?.let { now - it < HOLD } == true) && insisting.any { it.key != tag && it.value >= one }
        val isUnderAlarm = isUnderAlarm(tag, one, now)
        val may = !isTooSoon && !isBehind && !isUnderAlarm
        if (insists) insisting[tag] = one
        if (!may && !insists) quiet[tag] = one
        if (may) sounded(tag, one, now)
        // One that insists sounds again after any other, which also tells whoever ended its sound that there is more.
        if (insisting.isNotEmpty() || isTooSoon && !isUnderAlarm) isOwed = true
        return may
    }

    /**
     * How long new words of one that insists have to wait, since posting them starts its sound over. It has until [RING] after
     * its last new words, and never comes so soon after a sound that Android would mute it.
     */
    fun untilNewWords(wordedAt: Long, now: Long) = maxOf(wordedAt + RING, (soundedAt ?: 0) + GAP) - now

    /** It ended, or someone stopped it. */
    fun ended(tag: String) {
        quiet.remove(tag)
        if (insisting.remove(tag) != null && (insisting.isNotEmpty() || quiet.isNotEmpty())) isOwed = true
        if (ringing?.first == tag) {
            ringing = null
            if (quiet.isNotEmpty()) isOwed = true
        }
    }

    /** Something else made a sound. */
    fun interrupted(now: Long) {
        soundedAt = now
        if (insisting.isNotEmpty()) isOwed = true
    }

    /** The one to post now: the newest of the most urgent that insist, or else of those that came up silently. */
    fun giveBack(now: Long): String? {
        isOwed = false
        val (tag, one) = insisting.ifEmpty { quiet }.entries.sortedBy { it.value }.lastOrNull() ?: return null
        if (isUnderAlarm(tag, one, now)) return null
        sounded(tag, one, now)
        // The rest stay quiet, unless this one goes on until someone answers. They were never heard then, so they come after it.
        if (insisting.isEmpty()) quiet.clear()
        return tag
    }

    private fun isUnderAlarm(tag: String, one: One, now: Long) =
        ringing?.let { (other, alarm, until) -> other != tag && now < until && alarm > one } == true

    private fun sounded(tag: String, one: One, now: Long) {
        quiet.remove(tag)
        soundedAt = now
        if (one.level == AlertLevel.REACHING_OUT) insistedAt = now
        ringing = if (one.level == AlertLevel.SOUNDING) Triple(tag, one, now + RING) else null
    }

    companion object {
        /** Android mutes a sound that comes within a second of the app's last one. */
        const val GAP = 1200L
        /** How long one that insists sounds before another may end it for a moment. */
        const val HOLD = 10_000L
        /** Long enough to be woken by. One that nobody answers insists after a minute. */
        const val RING = 30_000L
    }
}
