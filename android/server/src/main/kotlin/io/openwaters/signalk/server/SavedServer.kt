package io.openwaters.signalk.server

import io.openwaters.signalk.core.array
import io.openwaters.signalk.core.bool
import io.openwaters.signalk.core.fields
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** A boat's server, as the device remembers it. */
data class SavedServer(
    val id: String,
    /** The boat's name, or the host until the boat has said it. */
    val name: String,
    /** The vessel's own ID, which tells one boat from another at the same address. */
    val self: String,
    /** Where it has answered, the latest first. */
    val addresses: List<String>,
    /** Someone chose the name here, so the boat's own doesn't take its place. */
    val isRenamed: Boolean = false,
    /** The SHA-256 of the certificate someone trusted, by address. */
    val certificates: Map<String, String> = emptyMap(),
    /** Who is signed in: a person's user name, or this device's description when an admin let it in. */
    val user: String? = null,
    /** Proves who is signed in. Never in [json], which isn't encrypted, or in a log. */
    val token: String? = null,
    /** The addresses where someone signed in or was let in. Any server can claim to be this boat, so no other gets the token. */
    val signedInAt: Set<String> = emptySet(),
    val request: PendingRequest? = null,
) {
    val json: JsonElement
        get() = JsonObject(
            buildMap {
                put("id", JsonPrimitive(id))
                put("name", JsonPrimitive(name))
                put("self", JsonPrimitive(self))
                put("addresses", JsonArray(addresses.map(::JsonPrimitive)))
                put("isRenamed", JsonPrimitive(isRenamed))
                put("certificates", JsonObject(certificates.mapValues { JsonPrimitive(it.value) }))
                put("signedInAt", JsonArray(signedInAt.map(::JsonPrimitive)))
                user?.let { put("user", JsonPrimitive(it)) }
                request?.let {
                    put("request", JsonObject(mapOf("url" to it.url, "href" to it.href, "clientId" to it.clientId, "description" to it.description).mapValues { (_, value) -> JsonPrimitive(value) }))
                }
            },
        )

    /** What to send to an address that answered as this boat. */
    fun tokenFor(url: String?) = token.takeIf { url in signedInAt }

    /** Whether an address would take https away from a host that has it. A bare host is tried without it first, so nobody chose that. */
    fun losesHttps(url: String) = url.startsWith("http:") && addresses.any { it.startsWith("https:") && hostOf(it) == hostOf(url) }

    /** With an address someone added, tried first. One with https takes the place of those without it at the same host. */
    fun with(url: String, certificate: String?): SavedServer {
        val replaced = if (url.startsWith("https:")) addresses.filter { it.startsWith("http:") && hostOf(it) == hostOf(url) }.toSet() else emptySet()
        return copy(
            addresses = listOf(url) + (addresses - replaced - url),
            certificates = certificates - replaced + listOfNotNull(certificate?.let { url to it }),
            signedInAt = signedInAt - replaced,
            request = request?.takeIf { it.url !in replaced },
        )
    }

    override fun toString() = "SavedServer($id)"

    companion object {
        /** Reads one back. Nothing comes back when a part it can't do without is missing. */
        fun from(json: JsonElement, token: String?): SavedServer? {
            val request = json["request"]
            return SavedServer(
                id = json["id"].string ?: return null,
                name = json["name"].string ?: return null,
                self = json["self"].string ?: return null,
                addresses = json["addresses"].array.mapNotNull { it.string }.ifEmpty { return null },
                isRenamed = json["isRenamed"].bool == true,
                certificates = json["certificates"].fields.mapNotNull { (url, hash) -> hash.string?.let { url to it } }.toMap(),
                user = json["user"].string,
                token = token,
                signedInAt = json["signedInAt"].array.mapNotNull { it.string }.toSet(),
                request = request["href"].string?.let { href ->
                    PendingRequest(request["url"].string ?: return@let null, href, request["clientId"].string ?: return@let null, request["description"].string.orEmpty())
                },
            )
        }
    }
}

private fun hostOf(url: String) = url.substringAfter("://").replace(Regex(":\\d+$"), "")

/** A request for access that an admin on the boat hasn't answered. */
data class PendingRequest(
    /** The address it was made to, and the only one that can answer it. */
    val url: String,
    /** Where the server says how it's going. */
    val href: String,
    val clientId: String,
    /** What the admin sees, such as "Signal K on Pixel 10". */
    val description: String,
)
