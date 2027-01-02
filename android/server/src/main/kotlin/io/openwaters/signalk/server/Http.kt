package io.openwaters.signalk.server

import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import io.openwaters.signalk.core.text
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.channels.ReceiveChannel
import kotlinx.coroutines.channels.trySendBlocking
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import java.io.IOException
import kotlin.coroutines.resumeWithException

/** The server's refusal, in its own words when it gave any. */
class ServerError(val status: Int, message: String) : IOException(message)

/** What someone is told when what answered can't have been Signal K, such as a proxy's page. */
internal fun notSignalK() = ServerError(200, "Signal K answered with something else.")

/** Everyone has the dashboards that were saved for them, but this person's own couldn't be taken away and still show in their place. */
class OwnDashboardsStay(val why: IOException) : IOException(why.message, why)

/** One server at one address, as whoever holds the token. */
internal class Http(private val client: OkHttpClient, val url: String, private val token: String? = null) {
    private fun request(path: String) = Request.Builder().url(url + path).header("Accept", "application/json")
        .apply { token?.let { header("Authorization", "Bearer $it") } }

    /**
     * The answer. Some endpoints answer in plain text, which comes back as a string.
     *
     * @param limitMs how long the server may take over its answer, where that is longer than for most requests.
     */
    suspend fun ask(path: String, body: JsonElement? = null, method: String = if (body == null) "GET" else "POST", limitMs: Long? = null): JsonElement {
        val client = if (limitMs == null) client else client.newBuilder().readTimeout(java.time.Duration.ofMillis(limitMs)).build()
        val content = if (method == "GET") null else body?.text?.toRequestBody("application/json".toMediaType()) ?: "".toRequestBody()
        val request = request(path).method(method, content)
        val (status, text) = client.newCall(request.build()).answer()
        val json = parse(text) ?: JsonPrimitive(text)
        if (status !in 200..299) throw ServerError(status, messageFrom(json).ifEmpty { "Signal K answered with an error ($status)." })
        return json
    }

    /** Opens the live stream with nothing on it yet. */
    suspend fun stream(query: String): Stream {
        val messages = Channel<JsonElement>(256)
        val opened = CompletableDeferred<Unit>()
        val socket = client.newWebSocket(
            request("/signalk/v1/stream?$query").build(),
            object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    opened.complete(Unit)
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    // The server also sends warnings as plain text.
                    (parse(text) as? JsonObject)?.let(messages::trySendBlocking)
                }

                override fun onClosing(webSocket: WebSocket, code: Int, reason: String) {
                    webSocket.close(1000, null)
                    messages.close()
                }

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    opened.completeExceptionally(t)
                    messages.close()
                }
            },
        )
        try {
            opened.await()
        } catch (error: Throwable) {
            socket.cancel()
            throw error
        }
        return Stream(socket, messages)
    }

    private fun messageFrom(json: JsonElement) =
        json["message"].string ?: json["error"].string ?: json.string?.takeIf { !it.startsWith("<") }.orEmpty()
}

internal class Stream(private val socket: WebSocket, private val channel: Channel<JsonElement>) : AutoCloseable {
    /** What the server sends. It ends when the connection does. */
    val messages: ReceiveChannel<JsonElement> get() = channel

    fun send(message: JsonElement) = socket.send(message.text)

    override fun close() {
        channel.cancel()
        socket.cancel()
    }
}

private fun parse(text: String): JsonElement? = try {
    Json.parseToJsonElement(text)
} catch (_: SerializationException) {
    null
}

private suspend fun Call.answer(): Pair<Int, String> = suspendCancellableCoroutine { waiting ->
    waiting.invokeOnCancellation { cancel() }
    enqueue(object : Callback {
        override fun onFailure(call: Call, e: IOException) = waiting.resumeWithException(e)
        override fun onResponse(call: Call, response: Response) {
            val answer = runCatching { response.use { it.code to it.body.string() } }
            waiting.resumeWith(answer)
        }
    })
}
