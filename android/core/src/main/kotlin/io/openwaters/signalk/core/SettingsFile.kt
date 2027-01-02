package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * A page of settings as a file: its form as a schema, and how the form's values map to what the server keeps. The web
 * reads the same files, and the cases in contract/settings hold what they mean. docs/specs/settings-forms.md describes
 * the format.
 *
 * A value that is absent is a Kotlin null here, and one that the server has as null is a [JsonNull].
 */
class SettingsFile(val json: JsonElement) {
    val address: String get() = json["address"].string.orEmpty()

    /** The settings an app shows and can't change, by their `id` in the form. A new MMSI makes the boat another one to the app. */
    val fixed: Set<String> get() = if (address == "/settings/boat") setOf(".mmsi") else emptySet()
    val title: String get() = json["title"].string.orEmpty()
    /** Where the server's answer comes from. */
    val load: String get() = json["load"].string.orEmpty()
    val saveMethod: String get() = json["save"]["method"].string ?: "PUT"
    val saveTo: String get() = json["save"]["to"].string.orEmpty()
    /** Code that maps the values, for a form that pointers can't describe. */
    val convert: String? get() = json["convert"].string
    val schema: JsonObject get() = json["schema"] as? JsonObject ?: EMPTY

    /** What is lost when a setting is turned off. */
    data class Loss(val title: String, val loss: String)

    /** The question before saving, in the file's words. */
    data class Question(val title: String, val action: String)

    /**
     * The form for one server's answer: without the settings that don't show for it, and with the ones the answer brings.
     *
     * @param choices each named list that a setting chooses from.
     */
    fun schema(loaded: JsonElement, choices: Map<String, List<String>> = emptyMap()): JsonObject {
        val named = settingsIn(schema).map { it.at }.toSet()

        fun fit(schema: JsonObject, isChosenLater: Boolean = false): JsonObject {
            val properties = mutableMapOf<String, JsonElement>()
            for ((name, setting) in schema["properties"].fields) {
                if (setting !is JsonObject) continue
                if ("properties" in setting) {
                    val group = fit(setting)
                    // A group with nothing in it has no heading either.
                    if (group["properties"].fields.isNotEmpty()) properties[name] = group
                    continue
                }
                if (!shows(setting, loaded)) continue
                val saved = setting["x-at"].string?.let { asField(setting, loaded.read(it)) }
                val fitted = withoutKeywords(setting).toMutableMap()
                // The form drops a setting it hides, so the default brings back what was saved.
                if (isChosenLater && saved != null) fitted["default"] = saved
                val other = setting["x-other"].string
                val text = saved.string
                if (other != null && !text.isNullOrEmpty() && setting["oneOf"].array.none { it["const"].string == text }) {
                    val choice = mapOf("const" to JsonPrimitive(text), "title" to JsonPrimitive(other.replace("{value}", text)))
                    fitted["oneOf"] = JsonArray(setting["oneOf"].array + JsonObject(choice))
                }
                setting["x-choices"].string?.let { list ->
                    fitted["enum"] = JsonArray(choices[list].orEmpty().map(::JsonPrimitive))
                    // What the boat has can name an item of a list, and a choice that the file writes can't.
                    fitted["x-choices"] = JsonPrimitive(list)
                }
                (setting["items"] as? JsonObject)?.let { fitted["items"] = fit(it) }
                properties[name] = JsonObject(fitted)
            }
            val others = othersIn(schema, loaded, named)
            for ((name) in others) properties[name] = JsonObject(mapOf("type" to JsonPrimitive("boolean"), "title" to JsonPrimitive(name)))

            val result = withoutKeywords(schema).toMutableMap()
            (schema["items"] as? JsonObject)?.let { result["items"] = fit(it) }
            if ("properties" in schema || others.isNotEmpty()) result["properties"] = JsonObject(properties)
            (schema["dependencies"] as? JsonObject)?.let { dependencies ->
                result["dependencies"] = JsonObject(dependencies.mapValues { (_, rule) ->
                    val branches = rule["oneOf"] as? JsonArray ?: return@mapValues rule
                    val fitted = JsonArray(branches.map { if (it is JsonObject) fit(it, isChosenLater = true) else it })
                    JsonObject(rule.fields + ("oneOf" to fitted))
                })
            }
            return JsonObject(result)
        }
        return fit(schema)
    }

