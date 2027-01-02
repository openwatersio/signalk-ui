package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.util.regex.PatternSyntaxException

/**
 * What a plugin that was never set up is started with: the defaults its schema gives, as the standard admin UI and the web's
 * src/settings/defaults.ts fill them in. Many plugins crash when started without any settings.
 *
 * The web checks the result against the whole schema. This checks the rules it knows, and takes a schema with any other rule
 * as one that needs someone to fill it in, so a plugin is never started with settings its schema may refuse.
 */
class PluginStart private constructor(val configuration: JsonObject, /** Whether the defaults are all the plugin asks for. */ val isComplete: Boolean) {
    companion object {
        fun of(schema: JsonElement?): PluginStart {
            // Plugins often leave out that their settings are an object.
            val root = JsonObject((schema as? JsonObject).orEmpty() + ("type" to JsonPrimitive("object")))
            val configuration = filled(root) as? JsonObject ?: JsonObject(emptyMap())
            return PluginStart(configuration, isKnown(root) && isValid(root, configuration))
        }

        /** Rules that say more about a value than this checks. */
        private val UNKNOWN = setOf(
            "\$ref", "allOf", "anyOf", "oneOf", "not", "if", "then", "else", "dependencies", "dependentRequired", "dependentSchemas",
            "patternProperties", "propertyNames", "contains", "const", "multipleOf", "minProperties", "maxProperties", "additionalItems",
            "prefixItems", "unevaluatedProperties", "unevaluatedItems", "nullable", "format", "uniqueItems",
        )

        /** Rules that are checked for a value of the type the schema names, so one that names none can't be checked. */
        private val TYPED = setOf(
            "minLength", "maxLength", "pattern", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "minItems", "maxItems", "items", "required",
            "additionalProperties",
        )
        private val NUMBERS = setOf("minLength", "maxLength", "minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum", "minItems", "maxItems")

        /** Older drafts wrote some rules another way, such as an "exclusiveMinimum" of true, which says more than this reads. */
        private fun isRead(schema: JsonObject) = NUMBERS.all { it !in schema || schema[it].number != null } &&
            ("required" !in schema || schema["required"] is JsonArray) && ("items" !in schema || schema["items"] is JsonObject) &&
            ("pattern" !in schema || schema["pattern"].string != null) && ("enum" !in schema || schema["enum"] is JsonArray) &&
            ("properties" !in schema || schema["properties"] is JsonObject) && ("type" !in schema || schema["type"].string != null)

        private fun typeOf(schema: JsonObject) = schema["type"].string ?: "object".takeIf { "properties" in schema }

        private fun isKnown(schema: JsonObject): Boolean =
            schema.keys.none { it in UNKNOWN } && isRead(schema) && schema["additionalProperties"] !is JsonObject &&
                (typeOf(schema) != null || schema.keys.none { it in TYPED }) &&
                // Its own default would have to be put together with those of its settings.
                !(typeOf(schema) == "object" && "default" in schema) &&
                // Each thing in a list's default would have to be filled in with the defaults of its own settings.
                !(typeOf(schema) == "array" && (schema["default"] as? JsonArray).orEmpty().any { it is JsonObject || it is JsonArray }) &&
                schema["properties"].fields.values.all { it is JsonObject && isKnown(it) } && (schema["items"] as? JsonObject)?.let(::isKnown) != false

        /** The value a setting starts with, or nothing. */
        private fun filled(schema: JsonObject): JsonElement? = when (typeOf(schema)) {
            "object" -> {
                val required = schema["required"].array.mapNotNull { it.string }
                val settings = schema["properties"].fields.mapNotNull { (name, setting) ->
                    // A required switch with no default starts off, as it does in the settings form.
                    val off = JsonPrimitive(false).takeIf { name in required && (setting as? JsonObject)?.let(::typeOf) == "boolean" }
                    val value = (setting as? JsonObject)?.let(::filled) ?: off ?: return@mapNotNull null
                    // A group with nothing in it is left out, unless the plugin asks for it.
                    if (value is JsonObject && value.isEmpty() && name !in required) null else name to value
                }
                JsonObject(settings.toMap())
            }
            // The standard admin UI gives plugins an empty list rather than nothing, and many would crash without it.
            "array" -> schema["default"] as? JsonArray ?: JsonArray(emptyList())
            // A default of null is no default there either.
            else -> schema["default"]?.takeIf { it !is JsonNull }
        }

        private fun isValid(schema: JsonObject, value: JsonElement): Boolean {
            fun limit(name: String) = schema[name].number
            val options = schema["enum"] as? JsonArray
            if (options != null && options.none { isSame(it, value) }) return false
            return when (typeOf(schema)) {
                "object" -> {
                    val settings = schema["properties"].fields
                    // A required setting that isn't described is one nobody could fill in, so it doesn't count.
                    value is JsonObject && schema["required"].array.all { it.string !in settings || it.string in value } &&
                        (schema["additionalProperties"].bool != false || value.keys.all { it in settings }) &&
                        value.all { (name, child) -> (settings[name] as? JsonObject)?.let { isValid(it, child) } != false }
                }
                "array" -> value is JsonArray && value.size >= (limit("minItems") ?: 0.0) && value.size <= (limit("maxItems") ?: Double.MAX_VALUE) &&
                    value.all { item -> (schema["items"] as? JsonObject)?.let { isValid(it, item) } != false }
                "string" -> value.string?.let { text ->
                    val length = text.codePointCount(0, text.length)
                    length >= (limit("minLength") ?: 0.0) && length <= (limit("maxLength") ?: Double.MAX_VALUE) && schema["pattern"].string?.let { matches(it, text) } != false
                } == true
                "number", "integer" -> value.number?.let { number ->
                    (typeOf(schema) == "number" || number % 1 == 0.0) && number >= (limit("minimum") ?: number) && number <= (limit("maximum") ?: number) &&
                        limit("exclusiveMinimum")?.let { number > it } != false && limit("exclusiveMaximum")?.let { number < it } != false
                } == true
                "boolean" -> value.bool != null
                "null" -> value is JsonNull
                // One that says nothing about its type can have any.
                null -> true
                else -> false
            }
        }

        /** A plugin can have a pattern that Java can't read, which nothing is known to meet. */
        private fun matches(pattern: String, text: String) = try {
            Regex(pattern).containsMatchIn(text)
        } catch (_: PatternSyntaxException) {
            false
        }
    }
}
