package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import java.text.Collator
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

/** A permission by the server's word for it, or nothing for one this app doesn't know. */
fun permissionOf(id: String) = Permission.entries.find { it.id == id }

/** What to call a permission by the server's word for it, which is shown as it is when it is one this app doesn't know. */
fun permissionTitle(id: String) = permissionOf(id)?.title ?: id

/** Someone who signs in to the boat with a user name and a password. */
data class BoatUser(
    /** Their user name. */
    val id: String,
    /** What they may do, in the server's word. */
    val type: String,
    /** They sign in through another site, without a password here. */
    val isOIDC: Boolean = false,
) {
    val isAdmin get() = type == Permission.ADMIN.id

    /** Their name in the list, which says who is looking at it. */
    fun title(me: String?) = if (id == me) "$id (you)" else id

    /**
     * Why they can't be removed or lose admin, or nothing when they can. The server allows both, and signing everyone out of
     * admin can only be undone by editing its files.
     */
    fun whyKeep(users: List<BoatUser>, me: String?) = when {
        id == me -> "This is you. Sign in as another admin to change it."
        isAdmin && users.count { it.isAdmin } == 1 -> "This is the only admin. Make someone else an admin first."
        else -> null
    }

    companion object {
        /** Everyone in the server's list by name, or null for something that isn't one. */
        fun all(json: JsonElement) = (json as? JsonArray)
            ?.mapNotNull { BoatUser(it["userId"].string ?: return@mapNotNull null, it["type"].string.orEmpty(), it["isOIDC"].bool == true) }
            ?.sortedWith(compareBy(Collator.getInstance()) { it.id })

        /** What is wrong with a name for someone new, or nothing. The web UI has its page for adding one at "new". */
        fun problemWithName(name: String) = when {
            name.isEmpty() -> "Enter a username"
            name.equals("new", ignoreCase = true) || '/' in name || '\\' in name -> "Use a name other than “new”, without slashes"
            else -> null
        }

        fun problemWithPassword(password: String) = if (password.isEmpty()) "Enter a password" else null
    }
}

/** A display, app or other server that an admin let in when it asked for access. */
data class AccessDevice(
    /** What the server knows it by. */
    val id: String,
    /** What it may do, in the server's word. */
    val permissions: String,
    /** What it calls itself. It can say anything when it asks for access, and the server keeps that unchecked. */
    val description: String? = null,
    /** When its access ends, in seconds since 1970, or nothing when it never does. */
    val expiry: Double? = null,
) {
    val name get() = description?.trim()?.ifEmpty { null } ?: id

    /** When its access ends, or ended. */
    fun accessUntil(now: Instant = Instant.now(), zone: ZoneId = ZoneId.systemDefault()): String {
        if (expiry == null || expiry == 0.0) return "Never expires"
        val date = Instant.ofEpochMilli((expiry * 1000).toLong())
        val text = DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).format(date.atZone(zone))
        return if (date < now) "Expired $text" else "Expires $text"
    }

    /** What it may do and for how long, under its name in the list. */
    fun line(now: Instant = Instant.now()) = "${permissionTitle(permissions)} · ${accessUntil(now)}"

    companion object {
        /** Every device in the server's list by name, or null for something that isn't one. */
        fun all(json: JsonElement) = (json as? JsonArray)
            ?.mapNotNull { AccessDevice(it["clientId"].string ?: return@mapNotNull null, it["permissions"].string.orEmpty(), it["description"].string, it["tokenExpiry"].number) }
            ?.sortedWith(compareBy(Collator.getInstance()) { it.name })
    }
}
