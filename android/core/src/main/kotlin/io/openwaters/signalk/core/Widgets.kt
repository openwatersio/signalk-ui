package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * A widget on Home, as someone saved it in the web UI. Anything can be in the server's storage, so what is read from it is
 * checked where it is used.
 */
class Widget internal constructor(val id: String, internal val fields: JsonElement) {
    internal val kind = fields["widget"]?.let { it.string ?: it.text } ?: "undefined"

    /** How many columns and rows it takes. */
    val size: CellSize
        get() {
            val kind = WidgetKind.ALL[kind]
            val saved = CellSize.of(fields["size"].string)
            return saved?.takeIf { kind == null || it in kind.sizes } ?: kind?.sizes?.first() ?: CellSize.SMALL
        }

    companion object {
        /** A number for one of the boat's values. */
        internal fun number(path: String) = Widget(
            "start:$path",
            JsonObject(mapOf(
                "widget" to JsonPrimitive("number"),
                "paths" to JsonObject(mapOf("value" to JsonObject(mapOf("path" to JsonPrimitive(path))))),
            )),
        )
    }
}

/** Columns and rows of Home's grid. */
enum class CellSize(val columns: Int, val rows: Int) {
    SMALL(1, 1), WIDE(2, 1), TALL(1, 2), LARGE(2, 2);

    companion object {
        /** By the name it is saved under, such as 2x1. */
        fun of(name: String?) = entries.find { "${it.columns}x${it.rows}" == name }
    }
}

/** A place in Home's grid, counted from the top left. */
data class Cell(val column: Int, val row: Int)

/** Where things go on a page: in their order, from the top left, and a later one moves up into a gap it fits. */
fun placesOf(sizes: List<CellSize>, columns: Int): List<Cell> {
    val taken = mutableListOf<BooleanArray>()
    return sizes.map { size ->
        val width = minOf(size.columns, columns)
        var row = 0
        var column: Int? = null
        while (column == null) {
            while (taken.size < row + size.rows) taken += BooleanArray(columns)
            column = (0..columns - width).firstOrNull { start ->
                (row until row + size.rows).all { at -> (start until start + width).none { taken[at][it] } }
            }
            if (column == null) row++
        }
        for (at in row until row + size.rows) for (each in column until column + width) taken[at][each] = true
        Cell(column, row)
    }
}

/** One of a widget's values. */
private class Slot(
    /** What the choice for it is saved under. */
    val id: String,
    /** Where its value is, below the widget's device. */
    val path: String? = null,
    /** Which value it is, where the unit doesn't say. */
    val word: String? = null,
)

/** A kind of widget the web has. Only what the main number needs is here. */
private class WidgetKind(
    val name: String,
    /** The first is the one it has until someone chooses. */
    val sizes: List<CellSize>,
    /** The one that matters most first. */
    val slots: List<Slot>,
    /** Where such devices are, with `*` for each part of the path that tells one from another. */
    val each: String? = null,
    /** What one such device is. */
    val noun: String = "value",
) {
    companion object {
        private val VALUE = listOf(Slot("value"))
        private val CHARGING = listOf(Slot("voltage", "voltage"), Slot("current", "current"), Slot("temperature", "temperature"))

        val ALL = mapOf(
            "number" to WidgetKind("Number", listOf(CellSize.SMALL, CellSize.WIDE), VALUE),
            "bar" to WidgetKind("Level", listOf(CellSize.WIDE, CellSize.TALL, CellSize.SMALL), VALUE),
            "gauge" to WidgetKind("Gauge", listOf(CellSize.LARGE, CellSize.SMALL), VALUE),
            "battery" to WidgetKind(
                "Battery", listOf(CellSize.WIDE, CellSize.SMALL, CellSize.LARGE),
                listOf(
                    Slot("charge", "capacity.stateOfCharge"), Slot("voltage", "voltage"), Slot("current", "current"),
                    Slot("power", "power"), Slot("temperature", "temperature"),
                ),
                "electrical.batteries.*", "battery",
            ),
            "tank" to WidgetKind(
                "Tank", listOf(CellSize.TALL, CellSize.SMALL, CellSize.WIDE),
                listOf(Slot("level", "currentLevel"), Slot("volume", "currentVolume"), Slot("capacity", "capacity", "Capacity")),
                "tanks.*.*", "tank",
            ),
            "engine" to WidgetKind(
                "Engine", listOf(CellSize.LARGE, CellSize.WIDE),
                listOf(
                    Slot("revolutions", "revolutions"), Slot("coolant", "coolantTemperature", "Coolant"), Slot("oil", "oilPressure", "Oil"),
                    Slot("temperature", "temperature", "Temp"), Slot("alternator", "alternatorVoltage", "Alt"),
                ),
                "propulsion.*", "engine",
            ),
            "solar-charger" to WidgetKind(
                "Solar charger", listOf(CellSize.WIDE, CellSize.SMALL, CellSize.LARGE),
                listOf(
                    Slot("power", "panelPower"), Slot("current", "current"), Slot("voltage", "voltage", "Battery"),
                    Slot("panel", "panelVoltage", "Panel"),
                ),
                "electrical.solar.*", "solar",
            ),
            "charger" to WidgetKind("Charger", listOf(CellSize.WIDE, CellSize.SMALL), CHARGING, "electrical.chargers.*", "charger"),
            "alternator" to
                WidgetKind("Alternator", listOf(CellSize.WIDE, CellSize.SMALL), CHARGING, "electrical.alternators.*", "alternator"),
        )
    }
}

