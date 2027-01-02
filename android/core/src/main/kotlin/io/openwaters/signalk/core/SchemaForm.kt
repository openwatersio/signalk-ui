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
    data class Group(val path: List<String>, val title: String?, val fields: List<Field>)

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
        data class Choice(val options: kotlin.collections.List<Option>) : Kind
        /**
         * A list of values that are all described alike.
         *
         * @param item what the schema says of each of them.
         * @param isGroup whether each is a group of settings, which has a form of its own, or one setting.
         */
        data class List(val item: JsonObject, val isGroup: Boolean) : Kind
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
                    if ("properties" in child || child["type"].string == "object") {
                        flush()
                        add(child, path + name, titled)
                    } else (listKind(child, name) ?: kindOf(child, name))?.let { kind ->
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
                // What was saved where a group is now, such as by an older version of a plugin, isn't written over.
                if (field.path.indices.drop(1).any { filled.read(field.path.take(it))?.let { above -> above !is JsonObject } == true }) continue
                val held = filled.read(field.path)
                if (field.kind is Kind.List) {
                    // A list that isn't there is an empty one, which the standard admin UI gives plugins, and many would crash without it.
                    val items = held as? JsonArray ?: (if (held == null) field.schema["default"] as? JsonArray ?: JsonArray(emptyList()) else null) ?: continue
                    val form = itemForm(field)
                    val whole = if (form == null) items else JsonArray(items.map { if (it is JsonObject) form.filled(it, isPlugin) else it })
                    if (whole != held) filled = filled.write(field.path, whole)
                    continue
                }
                if (held != null) continue
                val given = field.schema["default"]?.takeUnless { isPlugin && it is JsonNull }
                val start = given ?: field.schema["oneOf"].array.firstOrNull()?.get("const").takeIf { isPlugin }
                if (start != null) filled = filled.write(field.path, start)
            }
            if (filled === before) return filled
        }
        return filled
    }

    /**
     * What is wrong, by the setting's `id` and in the order they show, for the settings that show. What is wrong in an item
     * of a list is by the list's `id`, the item's place and the setting's `id` in it, such as ".servers.0.host".
     */
    fun errors(values: JsonElement): Map<String, String> = groups(values).flatMap { it.fields }.flatMap { field ->
        val value = values.read(field.path)
        // Only a list that isn't there at all is empty. Anything else in its place is none.
        if (field.kind is Kind.List && value != null && value !is JsonArray) return@flatMap listOf(field.id to "Must be array")
        if (field.kind !is Kind.List || value !is JsonArray) return@flatMap listOfNotNull(error(field, value)?.let { field.id to it })
        val form = itemForm(field)
        value.flatMapIndexed { index, item ->
            val at = "${field.id}.$index"
            when {
                form == null -> listOfNotNull(itemError(itemField(field, item, index), item)?.let { at to it })
                item !is JsonObject -> listOf(at to "Must be object")
                else -> form.errors(item).map { (id, words) -> "$at$id" to words }
            }
        }
    }.toMap()

    /**
     * An item that was added and not filled in is nothing, which is none of what the list holds. Nor is an empty text a
     * number or, unless it is listed, a choice. A setting outside a list that is empty isn't saved, and an item is.
     */
    private fun itemError(one: Field, item: JsonElement): String? = when (val kind = one.kind) {
        is Kind.Number -> if (item is JsonNull || item.string == "") (if (kind.isWhole) "Must be integer" else "Must be number") else error(one, item)
        is Kind.Choice -> if (kind.options.any { isSame(it.value, item) }) null else NOT_LISTED
        else -> if (item is JsonNull) "Must be string" else error(one, item)
    }

    /** The form of one item of a list whose items are groups of settings. */
    fun itemForm(list: Field): SchemaForm? = (list.kind as? Kind.List)?.takeIf { it.isGroup }?.let { SchemaForm(it.item, requiredWords = requiredWords) }

    /** The one setting that an item is, in a list of plain values. It is called as the item is. */
    fun itemField(list: Field, value: JsonElement?, index: Int): Field {
        val item = (list.kind as Kind.List).item
        return Field(list.path, itemName(list, value, index), null, kindOf(item, list.path.last())!!, isRequired = false, item)
    }

    /** An item to add to a list: a group with its defaults, and a plain value with its default or still to fill in. */
    fun newItem(list: Field, isPlugin: Boolean = false): JsonElement {
        itemForm(list)?.let { return it.filled(JsonObject(emptyMap()), isPlugin) }
        val item = (list.kind as Kind.List).item
        return item["default"]?.takeUnless { isPlugin && it is JsonNull } ?: item["oneOf"].array.firstOrNull()?.get("const").takeIf { isPlugin } ?: JsonNull
    }

    /**
     * What to call one item of a list: its own name if it has one, or the first text in it. A default says nothing about
     * which item it is, so it isn't used. Nor is a choice that the schema writes, which says what an item is like, as one
     * of what the boat has (`x-choices`) says which it is. Nor is a secret, which a heading would show, or text the schema
     * doesn't list, which might be one. Without a name it is numbered, as what the schema calls each one. The web's `itemName`, in
     * src/settings/schema.ts, differs: it also takes a choice that the schema writes.
     */
    fun itemName(list: Field, value: JsonElement?, index: Int): String {
        val item = (list.kind as Kind.List).item
        val texts = (value as? JsonObject).orEmpty().mapNotNull { (name, held) ->
            val listed = item["properties"][name] as? JsonObject ?: return@mapNotNull null
            val text = held.string?.takeIf { it.isNotBlank() && it != listed["default"].string } ?: return@mapNotNull null
            if ("x-choices" in listed || kindOf(listed, name) == SchemaForm.Kind.Text(isSecret = false)) name to text else null
        }
        (texts.find { NAMES_IT.containsMatchIn(it.first) } ?: texts.firstOrNull())?.let { return it.second }
        return "${item["title"].string?.ifEmpty { null } ?: "Item"} ${index + 1}"
    }

    private fun error(field: Field, value: JsonElement?): String? {
        // Typing a setting empty takes it away. An empty text that is there is a default or was saved, and the schema's rules hold for it.
        val isHeldEmpty = value.string == "" && field.kind is Kind.Text && !field.isRequired
        if (value == null || value is JsonNull || value.string == "" && !isHeldEmpty) return if (field.isRequired) requiredWords[field.path.last()] ?: "Required" else null
        fun limit(name: String) = field.schema[name].number
        return when (field.kind) {
            // What is wrong in its items is said of each of them.
            is Kind.List -> if (value is JsonArray) null else "Must be array"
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

/** The settings an item is likely called by. */
private val NAMES_IT = Regex("name|title|label", RegexOption.IGNORE_CASE)

/** A list whose items are all one setting this form draws, or all one group of settings. */
private fun listKind(schema: JsonObject, name: String): SchemaForm.Kind.List? {
    if (schema["type"].string != "array") return null
    val item = schema["items"] as? JsonObject ?: return null
    val isGroup = "properties" in item || item["type"].string == "object"
    // A switch is on or off, and an item that was only added is neither.
    val one = if (isGroup) null else kindOf(item, name)?.takeUnless { it == SchemaForm.Kind.Toggle }
    return if (isGroup || one != null) SchemaForm.Kind.List(item, isGroup) else null
}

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

private fun wordsIn(file: SettingsFile, kind: String) =
    file.json["errors"][kind].fields.mapNotNull { (key, words) -> words.string?.let { key to it } }.toMap()

/** A plugin can have a pattern that Java can't read, which nothing meets. */
private fun matches(pattern: String, text: String) = try {
    javaScriptRegex(pattern).containsMatchIn(text)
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

// On Android `\d` also takes digits of other scripts, which the conversion to a number refuses.
private val NUMBER = Regex("""[-+]?([0-9]+\.?[0-9]*|\.[0-9]+)(e[-+]?[0-9]+)?""", RegexOption.IGNORE_CASE)

/** What someone typed for a number: the number, nothing when it is empty, or the text when it isn't a number. */
fun enteredNumber(typed: String): JsonElement? {
    val text = typed.trim().replace(',', '.')
    if (text.isEmpty()) return null
    val number = text.takeIf(NUMBER::matches)?.toDoubleOrNull()?.takeIf { it.isFinite() } ?: return JsonPrimitive(text)
    return Json.parseToJsonElement(plain(number))
}

/**
 * What was wrong in the items of a list, once they are in other places, so that it stays with its own item.
 *
 * @param list the list's `id`.
 * @param from for each place, where its item was, or nothing for one that is new.
 */
fun Map<String, String>.withItemsMoved(list: String, from: List<Int?>): Map<String, String> = entries.mapNotNull { (id, words) ->
    val rest = id.removePrefix("$list.").takeIf { id.startsWith("$list.") } ?: return@mapNotNull id to words
    val was = rest.substringBefore('.').toIntOrNull() ?: return@mapNotNull id to words
    val place = from.indexOf(was).takeIf { it >= 0 } ?: return@mapNotNull null
    "$list.$place${rest.removePrefix(was.toString())}" to words
}.toMap()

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

        /** What a schema can say of a list. How many items it may have, and that they differ, the form doesn't check. */
        private val LISTED = setOf("type", "title", "description", "items", "default")

        /** @param inList whether the group is an item of a list, which has no lists of its own here. */
        private fun isDrawn(group: JsonObject, isRoot: Boolean = true, inList: Boolean = false): Boolean {
            // A group's own default would have to be put together with those of its settings.
            if (group.keys.any { it !in DRAWN } || "oneOf" in group || "enum" in group || "default" in group || "format" in group) return false
            if (group["type"]?.let { it.string == "object" } == false) return false
            // The web has a button to add settings to a group that allows others.
            if ("additionalProperties" in group && group["additionalProperties"].bool != false) return false
            // An item that was saved with more than the schema lists would have to be refused, which the form doesn't check.
            if (inList && "additionalProperties" in group) return false
            if ("required" in group && group["required"] !is JsonArray) return false
            // A group is saved once something in it is, so the form can't say that one must be there, or what one that isn't would need.
            if (!isRoot && ("required" in group || "description" in group)) return false
            val settings = group["properties"] as? JsonObject ?: return false
            val required = group["required"].array.mapNotNull { it.string }
            return settings.isNotEmpty() && settings.all { (name, setting) ->
                when {
                    setting !is JsonObject -> false
                    setting["type"].string == "array" -> !inList && isList(setting, name)
                    else -> isSetting(setting, name, isRequired = name in required, inList)
                }
            }
        }

        /**
         * A list of one kind of thing: a setting the form draws, or a group of them. An item that is a group is there
         * once it is added, so it can say what it needs.
         */
        private fun isList(list: JsonObject, name: String): Boolean {
            if (list.keys.any { it !in LISTED } || "default" in list && list["default"] !is JsonArray) return false
            val item = list["items"] as? JsonObject ?: return false
            return if ("properties" in item || item["type"].string == "object") isDrawn(item, isRoot = true, inList = true) else isSetting(item, name, isRequired = false, inList = true) && listKind(list, name) != null
        }

        private fun isSetting(setting: JsonObject, name: String, isRequired: Boolean, inList: Boolean): Boolean = when {
                    setting.keys.any { it !in DRAWN } -> false
                    "properties" in setting || setting["type"].string == "object" -> !isRequired && isDrawn(setting, isRoot = false, inList = inList)
                    "format" in setting && setting["format"].string != "password" -> false
                    "required" in setting || "additionalProperties" in setting -> false
                    // Older drafts wrote some rules another way, such as an "exclusiveMinimum" of true.
                    NUMBERS.any { it in setting && setting[it].number == null } || "pattern" in setting && setting["pattern"].string == null -> false
                    "type" in setting && setting["type"].string == null -> false
                    ("oneOf" in setting || "enum" in setting) && !isChoice(setting) -> false
                    else -> kindOf(setting, name) != null
        }

        /** Choices written as plain values, or each as one value with a title, that are all different. */
        private fun isChoice(setting: JsonObject): Boolean {
            if ("oneOf" in setting && "enum" in setting || setting.keys.any { it in CHECKED }) return false
            val values = if ("enum" in setting) (setting["enum"] as? JsonArray ?: return false).toList() else {
                val options = setting["oneOf"] as? JsonArray ?: return false
                if (options.any { it !is JsonObject || "const" !in it || it.keys.any { key -> key != "const" && key != "title" } }) return false
                options.map { it["const"]!! }
            }
            // A choice of another type than the setting's is one the schema refuses, and one with no plain type says more than a menu can.
            val fits: (JsonElement) -> Boolean = when (setting["type"]) {
                null -> { value -> value is JsonPrimitive }
                JsonPrimitive("string") -> { value -> value.string != null }
                JsonPrimitive("number") -> { value -> value.number != null }
                JsonPrimitive("integer") -> { value -> value.number?.let { it % 1 == 0.0 } == true }
                JsonPrimitive("boolean") -> { value -> value.bool != null }
                else -> { _ -> false }
            }
            // The form takes null for a setting nobody filled in, so it can't save null as a choice.
            return values.isNotEmpty() && values.all(fits) && values.none { it is JsonNull } && values.indices.all { index -> values.take(index).none { isSame(it, values[index]) } }
        }
    }
}
