package io.openwaters.signalk.core

import java.text.Collator
import java.text.Normalizer
import java.util.Locale
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** How a preset is shown, named, saved and deleted, as the web UI does it. The server keeps what either saves. */
object UnitPresets {
    /** What the server goes by when the boat has no preset. */
    const val STANDARD = "nautical-metric"

    /** Decimal places as a display format, such as "0.0" for one. Other formats, such as a time layout, aren't counted. */
    val DECIMALS = listOf("0", "0.0", "0.00", "0.000")

    /** Each of [DECIMALS] as an example, which reads more plainly than a count. */
    val EXAMPLES = listOf("12", "12.3", "12.34", "12.345")

    /** Names for the server's kinds of value, most familiar first. Others, such as one an admin adds, use their own name. */
    private val NAMES = linkedMapOf(
        "speed" to "Speed", "depth" to "Depth", "distance" to "Distance", "length" to "Length", "temperature" to "Temperature",
        "pressure" to "Pressure", "angle" to "Angle", "angleDegrees" to "Angle given in degrees", "angularVelocity" to "Rate of turn",
        "volume" to "Volume", "volumeRate" to "Flow", "voltage" to "Voltage", "current" to "Current", "power" to "Power",
        "energy" to "Energy", "charge" to "Charge", "percentage" to "Ratio", "frequency" to "Frequency", "time" to "Duration",
        "mass" to "Weight", "area" to "Area", "dataSize" to "Data size", "dateTime" to "Date and time", "epoch" to "Time since 1970",
        "boolean" to "On or off", "unitless" to "Without a unit",
    )
    private val ORDER = NAMES.keys.toList()

    /** IDs longer than this make awkward file names, and nothing needs one. */
    private const val MAX_ID_LENGTH = 64

    fun title(category: String) = NAMES[category] ?: category.replace(Regex("([a-z])([A-Z])"), "$1 $2").replaceFirstChar { it.uppercase(Locale.ROOT) }

    /**
     * One kind of value in a preset.
     *
     * @param units what it can be shown in, as a unit and its label.
     * @param format how its number is written, when the preset says.
     * @param hasDecimals whether [format] is a number of decimal places, or nothing. Another, such as a time layout, stays as it is.
     */
    data class Kind(val category: String, val title: String, val unit: String?, val units: List<Pair<String, String>>, val format: String?, val hasDecimals: Boolean)

    /**
     * The kinds worth showing: the ones with more than one unit to choose from, most familiar first.
     *
     * @param definitions the server's units. Without them, every kind shows.
     */
    fun kinds(categories: JsonElement?, definitions: JsonElement?): List<Kind> {
        val byName = Collator.getInstance()
        return categories.fields.entries
            .filter { (_, units) -> units["baseUnit"].string.orEmpty().let { it.isNotEmpty() && (definitions !is JsonObject || choices(it, definitions, null).size > 1) } }
            .map { (category, units) ->
                val format = units["displayFormat"].string?.ifEmpty { null }
                val unit = units["targetUnit"].string?.ifEmpty { null }
                Kind(category, title(category), unit, choices(units["baseUnit"].string!!, definitions, unit), format, format == null || format in DECIMALS)
            }
            .sortedWith(compareBy<Kind> { ORDER.indexOf(it.category).let { rank -> if (rank < 0) ORDER.size else rank } }.thenComparing { a, b -> byName.compare(a.title, b.title) })
    }

    /** The units a kind can be shown in: the stored unit itself and each conversion. One the server doesn't define, such as from another boat's file, stays. */
    private fun choices(baseUnit: String, definitions: JsonElement?, current: String?): List<Pair<String, String>> {
        fun label(unit: String, longName: String?, symbol: String?): String {
            val shown = symbol?.ifEmpty { null } ?: unit
            return if (!longName.isNullOrEmpty() && longName != shown) "$longName ($shown)" else shown
        }
        val definition = definitions[baseUnit] as? JsonObject
        val known = definition["conversions"].fields.map { (unit, conversion) -> unit to label(unit, conversion["longName"].string, conversion["symbol"].string) }
        val all = when {
            definition == null -> listOf(baseUnit to baseUnit)
            known.any { it.first == baseUnit } -> known
            else -> listOf(baseUnit to label(baseUnit, definition["longName"].string, baseUnit)) + known
        }
        return if (current != null && all.none { it.first == current }) all + (current to current) else all
    }