/** What a widget says with room for one number: the main one, or the one in the worst alarm zone. */
data class WidgetReading(
    val title: String,
    /** What to call it where the title doesn't fit. */
    val short: String? = null,
    /** Which of its two names someone asked for. */
    val called: Called? = null,
    /** What it says in place of a number. */
    val note: String? = null,
    /** The number, with a degree or percent sign against it. Any other unit is on its own. */
    val number: ValuePart = ValuePart(text = NOTHING),
    val unit: String? = null,
    /** Which value it is, where the unit doesn't say. */
    val word: String? = null,
    /** How serious the zone is that the number is in, and what the zone says. */
    val level: UrgentLevel? = null,
    val message: String? = null,
    /** The server stopped hearing the value it shows. */
    val isStale: Boolean = false,
    /** The value a touch opens. */
    val opens: String? = null,
) {
    enum class Called { SHORT, FULL }

    val hasValue get() = number.text != NOTHING

    companion object {
        internal const val NOTHING = "—"
    }
}

/** What someone chose for one of a widget's values. */
private class Choice(
    val path: String, val source: String? = null, val unit: String? = null, val hasSides: Boolean? = null, val ignoresZones: Boolean = false,
) {
    fun readingOf(item: Item) = if (source.isNullOrEmpty()) item.reading else item.values[source]

    companion object {
        fun of(saved: JsonElement?) = saved["path"].string?.ifEmpty { null }?.let {
            Choice(it, saved["source"].string, saved["unit"].string, saved["sides"].bool, saved["ignoreZones"].bool == true)
        }
    }
}

private class Zone(val level: UrgentLevel, val message: String?)

/**
 * What a widget says about this boat.
 *
 * @param definitions the server's units, for a widget that has one of its own.
 */
fun BoatData.read(widget: Widget, definitions: JsonElement? = null): WidgetReading {
    val options = widget.fields["options"]
    val label = options["label"].string?.ifEmpty { null }
    val kind = WidgetKind.ALL[widget.kind] ?: return WidgetReading(label ?: "Widget", note = "“${widget.kind}” isn’t available here.")
    val root = widget.fields["root"].string?.ifEmpty { null }
    val chosen = kind.slots.mapNotNull { slot ->
        val choice = Choice.of(widget.fields["paths"][slot.id]) ?: if (root != null && slot.path != null) Choice("$root.${slot.path}") else null
        choice?.let { slot to it }
    }
    if (chosen.isEmpty()) return WidgetReading(kind.name, note = "Choose a ${kind.noun}")
    // A device can do without what the boat doesn't report of it.
    val shown = chosen.filter { (_, choice) -> kind.each == null || choice.path in items }
    val first = shown.firstOrNull()?.second?.path
    val (name, short) = when {
        kind.each != null && root != null -> deviceNames(root, kind.each, kind.noun)
        first != null -> (items[first] ?: Item(first, Reading(JsonPrimitive(null as String?)))).let { it.name to shortNameOf(it) }
        else -> kind.name to null
    }
    val title = label ?: name
    if (shown.isEmpty()) return WidgetReading(title, note = "Not reported right now")

    val decimals = options["decimals"].number?.takeIf { it in 0.0..3.0 && it % 1 == 0.0 }?.toInt()
    val zones = shown.map { (_, choice) -> if (choice.ignoresZones) null else items[choice.path]?.let { zoneOf(it, choice) } }
    // The first of those in the worst zone, or the main one when none is in any.
    val worst = zones.indices.maxBy { zones[it]?.level?.ordinal ?: -1 }
    val (slot, choice) = shown[worst]
    val (number, unit) = read(choice, decimals, definitions)
    return WidgetReading(
        // Someone's own name for it has no shorter form.
        title, short.takeIf { label == null },
        called = WidgetReading.Called.entries.find { it.name.lowercase() == options["name"].string },
        number = number, unit = unit, word = slot.word, level = zones[worst]?.level, message = zones[worst]?.message,
        isStale = items[choice.path]?.let(choice::readingOf)?.isTimedOut == true,
        opens = choice.path,
    )
}

