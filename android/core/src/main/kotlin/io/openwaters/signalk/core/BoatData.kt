package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlin.math.abs
import kotlin.math.floor

/** What Signal K says about a path besides its value: what it is, its units, and how to show it. */
data class Meta(val fields: JsonObject) {
    val description get() = fields["description"].string
    val units get() = fields["units"].string
    val shortName get() = fields["shortName"].string
    val longName get() = fields["longName"].string
    val displayName get() = fields["displayName"].string?.ifEmpty { null }
    val displayUnits get() = fields["displayUnits"]?.let(DisplayUnits::from)

    /**
     * What is known once an update from a source has said something. The server's own updates hold all of it, so what they
     * leave out has been removed. An add-on's holds only what it sets.
     */
    fun updated(said: JsonObject, source: String): Meta {
        if (source.isNotEmpty() && source != "defaults") return Meta(JsonObject(fields + said))
        // Servers before 2.36 leave out units that come from the preset. Any stored for the value itself have been removed.
        val shown = fields["displayUnits"]
        val isFromPreset = shown != null && shown["override"]["targetUnit"].string == null && shown["override"]["displayFormat"].string == null
        return Meta(if ("displayUnits" !in said && isFromPreset && units == said["units"].string) JsonObject(said + ("displayUnits" to shown)) else said)
    }
}

/** One reading from one source. */
data class Reading(
    val value: JsonElement,
    val timestamp: String? = null,
    /** When it last arrived here, in milliseconds. Its timestamp can't say: a replayed log carries old ones. */
    val heardAt: Long? = null,
    /** The server stopped hearing it for longer than its timeout. */
    val isTimedOut: Boolean = false,
    /** For one that timed out, the time of its last reading. Its [timestamp] is when the server gave up on it. */
    val lastTimestamp: String? = null,
    /** For one that timed out, what it last was, where the server says. */
    val lastValue: JsonElement? = null,
)

/** A piece of the boat's data, with every source that reports it. */
data class Item(
    val path: String,
    /** The reading in use. */
    val reading: Reading,
    /** The source whose value is in use. */
    val source: String? = null,
    val meta: Meta? = null,
    /** Every source that reports it, including the one in use. */
    val values: Map<String, Reading> = emptyMap(),
    /** How to show the parts of its value, which have no display units of their own, by the unit they're stored in. */
    val partUnits: Map<String, DisplayUnits> = emptyMap(),
) {
    val value get() = reading.value

    /** Its name as someone would say it: environment.wind.speedApparent is "Apparent wind speed". */
    val name get() = meta?.displayName ?: spokenName(path)

    /** Its name within its level, which says the rest: electrical.batteries.house.voltage is "Voltage". */
    val leafName get() = meta?.displayName ?: spokenLeafName(path)

    /** The value as people read it: in the units they prefer, a position in degrees and minutes, an angle from the bow with its side. */
    val text get() = BoatData.text(partsOf(reading))

    /** One of its readings for showing, in as many parts as it has. */
    fun partsOf(reading: Reading) = BoatData.partsOf(reading.value, meta, path, partUnits)

    /** Searches names, paths, descriptions and sources. Every word has to match somewhere. */
    fun matches(query: String): Boolean {
        val group = BoatData.groupName(BoatData.groupOf(path))
        val text = (listOf(path, name, group, meta?.shortName.orEmpty(), meta?.longName.orEmpty(), meta?.description.orEmpty()) + values.keys).joinToString(" ").lowercase()
        return query.lowercase().split(Regex("\\s+")).all { it in text }
    }
}

/** One level of the tree: the value at it, the values right under it, and the paths of the levels below. */
data class Level(val path: String, val own: Item?, val values: List<Item>, val levels: List<String>)

/** The levels from the top down to a path, and the path itself when it is a value at the end. */
data class Trail(val levels: List<String>, val value: String?)

/** One vessel's data, by path. */
class BoatData private constructor(val items: Map<String, Item>, private val partUnits: Map<String, DisplayUnits> = emptyMap()) {
    constructor() : this(emptyMap())

    /** The same data, with the parts of values in the units a person's preferences pick. */
    fun prefer(units: Map<String, DisplayUnits>) = BoatData(items.mapValues { it.value.copy(partUnits = units) }, units)

