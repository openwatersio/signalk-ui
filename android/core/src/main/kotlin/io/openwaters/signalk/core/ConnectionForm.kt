package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** What the form is made of, which the web's src/settings/connection-kinds.json says. */
private val TABLE = Json.parseToJsonElement(connectionKinds)
private val TYPES = TABLE["types"].fields
/** The one type with fields of its own instead of ways of connecting. */
private val PLAYBACK = TABLE["playback"]
private val PLAYBACK_TYPE = PLAYBACK["type"].string!!
private val FIELDS = TABLE["fields"].fields
private val REQUIRED = namesIn(TABLE["required"])
private val REQUIRED_WITHOUT_DEFAULT = namesIn(TABLE["requiredWithoutDefault"])
private val PATTERN_WORDS = wordsIn("pattern")
private val REQUIRED_WORDS = wordsIn("required")
/** Settings that are whole numbers. The standard admin UI saves some of them as text, which is empty when cleared. */
private val NUMBERS = FIELDS.filterValues { it["type"].string == "integer" }.keys
private val DIGITS = javaScriptRegex("""^\s*(\d*)\s*$""")

/** The title is the web's, in src/pages/RemoteAccess.tsx. */
private val TOKEN = schemaOf("type" to "string", "format" to "password", "title" to "Authentication token")

private fun namesIn(list: JsonElement?) = list.array.mapNotNull { it.string }.toSet()
private fun wordsIn(kind: String) = TABLE["errors"][kind].fields.mapValues { it.value.string.orEmpty() }
private fun schemaOf(vararg parts: Pair<String, String>) = JsonObject(parts.associate { (name, value) -> name to JsonPrimitive(value) })

/** Whether there is nothing in it. */
internal val JsonElement?.isBlank get() = this == null || this is JsonNull || string == ""

/** Without the settings that are there and empty. */
fun JsonObject.withoutEmpty() = JsonObject(filterValues { it !is JsonNull })

/**
 * The form for a connection: the settings its type and its way of connecting need. The web's is src/settings/connections.ts,
 * and the cases in contract/connections hold what both do.
 *
 * Its values tell a setting that is empty, a [JsonNull], from one that isn't there, which starts as its default.
 *
 * @param connection the saved one that it is for. A new one has none.
 * @param ports the serial ports to suggest.
 * @param hasCanboat whether Signal K has canboat's programs, which some ways of connecting need.
 */
class ConnectionForm(private val connection: BoatConnection? = null, private val ports: List<String> = emptyList(), private val hasCanboat: Boolean = false) {
    private val savedType = connection?.fields?.get("type").string
    private val saved = connection?.fields?.get("options").fields

    /** What to suggest under a text field, by the setting's `id`. There can be none, or none yet. */
    val suggestions: Map<String, List<String>> get() = mapOf(".device" to ports)

    /** The ways a type can connect, with one this connection has that the table doesn't, or that needs canboat. */
    private fun waysOf(type: String?): Map<String, JsonElement> {
        val own = saved["type"].string?.takeIf { it.isNotEmpty() && savedType == type }
        val ways = TYPES[type]?.get("kinds").fields.filter { (name, way) -> way["needsCanboat"].bool != true || hasCanboat || name == own }
        return if (own == null || own in ways || type !in TYPES) ways else ways + (own to schemaOf("title" to own))
    }

    /** What the settings that show for a way of connecting start as, in order. */
    private fun startsOf(type: String?, kind: String?) =
        shownBy(type, kind).associateWith { defaultsOf(type, kind)[it] ?: FIELDS[it]["default"] }

    private fun fieldOf(name: String): JsonObject {
        val field = JsonObject(FIELDS[name].fields)
        return when (name) {
            "format" -> field.offering(saved[name])
            "selfHandling" -> field.offering(saved[name], TABLE["manualSelf"])
            "dataType" -> {
                val canboat = TABLE["canboatFile"]!!
                (if (hasCanboat) JsonObject(field + ("oneOf" to JsonArray(field["oneOf"].array + canboat))) else field).offering(saved[name], canboat)
            }
            else -> field
        }
    }