private fun BoatData.read(choice: Choice, decimals: Int?, definitions: JsonElement?): Pair<ValuePart, String?> {
    val item = items[choice.path] ?: return ValuePart(text = WidgetReading.NOTHING) to null
    val units = displayUnitsOf(item, choice.unit, definitions)
    val value = choice.readingOf(item)?.value.number
        ?: return ValuePart(text = WidgetReading.NOTHING) to units?.symbol?.takeUnless { it.isEmpty() || Units.isSign(it) }
    if (item.meta?.units == "rad" && (choice.hasSides ?: Angles.hasSides(item.meta, item.path))) return Angles.part(value, units, decimals) to null
    val (text, unit) = Units.partsOf(value, units, item.meta?.units, decimals)
    if (unit == null || Units.isSign(unit)) return ValuePart(text = Units.withUnit(unit, text)) to null
    return ValuePart(text = text) to unit
}

/** The unit someone picked for it in a widget, or the preferred one. */
private fun displayUnitsOf(item: Item, picked: String?, definitions: JsonElement?): DisplayUnits? {
    val preferred = item.meta?.displayUnits
    // The unit it has anyway keeps the decimals stored with it.
    val conversion = if (picked == null || picked == preferred?.targetUnit) null else definitions[item.meta?.units ?: ""]["conversions"][picked]
    if (conversion == null) return preferred?.withDefaultAt(item.path)
    return DisplayUnits(conversion["formula"].string, conversion["symbol"].string ?: picked, targetUnit = picked).withDefaultAt(item.path)
}

/**
 * The most serious zone a value is in, when that is any trouble. As in the server, the top of a zone is in it unless
 * another holds it.
 */
private fun zoneOf(item: Item, choice: Choice): Zone? {
    val value = choice.readingOf(item)?.value.number ?: return null
    val zones = item.meta?.fields?.get("zones").array
    val inside = zones.filter { zone ->
        val lower = zone["lower"].number
        val upper = zone["upper"].number
        value >= (lower ?: Double.NEGATIVE_INFINITY) && (upper == null || value < upper || value == upper && lower == upper)
    }
    return inside.ifEmpty { zones.filter { it["upper"].number == value } }.mapNotNull { zone ->
        val state = zone["state"].string.orEmpty()
        if (state == "normal" || state == "nominal") return@mapNotNull null
        // One this app doesn't know still means that something is off.
        Zone(UrgentLevel.entries.find { it.name.lowercase() == state } ?: UrgentLevel.ALERT, zone["message"].string)
    }.maxByOrNull { it.level }
}

/**
 * What a device is called, and what to call it where that doesn't fit: the name without what kind of thing it is. It
 * reports a name of its own, or gets one from where it is: "House battery", or "Fresh water tank 2".
 */
private fun BoatData.deviceNames(root: String, each: String, noun: String): Pair<String, String?> {
    items["$root.name"]?.value.string?.trim()?.ifEmpty { null }?.let { return it to null }
    val given = root.split('.')
    // The parts that tell it from the others, such as `fuel` and `0` for a tank.
    val own = each.split('.').zip(given).filter { it.first == "*" }.map { it.second }
    fun said(words: List<String>) = words.filter { it.isNotEmpty() }.joinToString(" ").replaceFirstChar { it.uppercase() }
    val kind = own.dropLast(1).map { pathName(it).lowercase() }
    val id = own.lastOrNull().orEmpty()
    if (id.isEmpty() || id.any { it !in '0'..'9' }) {
        val name = pathName(id).lowercase()
        return said(kind + name + noun) to said(kind + name)
    }
    // A number is where it is in a list that starts at 0, and says nothing when the list holds one thing.
    val beside = given.dropLast(1).joinToString(".") + "."
    val others = items.keys.filter { it.startsWith(beside) }.map { it.drop(beside.length).substringBefore('.') }.toSet()
    val number = if (others.size > 1) id.toLongOrNull()?.takeIf { it < Long.MAX_VALUE }?.let { "${it + 1}" } ?: id else ""
    return said(kind + noun + number) to if (kind.isEmpty()) null else said(kind + number)
}

private val SHORT_OF_INSTANCE = shortNames.filterKeys { '*' in it }.map { (path, short) -> path.split('.') to short }
private val ABBREVIATED = Regex("""Commonly abbreviated ([A-Z]{2,5})\b""")

/** What instruments call a value: the name set for it, the usual one for its path, or one its description gives. */
private fun shortNameOf(item: Item): String? {
    item.meta?.shortName?.ifEmpty { null }?.let { return it }
    shortNames[item.path]?.let { return it }
    val path = item.path.split('.')
    for ((known, short) in SHORT_OF_INSTANCE) {
        // Which of several it belongs to goes with it, so two engines aren't both "RPM".
        if (known.size == path.size && known.zip(path).all { (a, b) -> if (a == "*") b.isNotEmpty() else a == b }) {
            return "${pathName(path[known.indexOf("*")])} $short"
        }
    }
    return item.meta?.description?.let { ABBREVIATED.find(it) }?.groupValues?.get(1)
}
