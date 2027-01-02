package io.openwaters.signalk.server

import io.openwaters.signalk.core.ServerLogging
import io.openwaters.signalk.core.bool
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.io.IOException

// What Signal K logs. Nothing is kept: a page hears it while it is open.

private const val SETTINGS = "/skServer/settings"
private val ASK_FOR_LOG = Json.parseToJsonElement("""{"context":"vessels.self","subscribe":[{"path":"log"}]}""")

private fun other() = ServerError(200, "Signal K answered with something else.")

/**
 * What the server logs and which parts log more, until nobody collects it or the connection ends. The server says both only on
 * a stream of its own kind, which is open meanwhile.
 *
 * @param lines whether to hear the log itself. It is cleared once the server speaks, since it sends the lines it still has again.
 */
fun Session.serverLogging(lines: Boolean): Flow<ServerLogging.Event> = flow {
    val http = reachable()
    val opened = withTimeoutOrNull(ATTEMPT_LIMIT_MS) { http.stream("subscribe=none&sendCachedValues=false&serverevents=all") } ?: throw IOException("Can’t reach Signal K.")
    opened.use { stream ->
        if (lines) stream.send(ASK_FOR_LOG)
        // What a page has stays until then, through a slow connection or a refusal.
        var isFresh = lines
        for (message in stream.messages) {
            if (isFresh) emit(ServerLogging.Event.Cleared)
            isFresh = false
            ServerLogging.Event.from(message)?.let { emit(it) }
        }
    }
}

/** Every part of Signal K that can log more. */
suspend fun Session.debugParts(): List<String> = ask { ask -> (ask("/skServer/debugKeys", null, "GET") as? JsonArray ?: throw other()).mapNotNull { it.string } }

/** Replaces the whole list. The server answers on its stream. */
suspend fun Session.setDebug(body: JsonElement) {
    ask { it("/skServer/debug", body, "POST") }
}

suspend fun Session.rememberDebug(remembers: Boolean) {
    ask { it("/skServer/rememberDebug", JsonObject(mapOf("value" to JsonPrimitive(remembers))), "POST") }
}

suspend fun Session.clearServerLog() {
    ask { it("/skServer/log", null, "DELETE") }
}

/** Whether each request from a page or app is logged. It is unless someone turned it off. */
suspend fun Session.logsRequests(): Boolean = ask { ask -> (ask(SETTINGS, null, "GET") as? JsonObject ?: throw other())["options"]["accessLogging"].bool != false }

/** Takes effect when Signal K restarts. */
suspend fun Session.logRequests(logs: Boolean) = ask { ask ->
    val before = era
    ask(SETTINGS, JsonObject(mapOf("options" to JsonObject(mapOf("accessLogging" to JsonPrimitive(logs))))), "PUT")
    if (era == before) keepHouse { it.needsRestart("Server log") }
}
