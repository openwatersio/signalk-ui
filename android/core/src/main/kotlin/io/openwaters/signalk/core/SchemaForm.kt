package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.util.regex.PatternSyntaxException

/**
 * A form made from a JSON Schema: what to draw for the values someone has entered, what its defaults fill in, and what is
 * wrong with it. A page of settings from a file is one, and so is anything else that describes itself with a schema. The
 * web draws the same schemas with src/settings/SettingsForm.tsx.
 *
 * @param patternWords what to say where a setting's pattern isn't met, by its place in the form, such as ".mmsi".
 * @param requiredWords what to say where a required setting is empty, by its name.
 */
data class SchemaForm(
    val schema: JsonObject,
    val patternWords: Map<String, String> = emptyMap(),
    val requiredWords: Map<String, String> = emptyMap(),
) {
    /** The form of a page of settings, for what the server answered. */
    constructor(file: SettingsFile, loaded: JsonElement, choices: Map<String, List<String>> = emptyMap()) :
        this(file.schema(loaded, choices), wordsIn(file, "pattern"), wordsIn(file, "required"))

    /** Settings under one heading, or under none. */
    data class Group(val path: List<String>, val title: String?, val fields: List<Field>, val part: Part = Part.SETTINGS)

    enum class Part {
        SETTINGS,
        /** One item of a list, which can be removed. */
        ITEM,
        /** The end of a list, where an item is added. It has the list's path and title, and no settings. */
        ADD,
    }

    data class Field(
        /** Where its value is in the form. */
        val path: List<String>,
        val title: String,
        val help: String?,
        val kind: Kind,
        val isRequired: Boolean,
        internal val schema: JsonObject,
    ) {
        /** As the web names it in an error, such as ".advanced.wsCompression". */
        val id: String get() = path.joinToString("") { ".$it" }

        /** Whether someone can take a choice back. One with a default would only go back to that, and nobody would see it. */
        val canBeEmpty: Boolean get() = !isRequired && schema["default"].let { it == null || it is JsonNull }
    }

    sealed interface Kind {
        data class Text(val isSecret: Boolean) : Kind
        data class Number(val isWhole: Boolean) : Kind
        data object Toggle : Kind
        data class Choice(val options: List<Option>) : Kind
    }

    data class Option(val value: JsonElement, val title: String)

    /** What to draw, from first to last. A group has its own heading, and the settings outside any share one without. */
    fun groups(values: JsonElement): List<Group> {
        val groups = mutableListOf<Group>()
        fun add(schema: JsonElement, path: List<String>, title: String?) {
            val loose = mutableListOf<Field>()
            fun flush() {
                if (loose.isNotEmpty()) groups += Group(path, title.takeIf { groups.none { it.path == path } }, loose.toList())
                loose.clear()
            }
            // The settings that one choice brings up come after the rest.
            val parts = listOf(schema) + schema["dependencies"].fields.flatMap { (choice, rule) ->
                val made = values.read(path + choice) ?: return@flatMap emptyList()
                rule["oneOf"].array.filter { branch ->
                    val asked = branch["properties"][choice]
                    isSame(asked["const"], made) || asked["enum"].array.any { isSame(it, made) }
                }
            }
            val seen = mutableSetOf<String>()
            for (part in parts) {
                val required = (schema["required"].array + part["required"].array).mapNotNull { it.string }
                for ((name, child) in part["properties"].fields) {
                    if (child !is JsonObject || !seen.add(name)) continue
                    val titled = child["title"].string ?: name
                    val item = itemOf(child)
                    if ("properties" in child || child["type"].string == "object") {
                        flush()
                        add(child, path + name, titled)
                    } else if (item != null) {
                        flush()
                        val list = path + name
                        val needed = item["required"].array.mapNotNull { it.string }
                        for (index in values.read(list).array.indices) {
                            val at = list + "$index"
                            val fields = item["properties"].fields.map { (name, setting) ->
                                Field(at + name, setting["title"].string ?: name, setting["description"].string, kindOf(setting as JsonObject, name)!!, name in needed, setting)
                            }
                            groups += Group(at, "${item["title"].string ?: "Item"} ${index + 1}", fields, Part.ITEM)
                        }
                        groups += Group(list, titled, emptyList(), Part.ADD)
                    } else kindOf(child, name)?.let { kind ->
                        loose += Field(path + name, titled, child["description"].string, kind, name in required, child)
                    }
                }
            }
            flush()
        }
        add(schema, emptyList(), null)
        return groups
    }

    /**
     * The values with the schema's defaults filled in, for the settings that show.
     *
     * @param isPlugin a plugin's settings start as the standard admin UI starts them: a menu of titled choices at the
     * first, and a default of null as none. The web's src/settings/defaults.ts does the same.
     */
    fun filled(values: JsonObject, isPlugin: Boolean = false): JsonObject {
        var filled = values
        // A default can bring up more settings with defaults of their own, and each pass goes one step further.
        repeat(10) {
            val before = filled
            for (field in groups(before).flatMap { it.fields }) {
                if (filled.read(field.path) != null) continue
                val given = field.schema["default"]?.takeUnless { isPlugin && it is JsonNull }
                val start = given ?: field.schema["oneOf"].array.firstOrNull()?.get("const").takeIf { isPlugin }
                if (start != null) filled = filled.write(field.path, start)
            }
            if (filled === before) return filled
        }
        return filled
    }

    /** The values with one more item at the end of a list, which starts with its defaults. */
    fun adding(list: List<String>, values: JsonObject): JsonObject {
        val items = values.read(list).array
        val added = values.write(list, JsonArray(items + JsonObject(emptyMap())))
        val fields = groups(added).find { it.path == list + "${items.size}" }?.fields.orEmpty()
        return fields.fold(added) { form, field -> field.schema["default"]?.let { form.write(field.path, it) } ?: form }
    }

    /** What is wrong, by the setting's `id` and in the order they show, for the settings that show. */
    fun errors(values: JsonElement): Map<String, String> =
        groups(values).flatMap { it.fields }.mapNotNull { field -> error(field, values.read(field.path))?.let { field.id to it } }.toMap()

    private fun error(field: Field, value: JsonElement?): String? {
        if (value == null || value is JsonNull || value.string == "") return if (field.isRequired) requiredWords[field.path.last()] ?: "Required" else null
        fun limit(name: String) = field.schema[name].number
        return when (field.kind) {
            is Kind.Choice -> if (field.kind.options.any { isSame(it.value, value) }) null else NOT_LISTED
            Kind.Toggle -> if (value.bool == null) "Must be boolean" else null
            is Kind.Number -> {
                val number = value.number
                val least = limit("minimum")
                val most = limit("maximum")
                val above = limit("exclusiveMinimum")
                val below = limit("exclusiveMaximum")
                when {
                    field.kind.isWhole && (number == null || number % 1 != 0.0) -> "Must be integer"
                    number == null -> "Must be number"
                    least != null && number < least -> "Must be >= ${plain(least)}"
                    most != null && number > most -> "Must be <= ${plain(most)}"
                    above != null && number <= above -> "Must be > ${plain(above)}"
                    below != null && number >= below -> "Must be < ${plain(below)}"
                    else -> null
                }
            }
            is Kind.Text -> {
                val text = value.string ?: return "Must be string"
                val length = text.codePointCount(0, text.length)
                val least = limit("minLength")
                val most = limit("maxLength")
                val pattern = field.schema["pattern"].string
                when {
                    least != null && length < least -> "Must NOT have fewer than ${plain(least)} characters"
                    most != null && length > most -> "Must NOT have more than ${plain(most)} characters"
                    pattern != null && !matches(pattern, text) -> patternWords[field.id] ?: "Must match pattern \"$pattern\""
                    else -> null
                }
            }
        }
    }

    companion object {
        const val NOT_LISTED = "Choose one from the list"
    }
}