    /**
     * An ID the server accepts, such as `nautical-metric-feet`, made from what people call a preset.
     *
     * @param taken every ID in use. IDs are file names, which may not tell case apart, so case doesn't make one free.
     */
    fun id(name: String, taken: List<String>): String {
        val base = Normalizer.normalize(name, Normalizer.Form.NFKD)
            // Accents come apart from their letters, and go.
            .replace(Regex("\\p{M}"), "").replace(Regex("[^a-zA-Z0-9]+"), "-").lowercase(Locale.ROOT)
            .take(MAX_ID_LENGTH).removePrefix("-").removeSuffix("-").ifEmpty { "preset" }
        val used = taken.map { it.lowercase(Locale.ROOT) }.toSet()
        var id = base
        var n = 2
        while (id in used) {
            val suffix = "-$n"
            id = base.take(MAX_ID_LENGTH - suffix.length).removeSuffix("-") + suffix
            n++
        }
        return id
    }

    /** What a save says when another preset has the name. The boat's list at that moment decides, not the one a form opened with. */
    const val NAME_TAKEN = "Another preset has this name"

    /**
     * Whether another preset has a name. Names have to differ, because anyone who can't read the boat's setting finds the boat's
     * preset by its name.
     *
     * @param id the preset the name is for, or nothing for a new one.
     * @param list the presets, as the server lists them.
     */
    fun isTaken(name: String, id: String?, list: JsonElement?) =
        summaries(list).any { it["name"].string != id && (it["displayName"].string ?: it["name"].string.orEmpty()).trim() == name.trim() }

    /** Every ID in use. */
    fun ids(list: JsonElement?) = summaries(list).mapNotNull { it["name"].string }

    private fun summaries(list: JsonElement?) = list["builtIn"].array + list["custom"].array

    /** What the server allows in an ID. */
    private val VALID_ID = Regex("^[a-zA-Z0-9_-]+$")

    /**
     * The preset in a file's text, such as one exported from another boat, or nothing when the text isn't one. The server refuses a
     * preset without a name or kinds of value, and a kind without a stored unit and a unit to show it in.
     */
    fun fromFile(text: String): JsonObject? {
        if (!isShallow(text)) return null
        val value = try {
            Json.parseToJsonElement(text) as? JsonObject
        } catch (_: SerializationException) {
            null
        } ?: return null
        val categories = (value["categories"] as? JsonObject)?.values.orEmpty()
        val isPreset = isStrict(value) && !value["name"].string.isNullOrBlank() && categories.isNotEmpty() &&
            categories.all { it is JsonObject && it["baseUnit"].string != null && it["targetUnit"].string != null }
        return value.takeIf { isPreset }
    }

    /** Lists and objects inside each other further than this are no preset, and reading them could use up the stack. */
    private const val MAX_DEPTH = 256

    private fun isShallow(text: String): Boolean {
        var depth = 0
        var isQuoted = false
        var isEscaped = false
        for (letter in text) when {
            isEscaped -> isEscaped = false
            isQuoted -> if (letter == '\\') isEscaped = true else if (letter == '"') isQuoted = false
            letter == '"' -> isQuoted = true
            letter == '[' || letter == '{' -> if (++depth > MAX_DEPTH) return false
            letter == ']' || letter == '}' -> depth--
        }
        return true
    }

    private val NUMBER = Regex("-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]+)?")

