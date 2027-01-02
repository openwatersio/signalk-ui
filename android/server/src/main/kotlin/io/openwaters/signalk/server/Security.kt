package io.openwaters.signalk.server

import io.openwaters.signalk.core.Access
import io.openwaters.signalk.core.Security
import io.openwaters.signalk.core.SettingsFile
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import kotlinx.serialization.json.JsonObject

/** How security is set now. It asks who is signed in too: what the connection was told can be from before security was enabled. */
suspend fun Session.security(): Security = ask { ask ->
    val before = era
    val login = ask("/skServer/loginStatus", null, "GET")
    if (login["status"].string == null) throw ServerError(200, "Signal K answered with something else.")
    if (Access.of(login).isOpen) {
        if (!Security.isTurningOn(login)) return@ask Security.Disabled(hasBackup(ask) == true)
        // The reply to enabling it can get lost, and then only this tells that a restart is waited for.
        needsRestart(Security.RESTART, since = before)
        return@ask Security.TurningOn
    }
    val people = people(ask)
    if (people.isTurningOff) return@ask Security.TurningOff
    val config = ask(SettingsFile.security.load, null, "GET") as? JsonObject ?: throw ServerError(200, "Signal K answered with something else.")
    // The settings can be changed without knowing this.
    val knowsBackup = try { hasBackup(ask) != null } catch (_: ServerError) { false }
    Security.enabled(people.users, login["username"].string, config, canDisable = knowsBackup)
}

/** @param admin the first admin, or an earlier one, as [Security] writes them. */
suspend fun Session.enableSecurity(admin: JsonObject) = switchSecurity("enableSecurity", admin) {}

suspend fun Session.disableSecurity(name: String, password: String) =
    switchSecurity("disableSecurity", Security.signIn(name, password)) {
        // The check already carries the admin's token.
        verified(reachable().url)
        checkSecurityIsOn(it)
    }

/** Either takes effect when Signal K restarts. */
private suspend fun Session.switchSecurity(path: String, body: JsonObject, check: suspend (Ask) -> Unit) = ask { ask ->
    val before = era
    check(ask)
    verified(reachable().url)
    ask("/skServer/$path", body, "POST")
    needsRestart(Security.RESTART, since = before)
}
