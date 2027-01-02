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
            val file = WidgetFile.ALL[kind]
            val saved = CellSize.of(fields["size"].string)
            return saved?.takeIf { file == null || it in file.sizes } ?: file?.defaultSize ?: CellSize.SMALL
        }

    override fun equals(other: Any?) = other is Widget && other.id == id && other.fields == fields
    override fun hashCode() = id.hashCode()
}

/** Columns and rows of Home's grid. */
enum class CellSize(val columns: Int, val rows: Int) {
    SMALL(1, 1), WIDE(2, 1), TALL(1, 2), LARGE(2, 2);

    /** What it is saved under, such as 2x1. */
    internal val id get() = "${columns}x$rows"

    companion object {
        fun of(id: String?) = entries.find { it.id == id }

        /** The size a widget is drawn at in a place: the largest it comes in that the place has room for. Of two that are as good it is the first. */
        internal fun drawnIn(width: Int, height: Int, sizes: List<CellSize>) = sizes.filter { width >= it.columns && height >= it.rows }
            .maxByOrNull { it.columns * it.rows * 2 + if ((it.columns > it.rows) == (width >= height)) 1 else 0 } ?: sizes.firstOrNull() ?: SMALL
    }
}

/** The same widget at the largest size it comes in that a place has room for. */
internal fun Widget.filling(place: DashboardPlace): Widget {
    val size = CellSize.drawnIn(place.width, place.height, WidgetFile.ALL[kind]?.sizes ?: CellSize.entries)
    return Widget(id, JsonObject((fields as? JsonObject).orEmpty() + ("size" to JsonPrimitive(size.id))))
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

/** What someone chose for one of a widget's values. */
internal class Choice(
    val path: String, val source: String? = null, val unit: String? = null, val hasSides: Boolean? = null, val ignoresZones: Boolean = false,
    /** The range someone set for its bar or dial, and where an angle's zero is on it. */
    val range: ClosedFloatingPointRange<Double>? = null, val isZeroAtBottom: Boolean? = null,
) {
    fun readingOf(item: Item) = if (source.isNullOrEmpty()) item.reading else item.values[source]

    companion object {
        fun of(saved: JsonElement?) = saved["path"].string?.ifEmpty { null }?.let {
            Choice(
                it, saved["source"].string, saved["unit"].string, saved["sides"].bool, saved["ignoreZones"].bool == true,
                rangeOf(saved["scale"]["lower"].number, saved["scale"]["upper"].number),
                when (saved["zero"].string) { "top" -> false; "bottom" -> true; else -> null },
            )
        }
    }
}

internal class Zone(val level: UrgentLevel, val message: String?)

internal fun BoatData.read(choice: Choice, decimals: Int?, definitions: JsonElement?): Pair<ValuePart, String?> {
    val item = items[choice.path] ?: return ValuePart(text = NOTHING) to null
    val units = displayUnitsOf(item, choice.unit, definitions)
    val value = choice.readingOf(item)?.value.number
        ?: return ValuePart(text = NOTHING) to units?.symbol?.takeUnless { it.isEmpty() || Units.isSign(it) }
    if (item.meta?.units == "rad" && (choice.hasSides ?: Angles.hasSides(item.meta, item.path))) return Angles.part(value, units, decimals) to null
    val (text, unit) = Units.partsOf(value, units, item.meta?.units, decimals)
    if (unit == null || Units.isSign(unit)) return ValuePart(text = Units.withUnit(unit, text)) to null
    return ValuePart(text = text) to unit
}

/** The unit someone picked for it in a widget, or the preferred one. */
internal fun displayUnitsOf(item: Item, picked: String?, definitions: JsonElement?): DisplayUnits? {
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
internal fun zoneOf(item: Item, choice: Choice): Zone? {
    val value = choice.readingOf(item)?.value.number ?: return null
    val zones = item.meta?.fields?.get("zones").array
    val inside = zones.filter { zone ->
        val lower = zone["lower"].number
        val upper = zone["upper"].number
        value >= (lower ?: Double.NEGATIVE_INFINITY) && (upper == null || value < upper || value == upper && lower == upper)
    }
    return inside.ifEmpty { zones.filter { it["upper"].number == value } }.mapNotNull { zone ->
        levelOf(zone)?.let { Zone(it, zone["message"].string) }
    }.maxByOrNull { it.level }
}

/** What a zone says about a value in it, when that is any trouble. One this app doesn't know still means that something is off. */
internal fun levelOf(zone: JsonElement): UrgentLevel? {
    val state = zone["state"].string.orEmpty()
    return if (state == "normal" || state == "nominal") null else UrgentLevel.entries.find { it.name.lowercase() == state } ?: UrgentLevel.ALERT
}

/** A range that has both ends, the right way round. */
internal fun rangeOf(lower: Double?, upper: Double?) = if (lower != null && upper != null && upper > lower) lower..upper else null

/** What stands in for a value that isn't there. */
internal const val NOTHING = "—"

/**
 * What a device is called, and what to call it where that doesn't fit: the name without what kind of thing it is. It
 * reports a name of its own, or gets one from where it is: "House battery", or "Fresh water tank 2".
 */
internal fun BoatData.deviceNames(root: String, each: String, noun: String): Pair<String, String?> {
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
internal fun shortNameOf(item: Item): String? {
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