    /** The reader lets through a word without quotes and a number JSON has no such spelling for, which the server refuses or another reader reads differently. */
    private fun isStrict(value: JsonElement): Boolean = when (value) {
        is JsonObject -> value.values.all(::isStrict)
        is JsonArray -> value.all(::isStrict)
        is JsonNull -> true
        is JsonPrimitive -> value.isString || value.content == "true" || value.content == "false" || NUMBER.matches(value.content)
    }

    /** A preset as the text of a file another boat can import. */
    fun fileText(preset: JsonObject) = PRETTY.encodeToString(JsonElement.serializer(), preset)

    private val PRETTY = Json { prettyPrint = true; prettyPrintIndent = "  " }

    /**
     * Where a preset from a file goes.
     *
     * @param replaces whether a preset of the boat's own has that ID, and saving takes its place.
     */
    data class Import(val id: String, val replaces: Boolean, val preset: JsonObject)

    /**
     * The file's name gives the ID, as the server's own upload does, so exporting and importing a preset again replaces it. A built-in
     * preset's ID gets a new one, since a custom preset would hide it.
     */
    fun importTarget(fileName: String, preset: JsonObject, list: JsonElement?): Import {
        val builtIn = list["builtIn"].array.mapNotNull { it["name"].string }
        val custom = list["custom"].array.mapNotNull { it["name"].string }
        val stem = fileName.replace(Regex("\\.json$", RegexOption.IGNORE_CASE), "")
        // IDs are file names on the server, which may or may not tell case apart, so case doesn't make a new one.
        fun same(a: String, b: String) = a.lowercase(Locale.ROOT) == b.lowercase(Locale.ROOT)
        val name = preset["name"].string.orEmpty().trim()
        val named = custom.find { it == stem } ?: custom.find { same(it, stem) }
            ?: if (VALID_ID.matches(stem) && stem.length <= MAX_ID_LENGTH) stem else id(stem.ifEmpty { name }, builtIn + custom)
        val id = if (builtIn.any { same(it, named) }) id(named, builtIn + custom) else named
        val names = summaries(list).filter { it["name"].string != id }.map { (it["displayName"].string ?: it["name"].string.orEmpty()).trim() }
        var unique = name
        var n = 2
        while (unique in names) unique = "$name ${n++}"
        val version = preset["version"]?.takeIf { it !is JsonNull } ?: JsonPrimitive("1.0.0")
        return Import(id, id in custom, JsonObject(preset + mapOf("version" to version, "name" to JsonPrimitive(unique))))
    }

    /** @return [categories] with one setting of a kind changed, or taken away when there is no [value]. */
    fun with(categories: JsonObject, category: String, key: String, value: String?): JsonObject {
        val kind = categories[category].fields
        return JsonObject(categories + (category to JsonObject(if (value == null) kind - key else kind + (key to JsonPrimitive(value)))))
    }

    /** A custom preset with a new name and units. Whatever else it holds stays. */
    fun changed(preset: JsonObject, name: String, categories: JsonObject) = JsonObject(
        preset + mapOf("version" to (preset["version"]?.takeIf { it.string != null } ?: JsonPrimitive("1.0.0")), "name" to JsonPrimitive(name), "categories" to categories),
    )

    /** A new preset made from one that can't change, which [title] names. */
    fun copied(preset: JsonObject, title: String, name: String, categories: JsonObject) =
        JsonObject(changed(preset, name, categories) + ("description" to JsonPrimitive("Started from $title.")))

    /**
     * What deleting a preset does to the people who use it, for the question that asks first.
     *
     * @param boat the default, when it is known.
     */
    fun whatDeletingDoes(id: String, boat: String?, list: JsonElement?): String {
        if (boat != id) return "Anyone who chose it goes back to the default."
        val standard = list["builtIn"].array.find { it["name"].string == STANDARD }?.get("displayName").string ?: STANDARD
        return "It’s the default, so $standard becomes the default. Anyone who chose it goes back to the default too."
    }
}
