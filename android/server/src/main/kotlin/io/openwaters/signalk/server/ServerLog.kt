package io.openwaters.signalk.server

import io.openwaters.signalk.core.LOG_LINES
import io.openwaters.signalk.core.LogLine
import io.openwaters.signalk.core.ServerLog
import io.openwaters.signalk.core.bool
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.conflate
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.io.IOException
import kotlin.time.Duration.Companion.milliseconds

/**
 * The server's log: its recent lines, then each new one. The server sends them only to a connection that asks, so this
 * has one of its own that is open while the log is read.
 */
fun Session.serverLog(): Flow<ServerLog> = flow {
    var log = ServerLog()
    var next = 0L
    while (true) {
        try {
            val opened = withTimeoutOrNull(ATTEMPT_LIMIT_MS) { reachable().stream("subscribe=none&sendCachedValues=false&serverevents=all") }
            opened?.use { stream ->
                stream.send(JsonObject(mapOf("context" to JsonPrimitive("vessels.self"), "subscribe" to JsonArray(listOf(JsonObject(mapOf("path" to JsonPrimitive("log"))))))))
                // The server sends its recent lines again, so the first one it sends starts the log over. Until then the
                // lines from before stay, such as what a plugin said as the server went down.
                var isFirst = true
                log = log.copy(isLive = true)
                emit(log)
                for (message in stream.messages) {
                    // The server refuses its log to anyone but an admin, and says so on a connection that stays open.
                    if (message["errorMessage"] != null) break
                    val lines = when (message["type"].string) {
                        "LOG" -> ((if (isFirst) emptyList() else log.lines) + LogLine.of(message["data"], next++)).takeLast(LOG_LINES).also { isFirst = false }
                        "LOG_CLEARED" -> emptyList()
                        else -> continue
                    }
                    log = log.copy(lines = lines)
                    emit(log)
                }
            }
        } catch (_: IOException) {
            // It is tried again soon.
        }
        log = log.copy(isLive = false)
        emit(log)
        delay(Session.RETRY_MS.milliseconds)
    }
}.conflate().flowOn(line)

/**
 * Whether the server keeps any plugin's data log. While it doesn't, a plugin's own switch changes nothing. The server
 * keeps them unless its settings say otherwise.
 */
suspend fun Session.keepsPluginLogs(): Boolean {
    val settings = reachable().ask("/skServer/settings") as? JsonObject ?: throw ServerError(200, "Signal K answered with something else.")
    return settings["options"]["enablePluginLogging"].bool != false
}