private val SECRET = Regex("passw|passphrase|secret|token|api_?key", RegexOption.IGNORE_CASE)

private fun kindOf(schema: JsonObject, name: String): SchemaForm.Kind? {
    fun plainText(value: JsonElement) = value.string ?: value.text
    val titled = schema["oneOf"] as? JsonArray
    if (titled != null && titled.all { it["const"] != null }) return SchemaForm.Kind.Choice(titled.map { option ->
        val value = option["const"]!!
        SchemaForm.Option(value, option["title"].string ?: plainText(value))
    })
    (schema["enum"] as? JsonArray)?.let { options -> return SchemaForm.Kind.Choice(options.map { SchemaForm.Option(it, plainText(it)) }) }
    return when (schema["type"].string) {
        "boolean" -> SchemaForm.Kind.Toggle
        "number" -> SchemaForm.Kind.Number(isWhole = false)
        "integer" -> SchemaForm.Kind.Number(isWhole = true)
        "string" -> SchemaForm.Kind.Text(isSecret = schema["format"].string == "password" || SECRET.containsMatchIn(name))
        else -> null
    }
}

/** What each item of a list holds, for a list of things with plain settings. One that says anything more isn't drawn, as the form wouldn't follow it. */
private fun itemOf(schema: JsonObject): JsonObject? {
    if (schema["type"].string != "array" || schema.keys.any { it !in LIST }) return null
    val item = schema["items"] as? JsonObject ?: return null
    if (item["type"].string != "object") return null
    val settings = item["properties"].fields
    return item.takeIf { settings.isNotEmpty() && item.keys.all { it in ITEM } && settings.all { (name, setting) -> setting is JsonObject && kindOf(setting, name) != null } }
}

