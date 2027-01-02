package io.openwaters.signalk.server

import io.openwaters.signalk.core.Antennas
import io.openwaters.signalk.core.SettingsFile
import kotlinx.serialization.json.JsonElement

/** The lists that a page of settings chooses from, by the name its file gives them in `x-choices`. */
suspend fun Session.choices(file: SettingsFile, loaded: JsonElement): Map<String, List<String>> =
    if (file.convert != Antennas.NAME) emptyMap() else ask { mapOf("positionSources" to Antennas.sourcesFor(positionSources(it), loaded)) }

/** Every receiver heard in the last minute. The position itself has only the ones that won by priority. */
private suspend fun positionSources(ask: Ask): List<String> =
    Antennas.reporting(ask("/skServer/positionSources", null, "GET")) ?: throw ServerError(200, "Signal K answered with something else.")
