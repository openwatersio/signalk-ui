package io.openwaters.signalk.server

import io.openwaters.signalk.core.string
import kotlinx.serialization.json.JsonArray
import java.io.OutputStream

// The files that connections and plugins record. Nothing is kept here: a page reads the list, and writes each file where it says as it arrives.

/** Where all of them are, in one zip. */
const val ALL_DATA_LOGS = "/skServer/ziplogs"

/** Where one of them is, by its name. */
fun Session.dataLog(name: String) = "/skServer/logfiles/${part(name)}"

/** Their names, the newest first. */
suspend fun Session.dataLogs(): List<String> = ask { ask ->
    (ask("/skServer/logfiles/", null, "GET") as? JsonArray ?: throw ServerError(200, "Signal K answered with something else.")).mapNotNull { it.string }
}.sortedDescending()

/**
 * Writes a download as it arrives, and ends when whoever asked has left the page.
 *
 * @return what the server says about it, which can have a name for it.
 */
suspend fun Session.download(path: String, into: OutputStream): String = reachable().receive(path) {
    it.body.byteStream().copyTo(into)
    it.header("Content-Disposition").orEmpty()
}
