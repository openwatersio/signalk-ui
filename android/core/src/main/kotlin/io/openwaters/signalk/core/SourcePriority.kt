package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.math.abs
import kotlin.math.roundToLong

/** Sources that report the same values, as Signal K sees them now, merged with the groups someone saved. */
data class SourceGroup(
    val id: String,
    /** The saved group it is, when someone has put it in order before. */
    val savedId: String? = null,
    /** Which to prefer, first to last. */
    val sources: List<String>,
    val paths: List<String> = emptyList(),
    /** Whether its order is set aside, so that Signal K takes whichever source reports. */
    val isInactive: Boolean = false,
) {
    /** What it reports, by name: a few, and a count of the rest. */
    val title: String
        get() {
            val names = paths.map(::pathName).distinct()
            return when (names.size) {
                0 -> "No values yet"
                1, 2 -> names.joinToString(" and ")
                3 -> "${names[0]}, ${names[1]}, and ${names[2]}"
                else -> "${names[0]}, ${names[1]} and ${names.size - 2} more"
            }
        }

    companion object {
        /** Every group in the server's list, or null for something that isn't one. */
        fun all(json: JsonElement) = (json as? JsonArray)?.mapNotNull { group ->
            val id = group["id"].string ?: return@mapNotNull null
            val sources = group["sources"] as? JsonArray ?: return@mapNotNull null
            SourceGroup(
                id, group["matchedSavedId"].string, sources.mapNotNull { it.string }, group["paths"].array.mapNotNull { it.string },
                isInactive = group["inactive"].bool == true,
            )
        }
    }
}

/**
 * Which source wins when several report the same thing, as the server keeps it: its groups, the orders single values have of
 * their own, and its defaults. Saving replaces all three, so what this app doesn't show goes back as it came.
 */
object Priorities {
    /** How long Signal K waits for a source before it uses the next one, when the server has none saved. */
    const val DEFAULT_DELAY = 15_000L

    /** Milliseconds before the next source is used. */
    fun delayOf(saved: JsonElement) = saved["defaults"]["fallbackMs"].number?.let(::whole) ?: DEFAULT_DELAY

    /** The longest delay, which is the largest whole number JSON carries exactly. */
    private const val LONGEST = 9_007_199_254_740_991.0

    private fun whole(delay: Double) = if (delay.isFinite() && abs(delay) <= LONGEST) delay.roundToLong() else null

    /** How many values have an order of their own, which only the standard admin UI changes. */
    fun overridesOf(saved: JsonElement) = saved["overrides"].fields.size

    /**
     * Seconds as someone typed them, in milliseconds, or null unless it is more than none. A phone's number pad has a comma for
     * the decimal point where that is how numbers are written.
     */
    fun delay(typed: String): Long? {
        val seconds = typed.trim().replace(',', '.').toDoubleOrNull()?.takeIf { it.isFinite() } ?: return null
        return whole(seconds * 1000)?.takeIf { it > 0 }
    }

    /** Seconds to show for a delay, without a fraction it doesn't have. */
    fun seconds(delay: Long) = if (delay % 1000 == 0L) (delay / 1000).toString() else (delay / 1000.0).toString()

    /** The list with one of its items a place earlier or later, or as it was at either end. */
    fun <T> move(list: List<T>, from: Int, by: Int): List<T> {
        val to = from + by
        if (from !in list.indices || to !in list.indices) return list
        return list.toMutableList().apply { add(to, removeAt(from)) }
    }

    /**
     * What to save. A group someone changed here goes to the server as it is now. A saved group nobody touched goes back as it
     * was saved, and not as Signal K sees it now, which can have sources that turned up since. One Signal K found by itself but
     * nobody has ordered stays unsaved, so it keeps working the way it does now.
     *
     * @param changed the ids of the groups someone changed.
     * @param delay milliseconds before the next source is used, when someone changed that.
     */
    fun toServer(saved: JsonElement, groups: List<SourceGroup>, changed: Set<String>, delay: Long?): JsonObject {
        val edited = groups.filter { it.id in changed }.associate { group ->
            (group.savedId ?: group.id) to JsonObject(buildMap {
                put("id", JsonPrimitive(group.savedId ?: group.id))
                put("sources", JsonArray(group.sources.map(::JsonPrimitive)))
                if (group.isInactive) put("inactive", JsonPrimitive(true))
            })
        }
        val before = saved["groups"].array
        val kept = before.mapNotNull { it["id"].string }.toSet()
        val all = before.map { edited[it["id"].string] ?: it } + edited.filterKeys { it !in kept }.values
        return JsonObject(mapOf(
            "groups" to JsonArray(all),
            "overrides" to (saved["overrides"] ?: JsonObject(emptyMap())),
            "defaults" to JsonObject(saved["defaults"].fields + listOfNotNull(delay?.let { "fallbackMs" to JsonPrimitive(it) })),
        ))
    }
}
