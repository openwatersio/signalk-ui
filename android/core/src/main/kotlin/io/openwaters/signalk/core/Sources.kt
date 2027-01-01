package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import java.math.BigInteger

/**
 * What the sources of the boat's data are called.
 *
 * A source is named by its connection's ID followed by the device behind it: `venus.com.victronenergy.tank.23` is device
 * `com.victronenergy.tank.23` on connection `venus`. A plugin's own data has no device.
 *
 * @property tree what the server knows about each device, by connection. Missing until it has said.
 * @property names the names people gave, by source.
 */
data class Sources(val tree: JsonElement? = null, val names: Map<String, String> = emptyMap()) {
    /** The device's given name, its model, the kind of equipment its talker is, or its ID. */
    fun titleOf(source: String) = given(source) ?: ownTitleOf(source)

    /** What it is called when nobody has named it. */
    fun ownTitleOf(source: String): String {
        val device = deviceOf(source).ifEmpty { return source }
        return words(source, "modelId") ?: talkerOf(source)?.let(TALKERS::get) ?: device
    }

    /** Who made it, and its ID when the title hides that. */
    fun lineOf(source: String): String? {
        val title = titleOf(source)
        val id = deviceOf(source).ifEmpty { source }
        val maker = words(source, "manufacturerCode")?.takeIf { it != title }
        val hidden = if (title == id) null else talkerOf(source)?.let { "Talker $it" } ?: id
        return listOfNotNull(maker, hidden).joinToString(" · ").ifEmpty { null }
    }

    /** What the device says about itself. */
    fun detailsOf(source: String): List<Pair<String, String>> = listOf(
        "Manufacturer" to words(source, "manufacturerCode"),
        "Model" to words(source, "modelId"),
        "Instance" to words(source, "deviceInstance"),
        "Serial number" to words(source, "modelSerialCode"),
        "Software version" to words(source, "softwareVersionCode"),
        "Talker ID" to words(infoOf(source)["talker"]),
    ).mapNotNull { (title, value) -> value?.let { title to it } }

    private fun given(source: String) = names[source]?.ifEmpty { null }
    private fun infoOf(source: String) = tree[connectionOf(source)][deviceOf(source)]
    private fun words(source: String, field: String) = words(infoOf(source)["n2k"][field])
    private fun words(value: JsonElement?) = if (value == null || value is JsonNull) null else (value.string ?: value.text).ifEmpty { null }

    private fun talkerOf(source: String) = infoOf(source)["talker"].string ?: deviceOf(source).takeIf(TALKER::matches)

    companion object {
        fun connectionOf(source: String) = source.substringBefore('.')

        /** The device's own ID, which is empty for a source that has none. */
        fun deviceOf(source: String) = source.substringAfter('.', "")

        private val TALKER = Regex("[A-Z]{2}")

        /** The kinds of equipment behind the NMEA 0183 talker IDs boats see most. */
        private val TALKERS = mapOf(
            "AG" to "Autopilot", "AI" to "AIS", "AP" to "Autopilot", "BD" to "GPS", "EC" to "Chart plotter", "GA" to "GPS", "GB" to "GPS",
            "GL" to "GPS", "GN" to "GPS", "GP" to "GPS", "HC" to "Compass", "HE" to "Gyro compass", "II" to "Instruments", "IN" to "Instruments",
            "RA" to "Radar", "SD" to "Depth sounder", "VD" to "Speed log", "VW" to "Speed log", "WI" to "Weather station", "YX" to "Transducer",
        )
    }
}

/** The sources of one connection that report something, with device 9 before 10. */
fun BoatData.sourcesOn(connection: String): List<String> =
    items.values.flatMapTo(mutableSetOf()) { it.values.keys }.filter { Sources.connectionOf(it) == connection }.sortedWith(naturalOrder)

/**
 * The data one source reports, by path, as if it were the only one: each value is its own reading, whichever source Signal K is
 * using. A connection's ID stands for all of its devices, and then it is the one in use, or the one heard last.
 */
fun BoatData.reportedBy(source: String): List<Item> {
    val isAll = Sources.deviceOf(source).isEmpty()
    return items.values.mapNotNull { item ->
        val own = item.values.filterKeys { it == source || isAll && Sources.connectionOf(it) == source }
        val last = own.maxByOrNull { it.value.heardAt ?: 0 }?.key ?: return@mapNotNull null
        val chosen = item.source?.takeIf { it in own } ?: last
        item.copy(source = chosen, reading = own.getValue(chosen), values = own)
    }.sortedBy { it.path }
}

private val PART = Regex("[0-9]+|[^0-9]+")

/** Compares the numbers in names as numbers, and the rest without regard to case. */
private val naturalOrder = Comparator<String> { a, b ->
    val pairs = PART.findAll(a).map { it.value }.zip(PART.findAll(b).map { it.value })
    pairs.map { (one, other) ->
        if (one[0] in '0'..'9' && other[0] in '0'..'9') BigInteger(one).compareTo(BigInteger(other)) else one.compareTo(other, ignoreCase = true)
    }.firstOrNull { it != 0 } ?: compareValuesBy(a, b, { it.length }, { it })
}
