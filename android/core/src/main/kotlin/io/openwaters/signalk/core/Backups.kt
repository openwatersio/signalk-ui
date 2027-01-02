package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/** What a backup holds, as the web's src/pages/BackupsPage.tsx says it. */
object Backups {
    private val CONTENTS = mapOf(
        "settings.json" to "Server options and connections",
        "security.json" to "Users, devices and security",
        "security-secret.key" to "The key that keeps people signed in",
        "baseDeltas.json" to "The boat’s details",
        "defaults.json" to "The boat’s details, as older versions keep them",
        "priorities.json" to "Source priority",
        "plugin-config-data" to "Plugin settings",
        "appstore-cache" to "The plugin store’s list, saved for use offline",
        "serverState" to "Things Signal K remembers between restarts",
        "package.json" to "Which plugins and apps are installed",
        "node_modules" to "Plugins and apps themselves",
        "applicationData" to "Apps’ saved data",
        "resources" to "Routes, waypoints and other resources",
        "unitpreferences" to "Unit presets and other unit settings",
    )

    /** What a file or folder at the top of a backup holds, for the ones people will recognize. A folder's name ends with a slash. */
    fun describe(name: String): String? = CONTENTS[name.removeSuffix("/")]

    /** Whether the server would read a file with this name. */
    fun isName(name: String) = name.startsWith("signalk-") && (name.endsWith(".backup") || name.endsWith(".backup.zip"))

    /** What asks for these to be put back. */
    fun request(names: List<String>) = JsonObject(names.associateWith { JsonPrimitive(true) })
}

/**
 * How putting back a backup goes, as the server last said.
 *
 * @property state the server's own word for it, which is shown.
 * @property percent missing before there is any.
 */
data class RestoreStatus(val state: String, val message: String? = null, val percent: Double? = null) {
    val isComplete get() = state == "Complete"
    val isError get() = state == "error"

    companion object {
        /** @param data what a "RESTORESTATUS" event brings. */
        fun of(data: JsonElement?) = RestoreStatus(data["state"].string.orEmpty(), data["message"].string, data["percentComplete"].number)
    }
}

/** What someone who waits for it reads. The server has said nothing yet when there is no status. */
val RestoreStatus?.progress: String get() = (this?.state ?: "Starting") + this?.percent?.let { " · ${Math.round(it)}%" }.orEmpty()

/**
 * One restore that was asked for here, from the moment someone did.
 *
 * @property id tells it from every other one asked for here.
 * @property refusal why the server didn't take it on.
 * @property isLost whether the connection that says how it goes was lost. What a new one repeats could hide a failure that nobody heard.
 */
data class Restoring(
    val id: Int, val status: RestoreStatus? = null, val refusal: String? = null, val isLost: Boolean = false,
    private val error: RestoreStatus? = null, private val isSent: Boolean = false, private val isAccepted: Boolean = false, private val isPast: Boolean = false,
) {
    val hasFailed get() = error != null
    val message get() = error?.message?.ifBlank { null }
    val isDone get() = !hasFailed && status?.isComplete == true
    val isWorking get() = refusal == null && !hasFailed && !isLost && !isDone

    /** Whether the server's "Complete" is the end of this one and no success. It says so after a failure too. */
    val endsInFailure get() = hasFailed && !isPast

    fun sent(isLost: Boolean) = copy(isSent = true, isLost = isLost)
    fun accepted() = copy(isAccepted = true)
    fun refused(why: String) = copy(refusal = why)
    fun lost() = if (isSent && isWorking) copy(isLost = true) else this

    /** After a status. One from before this was sent is an earlier restore's. */
    fun hear(next: RestoreStatus) = when {
        !isSent || refusal != null -> this
        // Every file's copy starts before any of them can fail, so this is another restore.
        hasFailed -> if (next.state == "Copying Files") copy(isPast = true) else this
        // What is said after its end is about another device's.
        isLost || isDone -> this
        // The server says that it works on this one before it says how it ended, and repeats only the end of an earlier one. That
        // can overtake the answer to this one, and so can a failure of this one.
        !isAccepted && status == null && (next.isComplete || next.isError) -> this
        next.isError -> copy(error = next)
        else -> copy(status = next)
    }
}
