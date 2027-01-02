package io.openwaters.signalk.server

import io.openwaters.signalk.core.PluginStart
import io.openwaters.signalk.core.Plugins
import io.openwaters.signalk.core.fields
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.update
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.io.IOException

/** The packages on the boat: plugins and web apps, installed or on their way. */
data class PluginsState(
    val plugins: Plugins = Plugins(),
    /** Why what is installed couldn't be read. */
    val error: String? = null,
)

/** A plugin that was never set up has settings that only a person can fill in, so it wasn't started. */
class NeedsSettings : IOException()

/**
 * Enables or disables a plugin, by its own ID, and leaves the rest of its options as they are by now. One that is enabled
 * for the first time starts with the defaults of its settings.
 *
 * @throws NeedsSettings when those defaults aren't all that it asks for.
 */
suspend fun Session.setPluginEnabled(id: String, isEnabled: Boolean) {
    // It goes on when whoever changed it has left the page.
    scope.async(line) {
        val http = reachable()
        val before = era
        // A save replaces all of a plugin's options, and someone else can have changed them since the list was read.
        val plugin = (http.ask(PLUGINS) as? JsonArray ?: throw ServerError(200, "Signal K answered with something else.")).find { it["id"].string == id }
        checkStill(before, http)
        var options = plugin["data"].fields + ("enabled" to JsonPrimitive(isEnabled))
        if (isEnabled && "configuration" !in options) {
            val start = PluginStart.of(plugin["schema"])
            if (!start.isComplete) throw NeedsSettings()
            options = options + ("configuration" to start.configuration)
        }
        http.ask("$PLUGINS/${part(id)}/config", JsonObject(options))
        if (!isStill(before, http)) return@async
        pluginsNow.update { it.copy(plugins = it.plugins.withOptions(id, JsonObject(options))) }
        // Turning a plugin on or off changes which web apps the server lists.
        readLists(http)
    }.await()
}

/** Has Signal K ask again which versions there are. */
suspend fun Session.checkForUpdates() {
    scope.async(line) {
        val http = reachable()
        val before = era
        http.ask("/skServer/appstore/refresh", method = "POST")
        if (isStill(before, http)) readStore(http)
    }.await()
}

private const val PLUGINS = "/skServer/plugins"
