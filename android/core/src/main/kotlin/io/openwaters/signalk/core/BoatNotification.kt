package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive

/** The levels that need someone, from least to most urgent, as Signal K names them. */
enum class UrgentLevel { ALERT, WARN, ALARM, EMERGENCY }

/** Something on the boat that needs someone, as Signal K reports it. */
data class BoatNotification(
    /** Where Signal K keeps it, such as notifications.environment.depth.belowTransducer. */
    val path: String,
    /** What raised it. Several sources can each raise one at the same path, and each ends on its own. */
    val source: String?,
    /** What answers are sent to. Missing when the server isn't managing notifications, and then it can't be answered. */
    val id: String?,
    val level: UrgentLevel,
    val message: String,
    /** When the server last changed it: when it reached this level, or when someone silenced it. */
    val timestamp: String?,
    /** When it was raised. Only some carry one. */
    val createdAt: String?,
    /** Whether it asks for sound. Silencing takes this away. */
    val hasSound: Boolean,
    val isSilenced: Boolean,
    val isAcknowledged: Boolean,
    val acknowledgedAt: String?,
    val canSilence: Boolean,
    val canAcknowledge: Boolean,
    /** Whether someone can end it here. Signal K allows that only for one raised through its notifications API. */
    val canClear: Boolean,
) {
    /** Tells it from every other one on this boat. */
    val key get() = keyOf(path, source)

    /** The path of the value it's about, which a limit's notification mirrors: environment.depth.belowTransducer. */
    val subject: String
        get() {
            val parts = path.removePrefix(PREFIX).split('.')
            // One raised through the server ends in its own id, which names nothing.
            return (if (parts.size > 1 && parts.last() == id) parts.dropLast(1) else parts).joinToString(".")
        }

    /** What it's about, in words: "Depth below transducer", or "Man overboard". */
    val subjectName get() = KNOWN[subject] ?: spokenName(subject)

    /** Whether it's about something with a name of its own, which no metadata adds to. */
    val isKnown get() = subject in KNOWN

    /** Whether the server raised it because a value passed a limit. */
    val isFromLimit get() = source == "self.notificationhandler"

    /** Whether an alert can wait a moment for what is known about the value, since it says more then. An emergency never does. */
    val waitsForWords get() = level != UrgentLevel.EMERGENCY && !isKnown && (isFromLimit || message.isEmpty())

    /** What it's about, by the name stored for the value when there is one. */
    fun subjectName(about: Meta?) = about?.displayName?.takeUnless { isKnown } ?: subjectName

    /** The headline for someone who sees the value as its metadata says: the limit it passed, its message, or what it's about. */
    fun title(about: Meta?) = about?.let(::limitSentence) ?: message.ifEmpty { subjectName(about) }

    /** Our own sentence for a limit, in the units the person sees. Nothing when the message isn't certainly the server's. */
    private fun limitSentence(about: Meta): String? {
        if (!isFromLimit) return null
        val limits = about.fields["zones"].array.filter { it["state"].string == level.name.lowercase() }
        if (limits.any { it["message"].string?.trim() == message }) return null
        for (limit in limits.filter { it["message"].string.isNullOrEmpty() }) {
            // The server takes an end stored as null for zero, so only one left out is open, and its sentence is kept.
            if (listOf(limit["lower"], limit["upper"]).any { it != null && it.number == null }) continue
            val lower = limit["lower"].number
            val upper = limit["upper"].number
            fun sentence(name: String, words: (Double) -> String) = when {
                lower == null -> if (upper == null) name else "$name at or below ${words(upper)}"
                upper == null -> "$name at or above ${words(lower)}"
                lower == upper -> "$name at ${words(lower)}"
                else -> "$name between ${words(lower)} and ${words(upper)}"
            }
            if (sentence(about.displayName ?: subject, ::plain).trim() == message) {
                return sentence(about.displayName.orEmpty().trim().ifEmpty { spokenName(subject) }) { BoatData.limitText(it, about, subject) }
            }
        }
        return null
    }

    /** The headline without anything known about the value: its message, or what it's about when it came without one. */
    val title get() = title(null)

    internal val raised get() = timeOf(createdAt ?: timestamp) ?: 0

    /** Whether it was raised apart from another at the same place. Most keep one id for good and carry no time, and don't show it. */
    fun isAnother(last: BoatNotification) = areDifferent(id, last.id) || areDifferent(createdAt, last.createdAt)

    private fun areDifferent(a: String?, b: String?) = a != null && b != null && a != b

    companion object {
        internal const val PREFIX = "notifications."

        /** Signal K's own business, such as someone asking for access. Admins see it from what the server tells them. */
        private val HOUSEKEEPING = listOf("notifications.security.", "notifications.server.")

        /** The names Signal K sets aside for emergencies, in words. */
        private val KNOWN = mapOf(
            "mob" to "Man overboard", "fire" to "Fire", "sinking" to "Sinking", "flooding" to "Flooding",
            "collision" to "Collision", "grounding" to "Grounding", "listing" to "Listing", "adrift" to "Adrift",
            "piracy" to "Piracy", "abandon" to "Abandon ship",
        )

        internal fun keyOf(path: String, source: String?) = "$path ${source.orEmpty()}"

        /**
         * How urgent a state is, or nothing when it's fine. Signal K passes on whatever a plugin sends, so one it doesn't have a
         * name for counts as a warning: something is wrong, and nobody knows how badly.
         */
        private fun levelOf(state: String): UrgentLevel? {
            val name = state.trim().lowercase()
            if (name in setOf("", "normal", "nominal")) return null
            return UrgentLevel.entries.find { it.name.lowercase() == name } ?: UrgentLevel.WARN
        }

        /** Reads one from the value at its path. Nothing comes back for normal, nominal, a cleared one, or one without a state. */
        fun read(path: String, value: JsonElement, timestamp: String? = null, source: String? = null): BoatNotification? {
            if (!path.startsWith(PREFIX) || HOUSEKEEPING.any(path::startsWith)) return null
            val level = levelOf(value["state"].string.orEmpty()) ?: return null
            val status = value["status"]
            val id = value["id"].string?.ifEmpty { null }
            val hasSound = JsonPrimitive("sound") in value["method"].array
            val isSilenced = status["silenced"].bool == true
            val isAcknowledged = status["acknowledged"].bool == true
            // The server leaves both of its own flags on after an answer, and refuses to silence an emergency. An alert only chimes once.
            val isOpen = id != null && !isAcknowledged
            return BoatNotification(
                path, source, id, level, value["message"].string.orEmpty().trim(), timestamp, value["createdAt"].string,
                hasSound, isSilenced, isAcknowledged, status["acknowledgedAt"].string,
                canSilence = isOpen && status["canSilence"].bool == true && hasSound && !isSilenced &&
                    (level == UrgentLevel.WARN || level == UrgentLevel.ALARM),
                canAcknowledge = isOpen && status["canAcknowledge"].bool == true,
                // Clearing can't be undone, so one that still waits for someone has to be acknowledged first.
                canClear = id != null && status["canClear"].bool == true && isAcknowledged,
            )
        }
    }
}