    private fun isRequired(name: String, type: String?, kind: String?): Boolean {
        // The server keeps a value that is only left out, so one that was set can't be taken away.
        if (name in namesIn(wayOf(type, kind)["optional"]) && saved[name].isBlank) return false
        return name in REQUIRED || name in REQUIRED_WITHOUT_DEFAULT && defaultsOf(type, kind)[name] == null
    }

    /** Every setting that shows for the type and the way of connecting in the values, as a schema without choices to follow. */
    fun schema(values: JsonObject): JsonObject {
        val type = values["type"].string
        val kind = values["kind"].string
        val properties = LinkedHashMap(TABLE["common"].fields - "kind")
        val required = mutableListOf("id", "type")
        // A name made elsewhere that breaks the pattern can stay, and any other has to fit.
        val pattern = properties["id"]["pattern"].string
        if (connection != null && pattern != null && !javaScriptRegex(pattern).containsMatchIn(connection.id))
            properties["id"] = JsonObject(properties["id"].fields + ("pattern" to JsonPrimitive("^${escaped(connection.id)}$|$pattern")))
        // One the table doesn't have is Execute, which runs a command. It has no title but its name.
        val types = TYPES + (PLAYBACK_TYPE to PLAYBACK!!)
        val other = savedType?.takeIf { it.isNotEmpty() && it !in types }
        properties["type"] = menu("type", if (other == null) types else types + (other to schemaOf("title" to other)))
        if (type in TYPES) {
            properties["kind"] = menu("kind", waysOf(type))
            required += "kind"
        }
        for ((name, start) in startsOf(type, kind)) {
            properties[name] = JsonObject(fieldOf(name) + listOfNotNull(start?.let { "default" to it }))
            if (isRequired(name, type, kind)) required += name
        }
        return JsonObject(mapOf("type" to JsonPrimitive("object"), "required" to JsonArray(required.map(::JsonPrimitive)), "properties" to JsonObject(properties)))
    }

    /** What a page draws and checks, with what lets it in to another server. A saved connection's own page enables it. */
    fun form(values: JsonObject): SchemaForm {
        val schema = schema(values)
        val properties = schema["properties"].fields
        val shown = LinkedHashMap(if (connection == null) properties else properties - "enabled")
        if (takesToken(values["type"].string, values["kind"].string)) shown["token"] = TOKEN
        return SchemaForm(JsonObject(schema + ("properties" to JsonObject(shown))), PATTERN_WORDS, REQUIRED_WORDS)
    }

    /** The values with the defaults of what isn't there. */
    fun filled(values: JsonObject): JsonObject {
        // A type's default brings up a way of connecting, and that one's brings up its settings.
        val next = SchemaForm(schema(values)).filled(values)
        return if (next === values) values else filled(next)
    }

    /** What the connection's form starts with. */
    fun start(): JsonObject = filled(connection?.let(::valuesOf) ?: JsonObject(emptyMap()))

    /** The values once someone has entered one, or emptied it. */
    fun entering(value: JsonElement?, name: String, values: JsonObject): JsonObject = when (name) {
        "type", "kind" -> value.string?.let { choose(name, it, values) } ?: values
        // It is pasted from somewhere else, and can bring a space along.
        "token" -> JsonObject(values + (name to (value.string?.trim()?.takeIf { it.isNotEmpty() }?.let(::JsonPrimitive) ?: JsonNull)))
        else -> JsonObject(values + (name to (value ?: JsonNull)))
    }

    /**
     * The values once someone has chosen another type or another way of connecting. What shows both before and after stays,
     * except that a default goes with what it was for.
     */
    private fun choose(menu: String, choice: String, values: JsonObject): JsonObject {
        val oldType = values["type"].string
        val oldKind = values["kind"].string
        if (values[menu].string == choice) return values
        val type = if (menu == "type") choice else oldType
        val ways = TYPES[type]["kinds"].fields.keys
        val kind = if (menu == "kind") choice else oldKind?.takeIf { it in ways } ?: ways.firstOrNull()
        val before = startsOf(oldType, oldKind)
        val after = startsOf(type, kind)
        val next = LinkedHashMap(values)
        next["type"] = JsonPrimitive(type)
        if (kind != null || "kind" in next) next["kind"] = JsonPrimitive(kind)
        for (name in before.keys) if (name in next && name !in after) next[name] = JsonNull
        for ((name, start) in after) {
            val wasShown = name in before
            val value = next[name]
            // What someone emptied stays empty while it is in sight, and what they entered stays.
            if (value is JsonNull && wasShown) continue
            if (value != null && value !is JsonNull && before[name]?.let { isSame(it, value) } != true) continue
            if (start != null) next[name] = start
            // Left out, and not empty, so that it gets a default again where there is one.
            else if (wasShown) next -= name
        }
        return JsonObject(next)
    }