    /** Every setting the form has for this answer, with the switches the answer brings. */
    private fun settings(loaded: JsonElement): List<Found> {
        val all = settingsIn(schema)
        val named = all.map { it.at }.toSet()
        fun others(schema: JsonElement, path: List<String> = emptyList()): List<Found> =
            othersIn(schema, loaded, named).map { (name, at) ->
                Found(path + name, at, JsonObject(mapOf("type" to JsonPrimitive("boolean"))))
            } + schema["properties"].fields.filterValues { it["properties"] != null }.flatMap { (name, group) -> others(group, path + name) }
        return all.filter { shows(it.setting, loaded) } + others(schema)
    }

    /** Whether the server's answer is what the form is for. Another one would show as a form with nothing in it, and a save would put that on the boat. */
    fun canRead(loaded: JsonElement): Boolean = convert != Antennas.NAME || Antennas.canRead(loaded)

    /** Whether the server's answer to a save says that it has it. Something in between can answer for it, and only the antennas' answer tells. */
    fun isSaved(answer: JsonElement): Boolean = convert != Antennas.NAME || Antennas.isSaved(answer)

    /** What the server's answer to a save asks a restart for, or nothing. Only the antennas' answer says. */
    fun restartIn(answer: JsonElement): String? = title.takeIf { convert == Antennas.NAME && answer["restartRequired"].bool == true }

    /** The server's answer as the form's values. A setting the answer doesn't have is left out, for its default. */
    fun values(loaded: JsonElement): JsonObject = if (convert == Antennas.NAME) Antennas.toForm(loaded) else settings(loaded).fold(EMPTY) { form, found ->
        asField(found.setting, loaded.read(found.at))?.let { form.write(found.path, it) } ?: form
    }

    /**
     * What to send. A setting that is empty and was empty isn't touched, so what the server had stays as it was. One that
     * was emptied is left out, or sent as its `x-empty`. One that only shows after a choice is sent while it shows.
     */
    fun body(form: JsonElement, loaded: JsonElement): JsonObject {
        if (convert == Antennas.NAME) return Antennas.toServer(form)
        val save = json["save"]
        var body = save["with"] as? JsonObject ?: EMPTY
        for (kept in save["keep"].array.mapNotNull { it.string }) {
            val value = loaded.read(kept) ?: continue
            body = if (kept.isEmpty()) JsonObject(body + value.fields) else body.write(steps(kept), value)
        }
        for (dropped in save["drop"].array.mapNotNull { it.string }) body = body.write(steps(dropped), null)
        for (found in settings(loaded)) {
            // One that the form has hidden keeps what the server has.
            if (!found.isChosen(form)) continue
            val value = form.read(found.path)
            val empty = found.setting["x-empty"]
            when {
                !isEmpty(value) -> body = body.write(steps(found.at), value)
                empty != null -> body = body.write(steps(found.at), empty)
                !isEmpty(loaded.read(found.at)) -> body = body.write(steps(found.at), null)
            }
        }
        val except = save["dropEmpty"]["except"] as? JsonArray ?: return body
        val kept = except.map { it.string }
        return JsonObject(body.filter { (name, value) -> !isEmpty(value) || "/$name" in kept })
    }

    /** What a restart is asked for after this save, or nothing. */
    fun restart(form: JsonElement, loaded: JsonElement): String? {
        json["restart"].string?.let { return it }
        fun filled(value: JsonElement?) = if (isEmpty(value)) null else value
        return settings(loaded).firstOrNull { found ->
            found.setting["x-restart"] != null &&
                !isSame(filled(form.read(found.path)), filled(asField(found.setting, loaded.read(found.at))))
        }?.setting["x-restart"].string
    }

