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
    val kind: String get() {
        val type = fields["type"].string ?: return ""
        if (type == "FileStream") return "Playback from a file"
        val (title, ways) = KINDS[type] ?: return type
        return listOfNotNull(title, ways[fields["options"]["type"].string]).joinToString(" · ")
    }

    companion object {
        const val LIST_PAGE = "/settings/connections"
        const val ADD_PAGE = "$LIST_PAGE/new"

        fun from(json: JsonElement): BoatConnection? = BoatConnection(json["id"].string ?: return null, json as JsonObject)

        private val KINDS: Map<String, Pair<String, Map<String, String>>> = mapOf(
            "NMEA2000" to ("NMEA 2000" to mapOf(
                "ngt-1-canboatjs" to "Actisense NGT-1, over USB",
                "ikonvert-canboatjs" to "Digital Yacht iKonvert, over USB",
                "ydwg02-usb-canboatjs" to "Yacht Devices YDNU-02 or YDWG-02, over USB",
                "ydwg02-canboatjs" to "Yacht Devices YDWG-02 or YDEN-02, over TCP",
                "ydwg02-udp-canboatjs" to "Yacht Devices YDWG-02 or YDEN-02, over UDP",
                "navlink2-tcp-canboatjs" to "Digital Yacht NavLink 2, over TCP",
                "w2k-1-n2k-ascii-canboatjs" to "Actisense W2K-1, N2K ASCII",
                "w2k-1-n2k-actisense-canboatjs" to "Actisense W2K-1, Actisense format",
                "canbus-canboatjs" to "CAN bus on Signal K’s computer (SocketCAN)",
                "maretron-ipg-canboatjs" to "Maretron IPG100, over TCP",
                "n2k-ip-gateway-canboatjs" to "Another gateway, over TCP",
                "canboat-csv-canboatjs" to "canboat-pipeline, over TCP",
                "ngt-1" to "Actisense NGT-1, over USB, read by canboat",
                "canbus" to "CAN bus on Signal K’s computer, read by canboat",
            )),
            "NMEA0183" to ("NMEA 0183" to mapOf(
                "serial" to "Serial port or USB",
                "tcp" to "TCP, from another device",
                "tcpserver" to "TCP, sent to Signal K, usually on port 10110",
                "udp" to "UDP",
                "gpsd" to "gpsd",
            )),
            "SignalK" to ("Signal K" to mapOf(
                "ws" to "WebSocket",
                "wss" to "Secure WebSocket",
                "tcp" to "TCP",
                "udp" to "UDP",
                "serial" to "Serial port or USB",
            )),
            "Seatalk" to ("SeaTalk 1, through GPIO" to mapOf(
                "gpiod" to "gpiod",
                "pigpio" to "pigpio",
            )),
        )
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
