package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull

operator fun JsonElement?.get(key: String): JsonElement? = (this as? JsonObject)?.get(key)

val JsonElement?.string: String? get() = (this as? JsonPrimitive)?.takeIf { it.isString }?.content
val JsonElement?.number: Double? get() = (this as? JsonPrimitive)?.takeIf { !it.isString }?.doubleOrNull
val JsonElement?.bool: Boolean? get() = (this as? JsonPrimitive)?.takeIf { !it.isString }?.booleanOrNull
val JsonElement?.array: List<JsonElement> get() = (this as? JsonArray).orEmpty()
val JsonElement?.fields: Map<String, JsonElement> get() = (this as? JsonObject).orEmpty()

/** As JavaScript writes it, with no spaces. */
val JsonElement.text: String
    get() = when (this) {
        is JsonNull -> "null"
        is JsonPrimitive -> number?.let(::plain) ?: toString()
        is JsonArray -> joinToString(",", "[", "]") { it.text }
        is JsonObject -> entries.joinToString(",", "{", "}") { (key, value) -> "${JsonPrimitive(key)}:${value.text}" }
    }