private val LIST = setOf("type", "title", "items")
private val ITEM = setOf("type", "title", "required", "properties")

private fun wordsIn(file: SettingsFile, kind: String) =
    file.json["errors"][kind].fields.mapNotNull { (key, words) -> words.string?.let { key to it } }.toMap()

/** A plugin can have a pattern that Java can't read, which nothing meets. */
private fun matches(pattern: String, text: String) = try {
    Regex(pattern).containsMatchIn(text)
} catch (_: PatternSyntaxException) {
    false
}

/**
 * This, with a value where the steps lead. Without a value, what is there is taken away, along with a group that leaves
 * with nothing in it, so that emptying a setting again is no change. An item of a list stays until someone removes it.
 */
fun JsonObject.writing(value: JsonElement?, path: List<String>): JsonObject {
    val written = write(path, value)
    val group = path.dropLast(1)
    val isItem = group.isNotEmpty() && read(group.dropLast(1)) is JsonArray
    return if (value == null && group.isNotEmpty() && !isItem && written.read(group).fields.isEmpty()) written.writing(null, group) else written
}

/** This, without the item of a list where the steps lead. */
fun JsonObject.removing(item: List<String>): JsonObject {
    val list = item.dropLast(1)
    return write(list, JsonArray(read(list).array.filterIndexed { index, _ -> "$index" != item.last() }))
}

/**
 * Where an item of a list would be with the removed ones still there, which stays the same when one before it goes.
 *
 * @param removed the same of each item that is gone.
 */
fun lastingPlace(item: List<String>, removed: Set<List<String>>): List<String> {
    val list = item.dropLast(1)
    return generateSequence(0) { it + 1 }.map { list + "$it" }.filter { it !in removed }.elementAt(item.last().toInt())
}

/** What is wrong, by a setting's `id`, once an item of a list is gone and those after it have moved up. */
fun Map<String, String>.withoutItem(item: List<String>): Map<String, String> {
    val list = item.dropLast(1).joinToString("") { ".$it" } + "."
    val gone = item.last().toInt()
    return entries.mapNotNull { (id, why) ->
        val index = id.takeIf { it.startsWith(list) }?.removePrefix(list)?.substringBefore('.')?.toInt()
        when {
            index == null || index < gone -> id to why
            index == gone -> null
            else -> "$list${index - 1}${id.removePrefix("$list$index")}" to why
        }
    }.toMap()
}

// On Android `\d` also takes digits of other scripts, which the conversion to a number refuses.
private val NUMBER = Regex("""[-+]?([0-9]+\.?[0-9]*|\.[0-9]+)(e[-+]?[0-9]+)?""", RegexOption.IGNORE_CASE)

