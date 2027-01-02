package io.openwaters.signalk.server

import io.openwaters.signalk.core.string
import kotlinx.serialization.json.JsonArray
import java.io.InputStream

// The files that connections and plugins record. Nothing is kept: a page reads the list, and hands each file on as it arrives.

/** Where all of them are, in one zip. */
const val ALL_DATA_LOGS = "/skServer/ziplogs"

/** Where one of them is, by its name. */
fun Session.dataLog(name: String) = "/skServer/logfiles/${part(name)}"

/** Their names, the newest first. */
suspend fun Session.dataLogs(): List<String> = ask { ask ->
    (ask("/skServer/logfiles/", null, "GET") as? JsonArray ?: throw ServerError(200, "Signal K answered with something else.")).mapNotNull { it.string }
}.sortedDescending()

/** What the server says about a download, which can have a name for it. None of it is read. */
suspend fun Session.dispositionOf(path: String): String = reachable().receive(path) { it.header("Content-Disposition").orEmpty() }

/** Ends when whoever asked has left the page. [read] is called away from the main thread, and may block. */
suspend fun Session.download(path: String, read: (InputStream) -> Unit) = reachable().receive(path) { read(it.body.byteStream()) }
