package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** How a boat's security is set, which decides what its page shows. The web's rules are in src/pages/SecurityPage.tsx. */
sealed interface Security {
    /** Nobody has to sign in. With a backup, the server kept the users and devices from when security was last on. */
    data class Disabled(val hasBackup: Boolean) : Security
    /** It was enabled, and Signal K has yet to restart. */
    data object TurningOn : Security
    /** It was disabled, and Signal K has yet to restart. */
    data object TurningOff : Security
    /** The admin was set as Signal K was started, so the server takes no changes. */
    data object Fixed : Security
    /** @param admin who is signed in, when they can disable it with their password. */
    data class Enabled(val admin: String?) : Security

    companion object {
        /** What a restart is asked for under. */
        const val RESTART = "Security"

        /** Whether it was enabled since Signal K started, by the server's login status. */
        fun isTurningOn(login: JsonElement) = login["securityWasEnabled"].bool == true

        /**
         * With security on.
         *
         * @param me who is signed in.
         * @param canDisable whether the server said if it has a backup, which one that can't disable security doesn't.
         */
        fun enabled(users: List<BoatUser>, me: String?, config: JsonElement, canDisable: Boolean) =
            if (config["immutableConfig"].bool == true) Fixed
            // The server asks for a password, which someone who signs in through another site doesn't have.
            else Enabled(users.find { it.id == me && it.isAdmin && !it.isOIDC }?.id.takeIf { canDisable })

        /** What makes someone the first admin. */
        fun firstAdmin(name: String, password: String, letsAnyoneRead: Boolean) =
            JsonObject(mapOf("userId" to JsonPrimitive(name), "password" to JsonPrimitive(password), "allow_readonly" to JsonPrimitive(letsAnyoneRead)))

        /** What brings back everyone there was before, for one of the admins among them. */
        fun earlierAdmin(name: String, password: String) = JsonObject(mapOf("restore" to JsonPrimitive(true)) + signIn(name, password))

        fun signIn(name: String, password: String) = JsonObject(mapOf("username" to JsonPrimitive(name), "password" to JsonPrimitive(password)))

        /** Why it couldn't be disabled. The name is the server's own, so only the password can be wrong. */
        fun whyNotDisabled(words: String) = if (words == "Invalid username or password") "That password isn’t right." else words
    }
}