/** What someone typed for a number: the number, nothing when it is empty, or the text when it isn't a number. */
fun enteredNumber(typed: String): JsonElement? {
    val text = typed.trim().replace(',', '.')
    if (text.isEmpty()) return null
    val number = text.takeIf(NUMBER::matches)?.toDoubleOrNull()?.takeIf { it.isFinite() } ?: return JsonPrimitive(text)
    return Json.parseToJsonElement(plain(number))
}

/** A value as someone types it: a number without ".0", and text as it is. */
val JsonElement.entry: String get() = string ?: if (number != null) text else ""

/** How a plugin's settings are shown. */
enum class PluginSettings {
    /** It has none. */
    NONE,
    /** The app's own form. */
    FORM,
    /** The web UI's page: the plugin brings a screen of its own, or describes its settings in a way this form doesn't draw. */
    WEB;

    companion object {
        /** @param plugin as the server lists it. */
        fun of(plugin: JsonElement?): PluginSettings = when {
            plugin["keywords"].array.any { it.string == "signalk-plugin-configurator" } -> WEB
            plugin["schema"]["properties"].fields.isEmpty() -> NONE
            plugin["uiSchema"].fields.isNotEmpty() || !isDrawn(JsonObject(plugin["schema"].fields)) -> WEB
            else -> FORM
        }

        /** What a schema can say that the form draws or checks. Anything else is the web's to show. */
        private val DRAWN = setOf(
            "type", "title", "description", "properties", "required", "default", "enum", "oneOf", "format", "minimum", "maximum", "exclusiveMinimum",
            "exclusiveMaximum", "minLength", "maxLength", "pattern", "\$schema", "\$id", "id", "examples", "additionalProperties",
        )

        private val NUMBERS = setOf("minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "minLength", "maxLength")

        /** Rules about a value that the form doesn't check for a choice, which is only checked to be one of those offered. */
        private val CHECKED = NUMBERS + "pattern"

        private fun isDrawn(group: JsonObject, isRoot: Boolean = true): Boolean {
            // A group's own default would have to be put together with those of its settings.
            if (group.keys.any { it !in DRAWN } || "oneOf" in group || "enum" in group || "default" in group || "format" in group) return false
            if (group["type"]?.let { it.string == "object" } == false) return false
            // The web has a button to add settings to a group that allows others.
            if ("additionalProperties" in group && group["additionalProperties"].bool != false) return false
            if ("required" in group && group["required"] !is JsonArray) return false
            // A group is saved once something in it is, so the form can't say that one must be there, or what one that isn't would need.
            if (!isRoot && ("required" in group || "description" in group)) return false
            val settings = group["properties"] as? JsonObject ?: return false
            val required = group["required"].array.mapNotNull { it.string }
            return settings.isNotEmpty() && settings.all { (name, setting) ->
                when {
                    setting !is JsonObject || setting.keys.any { it !in DRAWN } -> false
                    "properties" in setting || setting["type"].string == "object" -> name !in required && isDrawn(setting, isRoot = false)
                    "format" in setting && setting["format"].string != "password" -> false
                    "required" in setting || "additionalProperties" in setting -> false
                    // Older drafts wrote some rules another way, such as an "exclusiveMinimum" of true.
                    NUMBERS.any { it in setting && setting[it].number == null } || "pattern" in setting && setting["pattern"].string == null -> false
                    "type" in setting && setting["type"].string == null -> false
                    ("oneOf" in setting || "enum" in setting) && !isChoice(setting) -> false
                    else -> kindOf(setting, name) != null
                }
            }
        }

        /** Choices written as plain values, or each as one value with a title, that are all different. */
        private fun isChoice(setting: JsonObject): Boolean {
            if ("oneOf" in setting && "enum" in setting || setting.keys.any { it in CHECKED }) return false
            val values = if ("enum" in setting) (setting["enum"] as? JsonArray ?: return false).toList() else {
                val options = setting["oneOf"] as? JsonArray ?: return false
                if (options.any { it !is JsonObject || "const" !in it || it.keys.any { key -> key != "const" && key != "title" } }) return false
                options.map { it["const"]!! }
            }
            // The form takes null for a setting nobody filled in, so it can't save null as a choice.
            return values.isNotEmpty() && values.none { it is JsonNull } && values.indices.all { index -> values.take(index).none { isSame(it, values[index]) } }
        }
    }
}