    /** The same data, with all the server has about a path in place of what was here. */
    fun withMeta(path: String, meta: Meta) = items[path]?.let { BoatData(items + (path to it.copy(meta = meta)), partUnits) } ?: this

    /**
     * The data after a delta, or the same object when nothing changed. The newest reading becomes the value; which source
     * the server prefers isn't in a delta, so the one in use only changes when it is the one reporting.
     *
     * @param now the time in milliseconds.
     * @param newestWins Signal K ranks the sources of your own boat only, so for any other vessel the newest reading is
     *   the value.
     * @param meta metadata by path. The server sends it just before the first value, when there is no item to keep it.
     */
    fun apply(delta: Delta, now: Long, newestWins: Boolean = false, meta: Map<String, Meta> = emptyMap()): BoatData {
        if (delta.updates.all { it.values.isEmpty() && it.meta.isEmpty() }) return this
        val items = items.toMutableMap()
        for (update in delta.updates) {
            val source = update.source.ifEmpty { null }
            for (value in update.values) {
                val identity = when {
                    value.path.isEmpty() -> identityIn(value.value)
                    isIdentity(value.path) -> listOf(value.path to value.value)
                    else -> emptyList()
                }
                for ((path, own) in identity) {
                    val item = items[path] ?: Item(path, Reading(own))
                    items[path] = item.copy(reading = item.reading.copy(value = own), values = emptyMap())
                }
                if (value.path.isEmpty() || identity.isNotEmpty()) continue
                var item = items[value.path] ?: Item(value.path, Reading(value.value), meta = meta[value.path])
                fun readAfter(last: Reading?): Reading {
                    // The server sends what it has when asked to follow it, which can be the hour-old reading already here.
                    val isSame = last != null && update.timestamp != null && last.timestamp == update.timestamp && last.value == value.value
                    // A timeout isn't a reading either, so neither counts as hearing from the source.
                    return Reading(
                        value.value, update.timestamp, if (value.isTimedOut || isSame) last?.heardAt else now, value.isTimedOut, value.lastTimestamp, value.lastValue,
                    )
                }
                val isInUse = item.source == null || item.source == source || newestWins && !value.isTimedOut
                if (isInUse) item = item.copy(reading = readAfter(item.reading), source = source ?: item.source)
                if (source != null) item = item.copy(values = item.values + (source to readAfter(item.values[source])))
                items[value.path] = item.copy(partUnits = partUnits)
            }
            for ((path, fields) in update.meta) {
                val item = items[path] ?: continue
                items[path] = item.copy(meta = (item.meta ?: Meta(JsonObject(emptyMap()))).updated(fields, update.source))
            }
        }
        return BoatData(items, partUnits)
    }

    /** The level at `path`. An empty path is the top. */
    fun levelAt(path: String): Level {
        val start = if (path.isEmpty()) "" else "$path."
        val below = items.values.filter { it.path.startsWith(start) && it.path != path }
        val (deeper, values) = below.partition { '.' in it.path.drop(start.length) }
        val levels = deeper.map { start + it.path.drop(start.length).substringBefore('.') }.toSet()
        return Level(
            path,
            own = items[path],
            // A value with more below it is listed as a level, and shows at the top of that level.
            values = values.filter { it.path !in levels }.sortedWith(compareBy<Item, String>(nameOrder) { it.leafName }.thenBy { it.path }),
            levels = levels.sortedWith(compareBy<String> { rank(it) }.thenBy(nameOrder) { levelName(it) }.thenBy { it }),
        )
    }

    /** Whether anything sits below the path, which makes it a level to open and not only a value. */
    fun hasLevelsBelow(path: String) = items.keys.any { it.startsWith("$path.") }

    fun trailTo(path: String): Trail {
        val parts = if (path.isEmpty()) emptyList() else path.split('.')
        val levels = listOf("") + parts.indices.map { parts.take(it + 1).joinToString(".") }.takeWhile(::hasLevelsBelow)
        return Trail(levels, path.takeIf { it.isNotEmpty() && levels.last() != it })
    }

