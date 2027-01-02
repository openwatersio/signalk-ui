package io.openwaters.signalk.server

import io.openwaters.signalk.core.PluginStart
import io.openwaters.signalk.core.Plugins
import io.openwaters.signalk.core.bool
import io.openwaters.signalk.core.fields
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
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
suspend fun Session.setPluginEnabled(id: String, isEnabled: Boolean) = changePlugin(id) { plugin, data ->
    var options = data + ("enabled" to JsonPrimitive(isEnabled))
    // The server starts a plugin whose settings are null with none, as it does one that has no settings saved.
    if (isEnabled && options["configuration"].let { it == null || it is JsonNull }) {
        val start = PluginStart.of(plugin["schema"])
        if (!start.isComplete) throw NeedsSettings()
        options = options + ("configuration" to start.configuration)
    }
    options
}

/**
 * Saves a plugin's settings, by its own ID, and leaves the rest of its options as they are by now.
 *
 * @param enables whether it is also enabled, as one is whose settings are saved for the first time. It isn't when the
 * server has settings for it by now.
 * @param settings makes the settings to save of the ones the server has by now, or of none when it has none. Someone
 * else can have saved theirs since the form opened.
 */
suspend fun Session.savePluginSettings(id: String, enables: Boolean, settings: (saved: JsonObject?) -> JsonObject) = changePlugin(id) { _, data ->
    val saved = data["configuration"] as? JsonObject
    // One that someone else set up meanwhile is theirs to turn on.
    data + ("configuration" to settings(saved)) + if (enables && saved == null) mapOf("enabled" to JsonPrimitive(true)) else emptyMap()
}

/** What the server records for a plugin beyond what it logs anyway. */
enum class PluginRecording(internal val option: String) { DEBUG("enableDebug"), DATA_LOG("enableLogging") }

/** Turns one of a plugin's logs on or off, by its own ID, and leaves the rest of its options as they are by now. */
suspend fun Session.setPluginRecording(id: String, recording: PluginRecording, isOn: Boolean) = changePlugin(id) { _, data ->
    data + (recording.option to JsonPrimitive(isOn))
}

/** Saves what [change] makes of a plugin's options as the server has them by now. */
private suspend fun Session.changePlugin(id: String, change: (plugin: JsonObject, data: Map<String, JsonElement>) -> Map<String, JsonElement>) {
    // It goes on when whoever changed it has left the page.
    scope.async(line) {
        pluginSaves.withLock {
            val http = reachable()
            val before = era
            // A save replaces all of a plugin's options, and someone else can have changed them since the list was read.
            val plugins = http.ask(PLUGINS) as? JsonArray ?: throw ServerError(200, ELSE)
            checkStill(before, http)
            // Without its options as they are by now, a save would put others in their place.
            val plugin = plugins.find { it["id"].string == id } as? JsonObject ?: throw ServerError(404, "There’s nothing called $id.")
            val data = plugin["data"]
            if (data != null && data !is JsonNull && data !is JsonObject) throw ServerError(200, ELSE)
            val options = JsonObject(change(plugin, data.fields))
            http.ask("$PLUGINS/${part(id)}/config", options)
            if (!isStill(before, http)) return@withLock
            pluginsNow.update { it.copy(plugins = it.plugins.withOptions(id, options)) }
            // Turning a plugin on or off changes which web apps the server lists, and Home shows those.
            readLists(http)
            // Whoever saved doesn't wait for it.
            scope.launch(line) { reloadHome() }
        }
    }.await()
}

/**
 * Has Signal K ask again which versions there are, and reads what it found.
 *
 * @param saysOffline whether a server that couldn't reach the store counts as a failure, which it does for someone who asked
 * for the check and doesn't for one that comes along with a refresh: a boat at sea has no internet.
 * @throws IOException when it couldn't.
 */
suspend fun Session.checkForUpdates(saysOffline: Boolean = true) {
    scope.async(line) {
        val http = reachable()
        val before = era
        http.ask("/skServer/appstore/refresh", method = "POST")
        if (!isStill(before, http)) return@async
        var isOffline = false
        readStore(http) { isOffline = it["storeAvailable"].bool == false }?.let { throw it }
        // A server that couldn't reach the store has checked nothing. One with its store turned off has nothing to check.
        if (isOffline && saysOffline && isStill(before, http)) throw ServerError(503, STORE_OFFLINE)
    }.await()
}

/** The web's words for a store that can't be reached, in src/pages/UpdatesPage.tsx. */
const val STORE_OFFLINE = "This needs the internet."

private const val PLUGINS = "/skServer/plugins"
private const val ELSE = "Signal K answered with something else."
