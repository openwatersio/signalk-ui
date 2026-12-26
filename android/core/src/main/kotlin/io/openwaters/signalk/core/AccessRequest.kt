package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement

/** What someone may do on the boat, as an admin gives it. */
enum class Permission(val id: String, val title: String, val line: String) {
    ADMIN("admin", "Admin", "Can change everything, including settings and plugins"),
    READ_AND_WRITE("readwrite", "Read and write", "Can see the boat’s data and change it, such as steering"),
    READ_ONLY("readonly", "Read only", "Can see the boat’s data"),
}

/** How long a device that is let in stays in. */
enum class Expiration(val id: String, val title: String) {
    NEVER("NEVER", "Never expires"),
    DAY("1d", "Expires after a day"),
    WEEK("7d", "Expires after a week"),
    MONTH("30d", "Expires after 30 days"),
    YEAR("1y", "Expires after a year"),
}

/** Someone or something asking an admin for access. A person's comes with their password, which isn't kept. */
data class AccessRequest(
    /** Tells it from every other one, also from an earlier one by the same device. */
    val id: String,
    /** Who or what it's from, which is where the answer goes. */
    val identifier: String,
    /** A person asks for an account, and a device for access. */
    val isPerson: Boolean,
    /** What a device says it is. It can say anything, and the server passes it on unchecked. */
    val description: String?,
    /** The permission a device named, if it did. */
    val wanted: Permission?,
    /** What it gets unless an admin chooses something else. */
    val permission: Permission,
    val date: String?,
    val address: String?,
) {
    /** "Galley tablet wants access", or "anna wants an account". */
    val title get() = if (isPerson) "$identifier wants an account" else "${description ?: identifier} wants access"

    /** Where it came from, to tell one device from another that says the same. */
    val origin get() = listOfNotNull(address?.let { "From $it" }, identifier.takeUnless { isPerson }).joinToString(" · ")

    companion object {
        /** Whether a path is where the server says that one was made or answered. */
        fun isAbout(path: String) = path.startsWith("notifications.security.accessRequest.")

        /** Everything a list has that can be answered, or null for something that isn't one. */
        fun all(json: JsonElement) = (json as? JsonArray)?.mapNotNull(::of)

        /** How many in a list have a name, also those too broken to show, since the server can still pick one of them. */
        fun countNamed(identifier: String, json: JsonElement) = (json as? JsonArray).orEmpty().count { it["accessIdentifier"].string == identifier }

        /** Reads one, or nothing when it says neither who asks nor which one it is. */
        fun of(json: JsonElement): AccessRequest? {
            val given = json["permissions"].string?.let { id -> Permission.entries.find { it.id == id } }
            val asked = json["clientRequest"]["accessRequest"]
            return AccessRequest(
                id = json["requestId"].string ?: return null,
                identifier = json["accessIdentifier"].string ?: return null,
                // The server takes one that gives both for a device, whatever it calls itself.
                isPerson = asked["clientId"].string.isNullOrEmpty() && !asked["userId"].string.isNullOrEmpty(),
                description = json["accessDescription"].string?.trim()?.ifEmpty { null },
                wanted = given.takeIf { json["requestedPermissions"].bool == true },
                permission = given ?: Permission.READ_ONLY,
                date = json["date"].string,
                address = json["ip"].string?.removePrefix("::ffff:")?.ifEmpty { null },
            )
        }
    }
}