    companion object {
        private val GROUPS = mapOf(
            "navigation" to "Navigation", "environment" to "Environment", "electrical" to "Electrical",
            "propulsion" to "Engines", "tanks" to "Tanks", "steering" to "Steering", "performance" to "Performance",
            "communication" to "Communication", "design" to "Boat", "sensors" to "Sensors",
            "notifications" to "Notifications", "providers" to "Connections",
        )

        /** Groups people look at most come first. */
        private val ORDER =
            listOf("navigation", "environment", "electrical", "propulsion", "tanks", "steering", "performance")

        private fun rank(path: String) = ORDER.indexOf(path).let { if (it < 0) ORDER.size else it }

        internal fun groupName(group: String) = GROUPS[group] ?: pathName(group)

        /** The first part of a path. Paths at the top, such as name and mmsi, describe the boat. */
        internal fun groupOf(path: String) = path.substringBefore('.', missingDelimiterValue = "design")

        /** A level's name: Data at the top, a group's name, or the last part of its path in words. */
        fun levelName(path: String) = when {
            path.isEmpty() -> "Data"
            '.' in path -> pathName(path)
            else -> groupName(path)
        }

        /** Starts from the server's whole tree. */
        fun from(tree: JsonElement) = BoatData(flatten(tree).associateBy { it.path })

        /** A node in the server's tree is a piece of data when it holds a value; otherwise its keys lead further down. */
        fun flatten(tree: JsonElement, below: String = ""): List<Item> = tree.fields.flatMap { (key, node) ->
            val path = if (below.isEmpty()) key else "$below.$key"
            when {
                // Such as the boat's name and MMSI at the top, or its call sign.
                node !is JsonObject ->
                    if (below.isEmpty() && key != "uuid" || isIdentity(path)) listOf(Item(path, Reading(node))) else emptyList()
                "value" in node || "values" in node -> listOf(itemFrom(path, node))
                key == "meta" -> emptyList()
                else -> flatten(node, path)
            }
        }

        private fun itemFrom(path: String, node: JsonObject): Item {
            val source = node["\$source"].string
            val reading = Reading(
                node["value"] ?: JsonNull, node["timestamp"].string, isTimedOut = isTimedOut(node),
                lastTimestamp = lastTimestamp(node), lastValue = lastValue(node),
            )
            val values = node["values"].fields.mapValues {
                Reading(
                    it.value["value"] ?: JsonNull, it.value["timestamp"].string, isTimedOut = isTimedOut(it.value),
                    lastTimestamp = lastTimestamp(it.value), lastValue = lastValue(it.value),
                )
            }
            return Item(
                path, reading, source, (node["meta"] as? JsonObject)?.let(::Meta),
                if (source == null || source in values) values else values + (source to reading),
            )
        }

        /** What a vessel is, which Signal K keeps as plain values: no source, time or units. */
        private fun isIdentity(path: String) =
            path in setOf("name", "mmsi", "communication.callsignVhf") || path.startsWith("registrations.")

        /** The plain values inside an update with an empty path, such as { communication: { callsignVhf: '7JDP' } }. */
        private fun identityIn(value: JsonElement, below: String = ""): List<Pair<String, JsonElement>> =
            value.fields.flatMap { (key, inner) ->
                val path = if (below.isEmpty()) key else "$below.$key"
                if (inner is JsonObject) identityIn(inner, path) else if (isIdentity(path)) listOf(path to inner) else emptyList()
            }

        /**
         * How a preset shows each stored unit, for the parts of values, which the server gives no display units. Where
         * several kinds of value share a unit, `primary` says which is meant, and without it the first the server lists is.
         */
        fun partUnitsFrom(preset: JsonElement, categories: JsonElement?, definitions: JsonElement?, primary: JsonElement?): Map<String, DisplayUnits> {
            val kinds = categories?.get("categoryToBaseUnit").fields.entries.groupBy({ it.value.string }, { it.key })
            return kinds.entries.mapNotNull { (stored, sharing) ->
                if (stored == null) return@mapNotNull null
                val preference = preset["categories"][primary?.get("effectivePrimary")?.get(stored).string ?: sharing.first()]
                val target = preference["targetUnit"].string ?: return@mapNotNull null
                val conversion = definitions?.get(stored)?.get("conversions")?.get(target)
                val formula = if (target == stored) "value" else conversion["formula"].string ?: return@mapNotNull null
                // Nothing can be stored for a part, so the decimals are only ever the preset's.
                val shown = preference.fields + mapOf(
                    "formula" to JsonPrimitive(formula), "symbol" to JsonPrimitive(conversion["symbol"].string ?: target), "override" to JsonObject(emptyMap()),
                )
                stored to DisplayUnits.from(JsonObject(shown))
            }.toMap()
        }

        /** A value in words. */
        fun text(value: JsonElement, meta: Meta? = null, path: String = "") = text(partsOf(value, meta, path))

        /**
         * One end of a limit, as the value itself is shown. It leaves out our default of whole degrees, which would misstate
         * when the alarm sounds.
         */
        internal fun limitText(end: Double, meta: Meta, path: String): String {
            if (!Angles.hasSides(meta, path)) return Units.format(end, meta.displayUnits, meta.units)
            val units = meta.displayUnits?.takeIf { it.formula != null && Units.convert(end, it.formula) != null } ?: Angles.DEGREES
            return text(listOf(Angles.part(end, units.copy(displayFormat = meta.displayUnits?.displayFormat ?: "0.0", isFormatChosen = true))))
        }

        fun text(parts: List<ValuePart>) =
            parts.joinToString { listOfNotNull(it.name, it.text, it.side?.name?.lowercase()).joinToString(" ") }

        /** A value for showing, in as many parts as it has. */
        fun partsOf(value: JsonElement, meta: Meta?, path: String, partUnits: Map<String, DisplayUnits> = emptyMap()): List<ValuePart> {
            val number = value.number
            if (number != null && number.isFinite() && Angles.hasSides(meta, path)) return listOf(Angles.part(number, meta?.displayUnitsAt(path)))
            return named(value, meta, path, partUnits) ?: listOf(ValuePart(text = plainText(value, meta, path)))
        }

        /** The parts of a value that has a few with names, such as an attitude. */
        private fun named(value: JsonElement, meta: Meta?, path: String, partUnits: Map<String, DisplayUnits>): List<ValuePart>? {
            if (value !is JsonObject || positionIn(value) != null || value["message"].string != null) return null
            val named = value.filterValues { it is JsonPrimitive && it !is JsonNull }
            if (named.size !in 1..3) return null
            return named.map { (key, part) ->
                val about = (meta?.fields?.get("properties")[key] as? JsonObject)?.let(::Meta)
                val number = part.number
                val unit = about?.units
                if (number == null || unit == null) return@map ValuePart(pathName(key), part.string ?: part.text)
                val units = (about.displayUnits ?: partUnits[unit] ?: Angles.DEGREES.takeIf { unit == "rad" })?.withDefaultAt("$path.$key")
                if (number.isFinite() && Angles.hasSides(about, "$path.$key")) Angles.part(number, units).copy(name = pathName(key))
                else ValuePart(pathName(key), Units.format(number, units, unit).replace(ROUNDED_ZERO, ""))
            }
        }

        /** The sign of a number that rounds to zero. A duration that starts with a zero, such as -0d 01:00:00, keeps its own. */
        private val ROUNDED_ZERO = Regex("""^-(?=0(\.0+)?(?![\d.:]|d .*[1-9]))""")

        private fun positionIn(value: JsonObject): String? {
            val latitude = value["latitude"].number ?: return null
            val longitude = value["longitude"].number ?: return null
            if (abs(latitude) > 90 || abs(longitude) > 180) return null
            return "${degrees(latitude, "N", "S")}  ${degrees(longitude, "E", "W")}"
        }

        private fun plainText(value: JsonElement, meta: Meta?, path: String): String = when (value) {
            is JsonNull -> "—"
            is JsonArray -> value.text
            is JsonPrimitive ->
                value.number?.let { Units.format(it, meta?.displayUnitsAt(path), meta?.units) }
                    ?: value.bool?.let { if (it) "Yes" else "No" }
                    ?: value.content
            is JsonObject -> positionIn(value) ?: value["message"].string ?: value.text
        }

        private fun degrees(value: Double, positive: String, negative: String): String {
            var whole = floor(abs(value)).toInt()
            var minutes = fixed((abs(value) - whole) * 60, 3)
            if (minutes == "60.000") {
                whole += 1
                minutes = "0.000"
            }
            return "$whole°${minutes.padStart(6, '0')}′ ${if (value < 0) negative else positive}"
        }

        /** How long ago, in a few words. */
        fun ago(seconds: Double): String {
            val whole = Math.round(seconds)
            return when {
                whole < 5 -> "just now"
                whole < 60 -> "$whole s ago"
                whole < 3600 -> "${whole / 60} min ago"
                whole < 86400 -> "${whole / 3600} h ago"
                else -> "${whole / 86400} d ago"
            }
        }
    }
}