    /** One that Signal K found on the network, with what to call it. */
    data class Found(val connection: BoatConnection, val name: String, val line: String)

    companion object {
        fun titleOf(type: String?, kind: String?): String =
            if (type == PLAYBACK_TYPE) PLAYBACK["title"].string.orEmpty()
            else listOfNotNull(TYPES[type]["title"].string ?: type, wayOf(type, kind)["title"].string).joinToString(" · ")

        /** Only these send what lets them in. */
        internal fun takesToken(type: String?, kind: String?) = type == "SignalK" && (kind == "ws" || kind == "wss")

        /** A connection as the form's values, with the settings the form doesn't show. */
        fun valuesOf(connection: BoatConnection): JsonObject {
            val options = connection.fields["options"].fields - "type"
            // What was cleared can be kept as empty text, and is as empty as what was never set.
            val values = LinkedHashMap(options.filterValues { it.string != "" })
            for (name in NUMBERS) {
                val digits = options[name].string?.let(DIGITS::find)?.groupValues?.get(1) ?: continue
                if (digits.isEmpty()) values[name] = JsonNull
                // One too large to be a number stays text, which the form refuses.
                else digits.toDouble().takeIf { it.isFinite() }?.let { values[name] = Json.parseToJsonElement(plain(it)) }
            }
            values["id"] = JsonPrimitive(connection.id)
            for (name in listOf("enabled", "logging", "type")) values[name] = connection.fields[name] ?: JsonNull
            values["kind"] = connection.fields["options"]["type"] ?: JsonNull
            return JsonObject(values)
        }

        /**
         * What someone entered for a connection that has changed since, as values for what it is by now. What they left
         * alone follows the connection.
         */
        fun moved(values: JsonObject, from: BoatConnection, to: BoatConnection): JsonObject {
            val was = ConnectionForm(from).start()
            val now = ConnectionForm(to).start()
            fun isLeft(name: String): Boolean {
                val mine = values[name] ?: JsonNull
                return mine.holdsSameAs(was[name] ?: JsonNull)
            }
            fun JsonObject.put(names: Collection<String>, from: JsonObject) = JsonObject(this - names.toSet() + from.filterKeys { it in names })
            val moved = now.put((was.keys + values.keys).filterNot(::isLeft), values)
            if (!isLeft("type") || !isLeft("kind")) return moved
            // What only the old way of connecting shows can't be saved, so it would be a change that nobody sees.
            fun shown(form: JsonObject): List<String> {
                val type = form["type"].string
                val kind = form["kind"].string
                return shownBy(type, kind) + listOfNotNull("token".takeIf { takesToken(type, kind) })
            }
            return moved.put(shown(was) - shown(moved).toSet(), now)
        }

        /**
         * Whether saving would send a token or a password to another server than it was entered or saved for, or another way,
         * such as without encryption, when one of the two was changed here and the other elsewhere.
         *
         * @param entered the values in the form, and [moved] the same once they are moved [to] what the connection is by now.
         */
        fun givesSecretAway(entered: JsonObject, moved: JsonObject, to: BoatConnection): Boolean {
            val now = ConnectionForm(to).start()
            val way = shownBy(moved["type"].string, moved["kind"].string).filter { it == "host" || it == "port" || it == "selfsignedcert" } + "kind"
            // A switch that was never touched is off.
            fun valueOf(name: String, form: JsonObject) = form[name]?.takeIf { it.bool != false } ?: JsonNull
            return secretsOf(moved).any { secret ->
                fun isSame(other: JsonObject) = (way + secret).all { valueOf(it, moved).holdsSameAs(valueOf(it, other)) }
                !moved[secret].isBlank && !isSame(entered) && !isSame(now)
            }
        }

        /** The values with the token or password emptied, which then has to be entered again. */
        fun withoutSecrets(values: JsonObject) = JsonObject(values + secretsOf(values).associateWith { JsonNull })

        /** The settings that let it in where it connects to. */
        private fun secretsOf(values: JsonObject): List<String> {
            val type = values["type"].string
            val kind = values["kind"].string
            return shownBy(type, kind).filter { FIELDS[it]["format"].string == "password" } + listOfNotNull("token".takeIf { takesToken(type, kind) })
        }

        /**
         * What to send to save the form. The server merges the options into what it has, and drops all of them when the way of
         * connecting changes. Lists it keeps whole, such as talker groups, go back as they were.
         */
        fun body(values: JsonObject, original: BoatConnection? = null): JsonObject {
            val form = values.withoutEmpty()
            val type = form["type"].string.orEmpty()
            val kind = form["kind"].string
            val before = original?.fields?.get("options").fields
            // Without ways of connecting, all that it has stays.
            val isSameWay = original != null && original.fields["type"].string == type && (type !in TYPES || before["type"].string == kind)
            val defaults = defaultsOf(type, kind)
            val sent = LinkedHashMap<String, JsonElement?>()
            for (name in shownBy(type, kind)) sent[name] = form[name] ?: defaults[name]
            // The server keeps what it has for anything left out.
            if ("password" in sent && isSameWay && !before["password"].isBlank && sent["password"].isBlank) sent["password"] = JsonPrimitive("")
            // Set by hand means the boat it names, which the form doesn't show.
            if (sent["selfHandling"].string == TABLE["manualSelf"]["const"].string && "remoteSelf" in form) sent["remoteSelf"] = form["remoteSelf"]
            if (takesToken(type, kind) && !(form["token"].isBlank && before["token"].isBlank)) sent["token"] = form["token"] ?: JsonPrimitive("")

            val options = LinkedHashMap(if (isSameWay) before else hidden(type, kind, original))
            // With no address it would send to every device on the network, so it only listens until it has one.
            if (kind == "ydwg02-udp-canboatjs") {
                val hasAddress = !sent["host"].isBlank
                if (!hasAddress && !isSameWay) options -= "createDevice"
                else if (hasAddress && before["host"].isBlank && options["createDevice"].isBlank) options["createDevice"] = JsonPrimitive(true)
            }
            if (kind != null) options["type"] = JsonPrimitive(kind)
            for ((name, value) in sent) if (value == null) options -= name else options[name] = value
            return JsonObject(listOfNotNull(
                "id" to (form["id"] ?: JsonPrimitive("")), "enabled" to (form["enabled"] ?: JsonPrimitive(true)),
                "logging" to (form["logging"] ?: JsonPrimitive(false)), "type" to JsonPrimitive(type), "options" to JsonObject(options),
                original?.let { "originalId" to JsonPrimitive(it.id) },
            ).toMap())
        }

        /**
         * What to save besides the fields. A connection that only changes how it connects still has the same devices, so it
         * keeps what it has, set or not. What its old way of connecting never had starts as it does for a new connection.
         */
        private fun hidden(type: String, kind: String?, original: BoatConnection?): Map<String, JsonElement> {
            val ofWay = wayOf(type, kind)["hidden"].fields.takeIf { type != PLAYBACK_TYPE }.orEmpty()
            val ofType = (if (type == PLAYBACK_TYPE) PLAYBACK else TYPES[type])["hidden"].fields
            if (original?.fields?.get("type").string != type) return ofType + ofWay
            val before = original?.fields?.get("options").fields
            val had = wayOf(type, before["type"].string)["hidden"].fields
            val names = ofType.keys + ofWay.keys + namesIn(TYPES[type]["older"])
            return ofWay.filterKeys { it !in had } + before.filterKeys { it in names }
        }

        /** The names of the ones on a list, with the type under each, and how it connects where only that tells two apart. */
        fun describe(found: List<BoatConnection>): List<Found> {
            val rows = found.map { Found(it, nameOf(it), titleOf(it.fields["type"].string, null)) }
            return rows.map { row ->
                val isAlike = rows.any { it !== row && it.name == row.name && it.connection.fields["type"].string == row.connection.fields["type"].string }
                if (isAlike) row.copy(line = row.connection.kind) else row
            }
        }

        /** Signal K names another server by its protocol, host, port and address together. The host is what people know. */
        private fun nameOf(found: BoatConnection): String {
            val host = found.fields["options"]["host"].string.orEmpty().removeSuffix(".")
            return if (found.fields["type"].string == "SignalK" && host.isNotEmpty()) host else found.id
        }

        /**
         * The form for one that was found, turned on or off as Signal K offers it: another server is off, since it can be
         * someone else's boat. A name can't have dots or spaces, or be one that another connection has.
         */
        fun valuesOfFound(found: BoatConnection, others: List<BoatConnection>): JsonObject {
            val name = nameOf(found).replace(Regex("""\.local$""", RegexOption.IGNORE_CASE), "").replace(Regex("""[^\p{L}\p{N}_\-]+"""), "-").trim('-')
            fun isTaken(id: String) = id.lowercase() == "new" || others.any { it.id == id }
            val id = (sequenceOf(name) + generateSequence(2) { it + 1 }.map { "$name-$it" }).first { !isTaken(it) }
            val isOn = found.fields["enabled"]?.takeIf { it !is JsonNull } ?: JsonPrimitive(found.fields["type"].string != "SignalK")
            return JsonObject(valuesOf(found) + mapOf("id" to JsonPrimitive(id), "enabled" to isOn, "logging" to JsonPrimitive(false)))
        }

        /** Leaves out what is already a connection. The server misses one whose port was saved as a number, or as text. */
        fun notAdded(found: List<BoatConnection>, others: List<BoatConnection>): List<BoatConnection> = found.filter { one ->
            val offered = one.fields["options"]
            others.none { other ->
                val has = other.fields["options"]
                val isSameAddress = offered["host"].isBlank || isSame(offered["host"], has["host"]) || isSame(offered["address"], has["host"])
                one.fields["type"].string == other.fields["type"].string && isSame(offered["type"], has["type"]) &&
                    // One that sends to everyone has no address to tell it by.
                    offered["port"]?.entry == has["port"]?.entry && isSameAddress
            }
        }
    }
}

