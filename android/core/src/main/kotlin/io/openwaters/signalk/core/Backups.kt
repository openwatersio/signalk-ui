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
