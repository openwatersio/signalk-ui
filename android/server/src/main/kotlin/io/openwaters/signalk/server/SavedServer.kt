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
import java.util.UUID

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
    /** By the address that gave it. Any server can claim to be this boat, so what one address gave never goes to another. */
    val signIns: Map<String, SignIn> = emptyMap(),
    val request: PendingRequest? = null,
    /** Someone has signed in here and not signed out since, whatever became of the sign-in. */
    val hasSignedIn: Boolean = signIns.isNotEmpty(),
    /** The app came with it, so it isn't anyone's own boat. */
    val isDemo: Boolean = false,
    /** The problems someone dismissed here, for a server with security off, which keeps nothing for apps. */
    val dismissed: Set<String> = emptySet(),
    /** The dashboards someone arranged here who can't save them on the server, as the web keeps them in the browser. */
    val dashboards: JsonArray? = null,
    /** What someone chose here to have behind Home, kept for the same reason. */
    val background: JsonObject? = null,
) {
    val json: JsonElement
        get() = JsonObject(
            buildMap {
                put("id", JsonPrimitive(id))
                put("name", JsonPrimitive(name))
                put("self", JsonPrimitive(self))
                put("addresses", JsonArray(addresses.map(::JsonPrimitive)))
                put("isRenamed", JsonPrimitive(isRenamed))
                if (hasSignedIn) put("hasSignedIn", JsonPrimitive(true))
                if (isDemo) put("isDemo", JsonPrimitive(true))
                if (dismissed.isNotEmpty()) put("dismissed", JsonArray(dismissed.map(::JsonPrimitive)))
                dashboards?.let { put("dashboards", it) }
                background?.let { put("background", it) }
                put("certificates", JsonObject(certificates.mapValues { JsonPrimitive(it.value) }))
                // Without the tokens, since this isn't encrypted.
                put("users", JsonObject(signIns.mapValues { JsonPrimitive(it.value.user) }))
                request?.let {
                    put("request", JsonObject(mapOf("url" to it.url, "href" to it.href, "clientId" to it.clientId, "description" to it.description).mapValues { (_, value) -> JsonPrimitive(value) }))
                }
            },
        )

    /** What to send to an address that answered as this boat. */
    fun tokenFor(url: String?) = signIns[url]?.token

    /**
     * With the address that answered first in line.
     *
     * @param tried every address there was when looking began. When they have changed since, the answer is out of date: https
     *   can have taken that address's place, or someone can have added one to use first.
     */
    fun reachedAt(url: String, tried: List<String>) = if (addresses == tried) copy(addresses = listOf(url) + (addresses - url)) else this

    /** Whoever holds another certificate than the last can be another server, so someone has to sign in there again. */
    fun trusting(url: String, certificate: String) = if (certificates[url] == certificate) this else copy(
        certificates = certificates + (url to certificate),
        signIns = signIns - url,
        request = request?.takeIf { it.url != url },
    )

    /** Whether an address would take https away from a host that has it. A bare host is tried without it first, so nobody chose that. */
    fun losesHttps(url: String) = url.startsWith("http:") && addresses.any { it.startsWith("https:") && hostOf(it) == hostOf(url) }

    /** With an address someone added, tried first. One with https takes the place of those without it at the same host. */
    fun with(url: String, certificate: String?): SavedServer {
        val replaced = if (url.startsWith("https:")) addresses.filter { it.startsWith("http:") && hostOf(it) == hostOf(url) }.toSet() else emptySet()
        val added = copy(
            addresses = listOf(url) + (addresses - replaced - url),
            certificates = certificates - replaced,
            signIns = signIns - replaced,
            request = request?.takeIf { it.url !in replaced },
        )
        return if (certificate == null) added else added.trusting(url, certificate)
    }

    override fun toString() = "SavedServer($id)"

    companion object {
        /** The Signal K project's public server, which a new install starts with. It keeps this name, so nobody takes it for their own boat. */
        fun demo() = SavedServer(UUID.randomUUID().toString(), "Demo boat", "urn:mrn:imo:mmsi:244999000", listOf("https://demo.signalk.org"), isRenamed = true, isDemo = true)

        /**
         * Reads one back. Nothing comes back when a part it can't do without is missing.
         *
         * @param tokens what each address gave.
         */
        fun from(json: JsonElement, tokens: Map<String, String>): SavedServer? {
            val request = json["request"]
            return SavedServer(
                id = json["id"].string ?: return null,
                name = json["name"].string ?: return null,
                self = json["self"].string ?: return null,
                addresses = json["addresses"].array.mapNotNull { it.string }.ifEmpty { return null },
                isRenamed = json["isRenamed"].bool == true,
                hasSignedIn = json["hasSignedIn"].bool == true || tokens.isNotEmpty(),
                isDemo = json["isDemo"].bool == true,
                dismissed = json["dismissed"].array.mapNotNullTo(mutableSetOf()) { it.string },
                dashboards = json["dashboards"] as? JsonArray,
                background = json["background"] as? JsonObject,
                certificates = json["certificates"].fields.mapNotNull { (url, hash) -> hash.string?.let { url to it } }.toMap(),
                signIns = tokens.mapValues { (url, token) -> SignIn(token, json["users"][url].string.orEmpty()) },
                request = request["href"].string?.let { href ->
                    PendingRequest(request["url"].string ?: return@let null, href, request["clientId"].string ?: return@let null, request["description"].string.orEmpty())
                },
            )
        }
    }
}

private fun hostOf(url: String) = url.substringAfter("://").replace(Regex(":\\d+$"), "")

/** Proof of who is signed in. */
data class SignIn(
    val token: String,
    /** A person's user name, or this device's description when an admin approved it. */
    val user: String,
) {
    override fun toString() = "SignIn($user)"
}

/** A request for access that an admin on the boat hasn't answered. */
data class PendingRequest(
    /** The address it was made to, and the only one that can answer it. */
    val url: String,
    /** Where the server says how it's going. */
    val href: String,
    val clientId: String,
    /** What the admin sees, such as "Pixel 10 31FA". */
    val description: String,
)
