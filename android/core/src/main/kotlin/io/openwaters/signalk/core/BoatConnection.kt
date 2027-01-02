package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.math.roundToLong

/**
 * One of the ways instruments reach Signal K, as an admin set it up.
 *
 * @property fields everything the server has about it. Saving a change sends all of it back, as Signal K replaces the whole.
 */
data class BoatConnection(val id: String, val fields: JsonObject) {
    val isEnabled get() = fields["enabled"].bool != false
    /** One with a pipeline of its own is set up by hand, in Signal K's settings file. */
    val isEditable get() = fields["editable"].bool != false

    /** The web UI's address for it. */
    val page get() = "$LIST_PAGE/${webPart(id)}"

    fun enabled(isEnabled: Boolean) = copy(fields = JsonObject(fields + ("enabled" to JsonPrimitive(isEnabled))))

    /** What to send to save it in place of the one with this ID. */
    val saved get() = JsonObject(fields + ("originalId" to JsonPrimitive(id)))

    /** How a connection is doing. */
    data class Health(val text: String, val isProblem: Boolean)

    /** What it connects to, and how. */
    val kind: String get() = ConnectionForm.titleOf(fields["type"].string, fields["options"]["type"].string)

    /** Whether it is to another Signal K server that may ask who this one is, and that it has no access to yet. */
    val lacksAccess: Boolean get() {
        val options = fields["options"]
        fun has(name: String) = !options[name].isBlank
        return ConnectionForm.takesToken(fields["type"].string, options["type"].string) && has("host") && has("port") && !has("token")
    }

    companion object {
        const val LIST_PAGE = "/settings/connections"
        const val ADD_PAGE = "$LIST_PAGE/new"

        fun from(json: JsonElement): BoatConnection? = BoatConnection(json["id"].string ?: return null, json as JsonObject)
    }
}

/**
 * How a connection is doing, from what the server last said about it.
 *
 * @param rate how many updates come in each second, once Signal K has said.
 */
fun Housekeeping.healthOf(connection: BoatConnection, rate: Double?): BoatConnection.Health {
    val status = statuses?.find { it.isConnection && it.id == connection.id }
    if (!connection.isEnabled) return BoatConnection.Health("Disabled", isProblem = false)
    if (status?.isError == true) return BoatConnection.Health(status.message.orEmpty(), isProblem = true)
    val flow = rate?.let { if (it == 0.0) "No data coming in" else "${it.roundToLong()} updates a second" }
    val text = listOf(flow, status?.message).filterNot { it.isNullOrEmpty() }.joinToString(" · ")
    return BoatConnection.Health(text.ifEmpty { connection.kind }, isProblem = rate == 0.0)
}
