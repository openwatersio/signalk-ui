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
) {
    /** Whether the server keeps what this person arranges, such as dashboards of their own. */
    val keepsOwn get() = canWrite && !isOpen

    /** Whether this person decides what everyone starts from. With security off the server keeps nothing for apps. */
    val keepsEveryones get() = isAdmin && !isOpen

    companion object {
        fun of(login: JsonElement): Access {
            if (login["authenticationRequired"].bool == false)
                return Access(canRead = true, canWrite = true, isAdmin = true, canSignIn = false, canAsk = false, isOpen = true)
            if (login["status"].string != "loggedIn") return Access(
                canRead = login["readOnlyAccess"].bool == true, canWrite = false, isAdmin = false, canSignIn = true,
                canAsk = login["allowDeviceAccessRequests"].bool == true,
            )
            val level = login["userLevel"].string
            return Access(
                canRead = true, canWrite = level == "admin" || level == "readwrite", isAdmin = level == "admin",
                canSignIn = false, canAsk = false, name = login["username"].string,
            )
        }
    }
}
