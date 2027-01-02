package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** What Signal K logs, and which of its parts log more. The web's page is src/pages/ServerLogPage.tsx. */
object ServerLogging {
    /** As many lines as the web keeps. */
    const val LIMIT = 1000

    /** One thing the server logged, at a time written as the server wrote it. */
    data class Line(val time: String, val text: String, val isError: Boolean = false)

    /** Which parts of Signal K log more than usual, named the way the server names them, such as signalk-server:api:course. */
    data class Debug(val enabled: List<String> = emptyList(), val isRemembered: Boolean = false) {
        /** What it is once a part is turned on or off. */
        fun setting(part: String, isEnabled: Boolean) =
            copy(enabled = if (!isEnabled) enabled.filter { it != part } else if (part in enabled) enabled else enabled + part)

        /** What the server takes for the whole list. */
        fun body(part: String, isEnabled: Boolean): JsonElement =
            JsonObject(mapOf("value" to JsonPrimitive(setting(part, isEnabled).enabled.joinToString(","))))

        /** What leads to them says how many log more. */
        val line get() = if (enabled.isEmpty()) "Useful when reporting a problem" else "For ${enabled.size} ${if (enabled.size == 1) "part" else "parts"} of Signal K"

        /** The parts to list. Ones turned on by hand may not be known to the server yet. */
        fun parts(known: List<String>, matching: String = ""): List<String> =
            (enabled + known).distinct().filter { it.contains(matching.trim(), ignoreCase = true) }.sorted()
    }

    /** What the server says on its stream that these pages show. */
    sealed interface Event {
        data class Logged(val line: Line) : Event
        data object Cleared : Event
        data class Debugging(val debug: Debug) : Event

        companion object {
            /** Null for anything else the server says. */
            fun from(message: JsonElement): Event? {
                val data = message["data"]
                return when (message["type"].string) {
                    "LOG" -> data["row"].string?.let { Logged(Line(data["ts"].string.orEmpty(), plain(it), data["isError"].bool == true)) }
                    "LOG_CLEARED" -> Cleared
                    "DEBUG_SETTINGS" -> Debugging(Debug(data["debugEnabled"].string.orEmpty().split(',').filter { it.isNotEmpty() }.distinct(), data["rememberDebug"].bool == true))
                    else -> null
                }
            }
        }
    }

    private val COLORS = Regex("\u001b\\[[0-9;]*m")

    /** The server colors what it logs for a terminal. */
    fun plain(row: String) = row.replace(COLORS, "").trimEnd()

    /** The lines with one more, without the oldest once there are too many. */
    fun adding(line: Line, lines: List<Line>) = (lines + line).takeLast(LIMIT)
}
