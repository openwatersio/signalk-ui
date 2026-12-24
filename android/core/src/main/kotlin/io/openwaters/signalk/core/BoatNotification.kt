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

    /** What it's about, in words: "Depth › Below transducer", or "Man overboard". */
    val subjectName: String
        get() = KNOWN[subject] ?: subject.split('.').let { if (it.size > 1) it.drop(1) else it }
            .joinToString(" › ", transform = ::pathName)

    /** Whether it's about something with a name of its own, which no metadata adds to. */
    val isKnown get() = subject in KNOWN

    /** Whether the server raised it because a value passed a limit. */
    val isFromLimit get() = source == "self.notificationhandler"

    /** Whether an alert can wait a moment for what is known about the value, since it says more then. An emergency never does. */
    val waitsForWords get() = level != UrgentLevel.EMERGENCY && !isKnown && (isFromLimit || message.isEmpty() || message.startsWith(subject))

    /** What it's about, by the name stored for the value when there is one. */
    fun subjectName(about: Meta?) = about?.displayName?.takeUnless { isKnown } ?: subjectName

    /** The headline for someone who sees the value as its metadata says: its message, the limit it passed, or what it's about. */
    fun title(about: Meta?): String {
        if (about == null) return title
        val name = subjectName(about)
        if (message.isEmpty() || message == subject) return name
        if (isFromLimit) limitInWords(about)?.let { return "$name $it" }
        return if (message.startsWith("$subject ")) name + message.drop(subject.length) else message
    }

    /** The server's own sentence for a limit, in the units the person sees. Nothing when the message is another one. */
    private fun limitInWords(about: Meta): String? {
        // The server writes out an end saved as null, and compares values with it as with 0.
        fun number(text: String) = if (text == "null") 0.0 else text.toDouble()
        fun words(number: Double) = BoatData.text(JsonPrimitive(number), about, subject)
        // The server starts it with the value's name, or its path when it has none.
        val start = listOfNotNull(about.displayName, subject).find { message.startsWith("$it ") } ?: return null
        val sentence = message.drop(start.length + 1)
        RANGE.matchEntire(sentence)?.destructured?.let { (from, to) ->
            val lower = number(from)
            val upper = number(to)
            return if (about.hasUnwordedLimit(lower, upper)) "between ${words(lower)} and ${words(upper)}" else null
        }
        val (how, end) = ONE_END.matchEntire(sentence)?.destructured ?: return null
        val number = number(end)
        val isLimit = about.hasUnwordedLimit(number.takeIf { how != "at or below" }, number.takeIf { how != "at or above" })
        return if (isLimit) "$how ${words(number)}" else null
    }

    /** The headline without anything known about the value: its message, or what it's about when it came without one. */
    val title: String
        get() = when {
            // The server's own message for a limit starts with the value's path when the value has no name.
            message.startsWith("$subject ") -> subjectName + message.drop(subject.length)
            else -> message.ifEmpty { subjectName }
        }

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

        /** As JavaScript writes one. */
        private const val NUMBER = """(-?(?:0|[1-9]\d*)(?:\.\d*[1-9])?(?:e[+-]\d+)?|null)"""
        private val RANGE = Regex("between $NUMBER and $NUMBER")
        private val ONE_END = Regex("(at or below|at or above|at) $NUMBER")

        internal fun keyOf(path: String, source: String?) = "$path ${source.orEmpty()}"

        /** Reads one from the value at its path. Nothing comes back for normal, nominal, a cleared one, or anything else. */
        fun read(path: String, value: JsonElement, timestamp: String? = null, source: String? = null): BoatNotification? {
            if (!path.startsWith(PREFIX) || HOUSEKEEPING.any(path::startsWith)) return null
            val level = UrgentLevel.entries.find { it.name.lowercase() == value["state"].string } ?: return null
            val status = value["status"]
            val id = value["id"].string?.ifEmpty { null }
            val hasSound = JsonPrimitive("sound") in value["method"].array
            val isSilenced = status["silenced"].bool == true
            val isAcknowledged = status["acknowledged"].bool == true
            // The server leaves both of its own flags on after an answer, and refuses to silence an emergency.
            val isOpen = id != null && !isAcknowledged
            return BoatNotification(
                path, source, id, level, value["message"].string.orEmpty().trim(), timestamp, value["createdAt"].string,
                hasSound, isSilenced, isAcknowledged, status["acknowledgedAt"].string,
                canSilence = isOpen && status["canSilence"].bool == true && hasSound && !isSilenced &&
                    level != UrgentLevel.EMERGENCY,
                canAcknowledge = isOpen && status["canAcknowledge"].bool == true,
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
