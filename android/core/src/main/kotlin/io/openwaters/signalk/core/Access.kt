package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement

/** What a server lets this person do, from its answer to /skServer/loginStatus. */
data class Access(
    val canRead: Boolean,
    val canWrite: Boolean,
    val isAdmin: Boolean,
    val canSignIn: Boolean,
    /** Whether a device can ask an admin to approve it, without a password. */
    val canAsk: Boolean,
    val name: String? = null,
    /** With security off, everyone is an admin and nobody has to ask. */
    val isOpen: Boolean = false,
    /**
     * Security is on and nobody has an account, as when Signal K's Docker image first starts. Whoever comes makes the first admin,
     * and until then nobody is there to approve anything.
     */
    val needsFirstAdmin: Boolean = false,
    /** Making the first admin takes the code Signal K printed when it started, as it does from an internet address. */
    val needsSetupCode: Boolean = false,
) {
    companion object {
        fun of(login: JsonElement): Access {
            if (login["authenticationRequired"].bool == false)
                return Access(canRead = true, canWrite = true, isAdmin = true, canSignIn = false, canAsk = false, isOpen = true)
            if (login["status"].string != "loggedIn") {
                val isFirst = login["noUsers"].bool == true
                return Access(
                    canRead = login["readOnlyAccess"].bool == true, canWrite = false, isAdmin = false, canSignIn = true,
                    canAsk = !isFirst && login["allowDeviceAccessRequests"].bool == true,
                    needsFirstAdmin = isFirst, needsSetupCode = isFirst && login["securitySetupCodeRequired"].bool == true,
                )
            }
            val level = login["userLevel"].string
            return Access(
                canRead = true, canWrite = level == "admin" || level == "readwrite", isAdmin = level == "admin",
                canSignIn = false, canAsk = false, name = login["username"].string,
            )
        }
    }
}