    /** What turning settings off would lose, for the ones that say. */
    fun losses(form: JsonElement, loaded: JsonElement): List<Loss> = settings(loaded).mapNotNull { found ->
        val loss = found.setting["x-loss"].string ?: return@mapNotNull null
        if (!isOn(loaded.read(found.at)) || isOn(form.read(found.path))) return@mapNotNull null
        Loss(found.setting["title"].string ?: found.path.last(), loss)
    }

    fun question(losses: List<Loss>): Question? {
        val first = losses.firstOrNull() ?: return null
        val confirm = json["confirm"]
        val title =
            if (losses.size == 1) confirm["one"].string?.replace("{title}", first.title)
            else confirm["many"].string?.replace("{count}", losses.size.toString())
        return Question(title ?: return null, confirm["action"].string ?: return null)
    }

    companion object {
        /** The pages of settings that are files, by name, such as "boat". */
        val all: Map<String, SettingsFile> = settingsFiles.mapValues { SettingsFile(Json.parseToJsonElement(it.value)) }
    }
}

private val EMPTY = JsonObject(emptyMap())

/** The steps of a JSON Pointer, where a name's own "/" is written "~1" and its "~" is "~0". */
private fun steps(pointer: String) = pointer.split('/').drop(1).map { it.replace("~1", "/").replace("~0", "~") }

private fun pointerStep(name: String) = "/" + name.replace("~", "~0").replace("/", "~1")

/** What is at a JSON Pointer, such as "/options/ssl". */
fun JsonElement.read(pointer: String): JsonElement? = read(steps(pointer))

/** What is where the steps lead. In a list, a step is the place of an item, from 0. */
fun JsonElement.read(path: List<String>): JsonElement? =
    path.fold(this as JsonElement?) { value, step -> if (value is JsonArray) step.toIntOrNull()?.let(value::getOrNull) else value[step] }

/** With a value where the steps lead, and the groups on the way. Without a value, what is there is taken away. An item that a list doesn't have changes nothing. */
internal fun JsonObject.write(path: List<String>, value: JsonElement?): JsonObject {
    val first = path.firstOrNull() ?: return this
    val inside = this[first]
    val item = path.getOrNull(1)?.toIntOrNull()
    val child = when {
        path.size == 1 -> value
        inside is JsonArray && item != null -> JsonArray(inside.mapIndexed { index, it -> if (index == item && it is JsonObject) it.write(path.drop(2), value) else it })
        else -> (inside as? JsonObject ?: EMPTY).write(path.drop(1), value)
    }
    return JsonObject(if (child == null) this - first else this + (first to child))
}

private fun isEmpty(value: JsonElement?) = value == null || value is JsonNull || value.string == ""

/** Compares the text, which writes 36 and 36.0 alike. A [JsonPrimitive] keeps a number as it was written, so the two aren't equal as they are. */
internal fun isSame(one: JsonElement?, other: JsonElement?) = one?.text == other?.text

/** Whether two values hold the same, in whatever order their fields are and however a number was written. */
fun JsonElement.holdsSameAs(other: JsonElement): Boolean = when {
    this is JsonObject && other is JsonObject -> keys == other.keys && all { (key, value) -> value.holdsSameAs(other.getValue(key)) }
    this is JsonArray && other is JsonArray -> size == other.size && indices.all { this[it].holdsSameAs(other[it]) }
    else -> isSame(this, other)
}

/**
 * These settings with what someone changed in them since [from], put onto [onto]: what the boat has by now. A setting
 * they left alone follows the boat, so that a save doesn't put back what someone else changed meanwhile.
 */
fun JsonObject.rebased(from: JsonObject, onto: JsonObject): JsonObject {
    fun isGroup(value: JsonElement?) = value == null || value is JsonObject
    // In the boat's order, so that a save moves nothing in what is saved.
    val settings = (onto.keys + keys + from.keys).mapNotNull { name ->
        val mine = this[name]
        val was = from[name]
        val now = onto[name]
        val isLeftAlone = if (mine == null || was == null) mine == was else mine.holdsSameAs(was)
        val value = when {
            isLeftAlone -> now
            // A group is gone here once its last setting is cleared, and gone there when someone removed it. What each side did
            // to the settings in it still counts one by one.
            isGroup(mine) && isGroup(was) && isGroup(now) && listOf(mine, was, now).count { it != null } >= 2 ->
                (mine as? JsonObject ?: EMPTY).rebased(was as? JsonObject ?: EMPTY, now as? JsonObject ?: EMPTY).takeIf { it.isNotEmpty() }
            else -> mine
        }
        value?.let { name to it }
    }
    return JsonObject(settings.toMap())
}