/** Text for a pattern that matches only that. */
private fun escaped(text: String) = text.replace(Regex("""[\\^$.*+?()\[\]{}|/]""")) { "\\${it.value}" }

private fun wayOf(type: String?, kind: String?): JsonElement? = TYPES[type]["kinds"][kind.orEmpty()]

/** What a way of connecting starts with that isn't what the setting starts with elsewhere. */
private fun defaultsOf(type: String?, kind: String?) = wayOf(type, kind)["defaults"].fields

/** The settings a type and a way of connecting need, in order. */
private fun shownBy(type: String?, kind: String?) =
    (if (type == PLAYBACK_TYPE) PLAYBACK else wayOf(type, kind))["fields"].array.mapNotNull { it.string }

/** One of the two menus that bring up the rest. It starts at its first choice. */
private fun menu(name: String, choices: Map<String, JsonElement>) = JsonObject(
    TABLE["common"][name].fields + listOfNotNull(
        choices.keys.firstOrNull()?.let { "default" to JsonPrimitive(it) },
        "oneOf" to JsonArray(choices.map { (value, choice) -> schemaOf("const" to value, "title" to choice["title"].string.orEmpty()) }),
    ),
)

/** A value the server has that isn't one of the choices stays one, so saving doesn't change it. */
private fun JsonObject.offering(value: JsonElement?, named: JsonElement? = null): JsonObject {
    val text = value.string
    val choices = this["oneOf"].array
    if (text.isNullOrEmpty() || choices.any { it["const"].string == text }) return this
    val title = named["title"].string?.takeIf { named["const"].string == text } ?: text
    return JsonObject(this + ("oneOf" to JsonArray(choices + schemaOf("const" to text, "title" to title))))
}
