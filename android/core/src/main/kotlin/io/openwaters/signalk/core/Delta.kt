package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject

/** A message about what changed on a boat, or on something it hears. */
class Delta(val context: String?, val updates: List<Update>) {
    class Update(
        /** What sent it. Empty when the update doesn't say. */
        val source: String,
        val timestamp: String?,
        val values: List<Value>,
        val meta: List<Pair<String, JsonObject>>,
    )

    class Value(
        val path: String,
        val value: JsonElement,
        /** The server stopped hearing it, and sends null in its place. */
        val isTimedOut: Boolean,
        /** The time of the last reading before it stopped. */
        val lastTimestamp: String? = null,
        /** What it was before it stopped, where the server says. */
        val lastValue: JsonElement? = null,
    )

    companion object {
        fun from(json: JsonElement) = Delta(
            context = json["context"].string,
            updates = json["updates"].array.map { update ->
                Update(
                    source = update["\$source"].string ?: olderName(update["source"]),
                    timestamp = update["timestamp"].string,
                    values = update["values"].array.mapNotNull { entry ->
                        entry["path"].string?.let { Value(it, entry["value"] ?: JsonNull, isTimedOut(entry), lastTimestamp(entry), lastValue(entry)) }
                    },
                    meta = update["meta"].array.mapNotNull { entry ->
                        val fields = entry["value"] as? JsonObject ?: return@mapNotNull null
                        entry["path"].string?.let { it to fields }
                    },
                )
            },
        )

        /** The `$source` the server would give an update that names its source the older way. */
        private fun olderName(source: JsonElement?) =
            listOf(source["label"].string, source["src"].string ?: source["talker"].string)
                .filter { !it.isNullOrEmpty() }.joinToString(".")
    }
}

/** The server marks a value it stopped hearing with a state. */
internal fun isTimedOut(node: JsonElement) = node["state"]["timedOut"].bool == true

internal fun lastTimestamp(node: JsonElement) = node["state"]["lastValue"]["timestamp"].string

internal fun lastValue(node: JsonElement) = if (isTimedOut(node)) node["state"]["lastValue"]["value"] else null
