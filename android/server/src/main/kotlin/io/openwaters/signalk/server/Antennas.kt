package io.openwaters.signalk.server

import io.openwaters.signalk.core.Antennas
import io.openwaters.signalk.core.SettingsFile
import io.openwaters.signalk.core.fields
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import kotlinx.serialization.json.JsonElement
import java.io.IOException

/** The lists that a page of settings chooses from, by the name its file gives them in `x-choices`. */
suspend fun Session.choices(file: SettingsFile, loaded: JsonElement): Map<String, List<String>> =
    if (file.convert != Antennas.NAME) emptyMap() else ask { mapOf("positionSources" to Antennas.sourcesFor(positionSources(it), loaded)) }

/** Every source that reports the boat's position. A boat that reports none has no such path. */
private suspend fun positionSources(ask: Ask): List<String> {
    val position = try {
        ask("/signalk/v1/api/vessels/self/navigation/position", null, "GET")
    } catch (_: IOException) {
        return emptyList()
    }
    return (position["values"].fields.keys + listOfNotNull(position["\$source"].string)).toList()
}
