package io.openwaters.signalk.server

import io.openwaters.signalk.core.AccessDevice
import io.openwaters.signalk.core.BoatUser
import io.openwaters.signalk.core.Permission
import io.openwaters.signalk.core.bool
import io.openwaters.signalk.core.get
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.net.URLEncoder

/** One request to the boat: its path, what goes with it, and how. */
internal typealias Ask = suspend (path: String, body: JsonElement?, method: String) -> JsonElement

/** Who can sign in to a boat, as its server has them now. */
data class People(
    val users: List<BoatUser>,
    /**
     * Security was disabled and Signal K has yet to restart. The server says so only by having put its users away, and a change to
     * them now would stop it from answering anyone.
     */
    val isTurningOff: Boolean,
)

// The users and devices an admin lets in. Nothing is kept: a page reads them, and reads them again after a change.

private const val SECURITY = "/skServer/security"

private fun part(text: String) = URLEncoder.encode(text, "UTF-8").replace("+", "%20")

internal suspend fun people(ask: Ask): People {
    val users = BoatUser.all(ask("$SECURITY/users", null, "GET")) ?: throw ServerError(200, "Signal K answered with something else.")
    if (users.isNotEmpty()) return People(users, isTurningOff = false)
    return People(users, isTurningOff = hasBackup(ask) == true)
}

/** Whether the server kept the users and devices from before security was disabled, or nothing when it has no way to. */
internal suspend fun hasBackup(ask: Ask): Boolean? = try {
    ask("$SECURITY/hasBackup", null, "GET")["hasBackup"].bool ?: throw ServerError(200, "Signal K answered with something else.")
} catch (error: ServerError) {
    // A server older than 2.25 has no such address, and can't disable security either.
    if (error.status != 404) throw error
    null
}

/** Security was disabled, and a change to it has to wait until Signal K has restarted. */
class SecurityIsTurningOff : ServerError(409, "Signal K has to restart first.")

/** Who can sign in, unless a change to security would stop the server from answering anyone. */
internal suspend fun checkSecurityIsOn(ask: Ask) =
    people(ask).also { if (it.isTurningOff) throw SecurityIsTurningOff() }

suspend fun Session.people() = ask { people(it) }

suspend fun Session.accessDevices() =
    ask { AccessDevice.all(it("$SECURITY/devices", null, "GET")) ?: throw ServerError(200, "Signal K answered with something else.") }

suspend fun Session.addUser(name: String, password: String, permission: Permission) =
    change("users/${part(name)}", "POST", mapOf("password" to password, "type" to permission.id))

/**
 * @param permission what they may do from now on. Without one, it stays as the server has it, whatever someone else made it since.
 * @param password their new one. Without one, theirs stays as it is.
 */
suspend fun Session.saveUser(name: String, permission: Permission?, password: String?) {
    val body = listOfNotNull(permission?.let { "type" to it.id }, password?.ifEmpty { null }?.let { "password" to it }).toMap()
    if (body.isNotEmpty()) change("users/${part(name)}", "PUT", body, keeping = name.takeIf { permission != null && permission != Permission.ADMIN })
}

suspend fun Session.removeUser(name: String) = change("users/${part(name)}", "DELETE", keeping = name)

/**
 * @param permission what it may do from now on. Without one, it stays as the server has it.
 * @param name what an admin calls it. Without one, it stays as the server has it.
 */
suspend fun Session.saveDevice(id: String, permission: Permission?, name: String?) {
    val body = listOfNotNull(permission?.let { "permissions" to it.id }, name?.ifEmpty { null }?.let { "description" to it }).toMap()
    if (body.isNotEmpty()) change("devices/${part(id)}", "PUT", body)
}

suspend fun Session.removeDevice(id: String) = change("devices/${part(id)}", "DELETE")

/**
 * Asks the server how it stands right before each change, since a page that was already open may not know that security was
 * disabled, or that the admins have changed. The server answers a change in plain text.
 *
 * @param keeping the user who is about to be removed or to lose admin, which the server allows of its last admin too.
 */
private suspend fun Session.change(path: String, method: String, body: Map<String, String>? = null, keeping: String? = null) {
    val me = state.value.access?.name
    ask { ask ->
        val people = checkSecurityIsOn(ask)
        people.users.find { it.id == keeping }?.whyKeep(people.users, me)?.let { throw ServerError(409, it) }
        ask("$SECURITY/$path", body?.let { JsonObject(it.mapValues { (_, value) -> JsonPrimitive(value) }) }, method)
    }
}
