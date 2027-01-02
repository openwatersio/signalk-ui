package io.openwaters.signalk.core

import java.time.OffsetDateTime
import java.time.format.DateTimeParseException

/** How hard to try to reach someone, from least to most. */
enum class Attention { LISTED, SHOWN, ASKING, SOUNDING, REACHING_OUT }

/** How hard to try about one notification, and whether that may make a sound. */
data class Attempt(val attention: Attention, val makesSound: Boolean) {
    /** The same for a device that can't answer: one that arrives once, and never insists. */
    val plain get() = copy(attention = minOf(attention, Attention.SHOWN))
}

private class Step(val afterMs: Long, val attention: Attention)

/** Where each level starts and climbs to, with how long nobody has answered for. */
private val LADDER = mapOf(
    UrgentLevel.ALERT to listOf(Step(0, Attention.SHOWN)),
    UrgentLevel.WARN to listOf(Step(0, Attention.SHOWN), Step(60_000, Attention.ASKING), Step(300_000, Attention.SOUNDING)),
    UrgentLevel.ALARM to listOf(Step(0, Attention.SOUNDING), Step(60_000, Attention.REACHING_OUT)),
    UrgentLevel.EMERGENCY to listOf(Step(0, Attention.REACHING_OUT)),
)

/** Signal K never lets an emergency be silenced, whatever an instrument's own status says. */
private val BoatNotification.isAnswered get() = isAcknowledged || isSilenced && level != UrgentLevel.EMERGENCY

/** How hard to try, so long after its climb started. */
internal fun BoatNotification.attemptAfter(ms: Long): Attempt {
    if (isAcknowledged) return Attempt(Attention.LISTED, makesSound = false)
    // Nothing takes the sound off an emergency but an answer.
    if (level != UrgentLevel.EMERGENCY && (!hasSound || isSilenced)) return Attempt(Attention.SHOWN, makesSound = false)
    val steps = LADDER.getValue(level)
    return Attempt((steps.lastOrNull { ms >= it.afterMs } ?: steps.first()).attention, makesSound = true)
}

/** When each notification's climb started on this device. See docs/specs/notifications.md#the-clock. Times are in milliseconds. */
class Climbs private constructor(private val byKey: Map<String, Climb>) {
    constructor() : this(emptyMap())

    private data class Climb(
        val level: UrgentLevel,
        val isAnswered: Boolean,
        /** When it started, by this device's clock. */
        val since: Long,
        /** When the server last said it was raised, by the boat's clock. */
        val says: String?,
        /** Set while it isn't listed. */
        val gone: Gone? = null,
    )

    /**
     * @param until when to forget it.
     * @param isAway it may only be missing because the connection opened again.
     */
    private data class Gone(val until: Long, val isAway: Boolean)

    /**
     * The climbs for what is listed now, or the same object when nothing changed. A climb starts when the notification was
     * raised, if the server says so, and otherwise when this device first saw it.
     *
     * @param boatAhead how far the boat's clock is ahead of this device's. A boat's computer can be days out until it has GPS.
     * @param cameBack the connection has just opened, which empties the list.
     */
    fun follow(listed: List<BoatNotification>, now: Long, boatAhead: Long = 0, cameBack: Boolean = false): Climbs {
        val next = mutableMapOf<String, Climb>()
        for (n in listed) {
            val last = byKey[n.key]?.takeUnless { it.gone != null && it.gone.until <= now }
            // An answer only goes when the priority changes, it ends or the server restarts, and then nobody has been asked yet.
            val goesOn = last != null && last.level == n.level && (n.isAnswered || !last.isAnswered)
            // Only a limit's timestamp says when it was raised, since a source that repeats itself sends a new one each time.
            val changedAt = n.timestamp.takeIf { n.isFromLimit }
            val says = n.createdAt ?: changedAt
            if (goesOn && last.isAnswered == n.isAnswered && last.says == says && last.gone == null) {
                next[n.key] = last
                continue
            }
            // A created time says when it was first raised, and not when its priority changed or its answer was forgotten.
            val time = timeOf(if (last != null && !goesOn) changedAt else says)
            // One no later than the last is from before the change, or from a boat whose clock went back when it restarted.
            val isLater = last == null || time != null && timeOf(last.says)?.let { time > it } == true
            // While the connection was away it may have ended and been raised again, which only a later time gives away.
            val isSame = goesOn && !(last.gone?.isAway == true && isLater)
            val raised = time?.takeIf { isLater }?.minus(boatAhead) ?: now
            next[n.key] = Climb(n.level, n.isAnswered, if (isSame) last.since else minOf(raised, now), says)
        }
        for ((key, last) in byKey) {
            if (key in next) continue
            // One that ended may only be a value that hovers at its limit.
            val gone = last.gone ?: Gone(now + if (cameBack) BACK_MS else HOVER_MS, isAway = cameBack)
            if (gone.until > now) next[key] = last.copy(gone = gone)
        }
        return if (next == byKey) this else Climbs(next)
    }

    internal fun since(notification: BoatNotification) = byKey[notification.key]?.since

    fun attempt(notification: BoatNotification, now: Long) = notification.attemptAfter(now - (since(notification) ?: now))

    /** When to try harder, if nobody answers. */
    fun nextStep(notification: BoatNotification, now: Long): Long? {
        val since = since(notification) ?: return null
        if (!attempt(notification, now).makesSound) return null
        return LADDER.getValue(notification.level).map { since + it.afterMs }.firstOrNull { it > now }
    }

    private companion object {
        /** A value that hovers at its limit ends and starts its notification over and over. */
        const val HOVER_MS = 60_000L
        /** After Signal K was away it sends everything again, and an instrument can take a while to repeat itself. */
        const val BACK_MS = 5 * 60_000L
    }
}

/** Reads a time the server sent, in milliseconds. One without its zone says nothing. */
fun timeOf(text: String?): Long? = try {
    text?.let { OffsetDateTime.parse(it).toInstant().toEpochMilli() }
} catch (_: DateTimeParseException) {
    null
} catch (_: ArithmeticException) { // A year too far away for milliseconds.
    null
}
