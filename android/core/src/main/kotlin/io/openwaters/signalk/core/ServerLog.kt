package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement

/**
 * A line of the server's log.
 *
 * @property id tells it from every other line read over the same connection, also from one that says the same.
 */
data class LogLine(val time: String, val text: String, val isError: Boolean = false, val id: Long = 0) {
    companion object {
        /** The server colors its log for a terminal. */
        private val COLORS = Regex("\u001b\\[[0-9;]*m")

        /** @param data what a "LOG" event brings. */
        fun of(data: JsonElement?, id: Long = 0) =
            LogLine(data["ts"].string.orEmpty(), data["row"].string.orEmpty().replace(COLORS, "").trimEnd(), data["isError"].bool == true, id)
    }
}

/** How many lines are kept for someone who reads the log, as the web's src/server/connection.ts keeps. */
const val LOG_LINES = 1000

/**
 * The server's log as far as it was read.
 *
 * @property isLive whether new lines arrive. Without that, having no lines says nothing about the log.
 */
data class ServerLog(val lines: List<LogLine> = emptyList(), val isLive: Boolean = false)

/**
 * The lines about one plugin, as the web's src/plugins/log.ts finds them. The server labels what a plugin logs with its
 * package name or its own ID. Some lines, such as the rest of a crash report, have no label.
 */
fun List<LogLine>.about(packageName: String, pluginId: String?): List<LogLine> {
    val labels = listOfNotNull(packageName, pluginId).map { Regex("(^|[^\\w/-])${Regex.escape(it)}($|[^\\w/-])", RegexOption.IGNORE_CASE) }
    return filter { line -> labels.any { it.containsMatchIn(line.text) } }
}
