package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.math.abs

/** The values of the GPS antennas' form, whose file names this code in `convert`. The web's is src/settings/antennas.ts. */
object Antennas {
    const val NAME = "antennas"

    /** What Signal K adds to an antenna's name for the source of the position it corrected. An antenna with that source does nothing. */
    private const val CORRECTED = ".ccrp"

    /** Signal K always answers with both, and with an empty list when there are no antennas. */
    fun canRead(loaded: JsonElement): Boolean = loaded["correction"].string != null && loaded["sensors"] is JsonArray

    /** Signal K says "ok" once it has written them down, and answers with an error when it couldn't. */
    fun isSaved(answer: JsonElement): Boolean = answer["result"].string == "ok"

    /** Asks for a side and a distance, because some phone keyboards have no minus key. */
    fun toForm(loaded: JsonElement): JsonObject = objectOf(
        "correction" to loaded["correction"],
        "antennas" to JsonArray(loaded["sensors"].array.map { sensor ->
            val across = sensor["fromCenter"].number
            objectOf(
                "id" to sensor["sensorId"],
                "source" to sensor["\$source"]?.takeIf { !it.string.isNullOrEmpty() },
                "fromBow" to sensor["fromBow"]?.takeIf { it !is JsonNull },
                "side" to JsonPrimitive(if (across != null && across < 0) "port" else "starboard"),
                "fromCenter" to across?.let { numberOf(abs(it)) },
            )
        }),
    )

    fun toServer(form: JsonElement): JsonObject {
        val antennas = form["antennas"].array
        val taken = antennas.mapNotNull { it["id"].string }.toMutableSet()
        fun newId() = generateSequence(1) { it + 1 }.map { "gnss$it" }.first(taken::add)
        return objectOf(
            "correction" to (form["correction"] ?: JsonPrimitive("off")),
            "sensors" to JsonArray(antennas.map { antenna ->
                val across = antenna["fromCenter"].number
                objectOf(
                    "sensorId" to JsonPrimitive(antenna["id"].string ?: newId()),
                    "\$source" to JsonPrimitive(antenna["source"].string.orEmpty()),
                    "fromBow" to (antenna["fromBow"] ?: JsonNull),
                    "fromCenter" to (across?.let { numberOf(if (antenna["side"].string == "port") -it else it) } ?: JsonNull),
                )
            }),
        )
    }

    /** The receivers in the server's answer, or nothing when it is an answer about something else. */
    fun reporting(answer: JsonElement): List<String>? = (answer as? JsonArray)?.map { it.string ?: return null }

    /** Receivers that report a position, and any already set up that are quiet right now. */
    fun sourcesFor(reporting: List<String>, loaded: JsonElement): List<String> =
        (reporting.filter { !it.endsWith(CORRECTED) } + loaded["sensors"].array.mapNotNull { it["\$source"].string }.filter { it.isNotEmpty() }).distinct().sorted()

    /** Written as the server writes it, such as 4 and not 4.0. */
    private fun numberOf(value: Double) = Json.parseToJsonElement(plain(value))

    private fun objectOf(vararg fields: Pair<String, JsonElement?>) =
        JsonObject(buildMap { for ((name, value) in fields) if (value != null) put(name, value) })
}