/** Everything on one boat that needs someone. */
class BoatNotifications private constructor(
    private val byKey: Map<String, BoatNotification>,
    /** The ones someone closed on this device, as last heard. Nothing changes on the boat. */
    private val closed: Map<String, BoatNotification>,
) {
    constructor() : this(emptyMap(), emptyMap())

    /** Each stays closed until it ends, gets more urgent, or is raised again. */
    fun isClosed(notification: BoatNotification) = notification.key in closed

    /** Closes one as someone saw it, which says nothing about a more urgent one heard since. */
    fun close(seen: BoatNotification): BoatNotifications {
        val now = byKey[seen.key] ?: seen
        return if (staysClosed(seen, now, isKnown = true)) BoatNotifications(byKey, closed + (seen.key to now)) else this
    }

    /** The list for a server that is about to send every one it has. */
    fun startOver() = BoatNotifications(emptyMap(), closed)

    private fun staysClosed(last: BoatNotification, next: BoatNotification, isKnown: Boolean) =
        !next.isAcknowledged && next.level <= last.level && !next.isAnother(last) &&
            // After a gap, one that changed may have ended and been raised again.
            (isKnown || next.timestamp == last.timestamp)

    /** The list after a delta, or the same object when nothing in it changed. */
    fun apply(delta: Delta): BoatNotifications {
        val next = byKey.toMutableMap()
        val nextClosed = closed.toMutableMap()
        for (update in delta.updates) {
            val source = update.source.ifEmpty { null }
            for (value in update.values) {
                if (!value.path.startsWith(BoatNotification.PREFIX)) continue
                val key = BoatNotification.keyOf(value.path, source)
                val notification = BoatNotification.read(value.path, value.value, update.timestamp, source)
                nextClosed[key]?.let { last ->
                    if (notification != null && staysClosed(last, notification, key in next)) nextClosed[key] = notification
                    else nextClosed.remove(key)
                }
                if (notification == null) next.remove(key) else next[key] = notification
            }
        }
        return if (next == byKey && nextClosed == closed) this else BoatNotifications(next, nextClosed)
    }

    /** Those nobody has acknowledged come first, then the most urgent, then the newest. */
    val ordered by lazy { byKey.values.sortedWith(ORDER) }

    /** The most urgent one nobody has acknowledged. */
    val mostUrgent get() = ordered.firstOrNull { !it.isAcknowledged }

    companion object {
        internal val ORDER = compareBy<BoatNotification> { it.isAcknowledged }
            .thenByDescending { it.level }
            .thenByDescending { it.raised }
            .thenBy { it.key }
    }
}