/** Whether a value counts as on, as the web's code reads it. */
private fun isOn(value: JsonElement?): Boolean = when (value) {
    null, is JsonNull -> false
    is JsonPrimitive -> value.bool ?: value.number?.let { it != 0.0 } ?: value.content.isNotEmpty()
    else -> true
}

/** One setting, with where its value is in the form and in the server's answer. */
private class Found(val path: List<String>, val at: String, val setting: JsonObject, val after: ChosenBy? = null) {
    /** Whether the form has the choice that brings the setting up. */
    fun isChosen(form: JsonElement) = after == null || isSame(form.read(after.path), after.value)
}

/** Where a choice is in the form, and what it has to be for a setting to show. */
private class ChosenBy(val path: List<String>, val value: JsonElement?)

private fun shows(setting: JsonObject, loaded: JsonElement): Boolean {
    val condition = setting["x-when"] ?: return true
    if (condition.string == "present") return setting["x-at"].string?.let(loaded::read) != null
    val value = condition["at"].string?.let(loaded::read)
    condition["type"]?.let { types -> return typeOf(value) in types.array.map { it.string } }
    condition["not"]?.let { return !isSame(value, it) }
    return isSame(value, condition["is"])
}

private fun typeOf(value: JsonElement?) = when {
    value == null -> "absent"
    value is JsonNull -> "null"
    value.string != null -> "string"
    value.bool != null -> "boolean"
    value.number != null -> "number"
    else -> "object"
}

/**
 * What a setting holds as the form has it: a number, even when the server keeps it as text, and nothing for empty text. A
 * setting with a default keeps a value the server has as empty, or the form would fill in the default and save it.
 */
private fun asField(setting: JsonObject, value: JsonElement?): JsonElement? {
    if (isEmpty(value)) return value.takeIf { "default" in setting }
    if (setting["type"].string !in setOf("number", "integer")) return value
    value.number?.let { return value.takeIf { _ -> it.isFinite() } }
    value.bool?.let { return JsonPrimitive(if (it) 1 else 0) }
    // Kotlin also reads "12d" and "12f" as numbers, which the web doesn't.
    val number = value.string?.trim()?.takeIf { it.isNotEmpty() && it.last() in "0123456789." }?.toDoubleOrNull()?.takeIf { it.isFinite() }
    return number?.let { Json.parseToJsonElement(plain(it)) }
}

/** The settings that have a place in the server's answer, with those that only show after a choice. */
private fun settingsIn(schema: JsonElement, path: List<String> = emptyList()): List<Found> {
    val branches = schema["dependencies"].fields.flatMap { (choice, rule) ->
        rule["oneOf"].array.map { part -> part to ChosenBy(path + choice, part["properties"][choice]["const"]) }
    }
    return (listOf(schema to null) + branches).flatMap { (part, after) ->
        part["properties"].fields.flatMap { (name, setting) ->
            val at = setting["x-at"].string
            when {
                setting !is JsonObject -> emptyList()
                "properties" in setting -> settingsIn(setting, path + name)
                at == null -> emptyList()
                else -> listOf(Found(path + name, at, setting, after))
            }
        }
    }
}

/** The names a group's `x-others` finds in the answer that no setting is for, each with where it is kept. */
private fun othersIn(group: JsonElement, loaded: JsonElement, named: Set<String>): List<Pair<String, String>> {
    val others = group["x-others"].string ?: return emptyList()
    return loaded.read(others).fields.keys.map { it to others + pointerStep(it) }.filter { (_, at) -> at !in named }
}

private fun withoutKeywords(schema: JsonObject) = JsonObject(schema.filterKeys { !it.startsWith("x-") })
