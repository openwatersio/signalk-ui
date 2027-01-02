package io.openwaters.signalk.server

import io.openwaters.signalk.core.PluginVersions
import io.openwaters.signalk.core.failedUpdates
import io.openwaters.signalk.core.PluginStart
import io.openwaters.signalk.core.Catalog
import io.openwaters.signalk.core.bool
import io.openwaters.signalk.core.Plugins
import io.openwaters.signalk.core.bool
import io.openwaters.signalk.core.fields
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import okhttp3.Call
import okhttp3.Callback
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.coroutines.flow.first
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

/**
 * What the plugin store offers.
 *
 * @property isOffline Signal K couldn't say, which is what it does without the internet.
 */
data class CatalogState(val catalog: Catalog? = null, val isOffline: Boolean = false) {
    val isPending get() = catalog == null && !isOffline
}

/**
 * Reads everything the plugin store offers, for the pages that find a plugin, with all that the store says of each one.
 * The rest of the app keeps only what it says of the installed ones.
 *
 * @param maxAgeMs how old an offer that was read before may be and still do.
 */
suspend fun Session.loadCatalog(maxAgeMs: Long = 0) {
    scope.async(line) {
        if (catalogNow.value.catalog != null && catalogReadAt?.let { now() - it < maxAgeMs } == true) return@async null
        catalogRead?.takeIf { it.isActive } ?: scope.async(line) {
            // Someone who tries again sees that it is being tried.
            catalogNow.update { it.copy(isOffline = false) }
            while (true) {
                val before = era
                val checks = catalogChecks
                var http: Http? = null
                val store = try {
                    http = reachable()
                    http.ask("/skServer/appstore/available/")
                } catch (_: IOException) {
                    null
                }
                // The answer of a boat that it has left, or lost and found again, says nothing about the one it is at now.
                if (http != null && !isStill(before, http)) continue
                val isThere = store["available"] is JsonArray && store["storeAvailable"].bool != false
                // An answer that can't be read is no answer. An offer that was read before is still good to look through.
                val catalog = if (isThere) runCatching { pluginsNow.value.plugins.catalog(store!!) }.getOrNull() else null
                if (catalog != null) {
                    // One asked for before Check for updates is as old as that makes it.
                    catalogReadAt = if (checks == catalogChecks) now() else null
                    catalogNow.value = CatalogState(catalog)
                } else {
                    catalogNow.update { if (it.catalog != null) it else CatalogState(isOffline = true) }
                }
                break
            }
        }.also { catalogRead = it }
    }.await()?.await()
}

/**
 * What the server says of one plugin in the store. Its `requires` is what the server goes by when it installs, as a
 * list of `name` and `installed`. It is empty too when the server couldn't ask npm, and it keeps that for six hours.
 *
 * @param limitMs how long the server may take, since it asks npm.
 * @throws IOException when there is no answer about the plugin, which is not the same as a plugin that requires nothing.
 */
suspend fun Session.pluginDetail(id: String, limitMs: Long = INSTALL_LIMIT_MS): JsonObject = scope.async(line) {
    val before = era
    val http = reachable()
    val detail = http.ask("/skServer/appstore/plugin/" + id.split("/").joinToString("/") { part(it) }, limitMs = limitMs)
    // Something on the way can answer in the server's place, and its answer would read as a plugin that requires nothing.
    if (detail !is JsonObject || detail["name"].string != id || !isStill(before, http)) throw IOException(Session.UNREACHABLE)
    detail
}.await()

/** How old the store's offer may be when someone opens it, as the web keeps it. */
const val CATALOG_AGE_MS = 10 * 60_000L

/**
 * Installs a plugin or updates it to [version], with what it requires. npm works on after the server has answered.
 * Until the store lists the change, or has had [newsMs] to do so, the package is among [Session.installs]: a restart
 * waits for it, and asking for it again does nothing.
 *
 * @param limitMs how long the server may take to answer. It asks npm about the plugin first, which is slow on a boat.
 * @param backMs how long a connection that was lost meanwhile has to come back.
 * @param ifStill whether what the install was decided on still holds, asked right before it is sent.
 * @throws IOException when the server refused, or when it didn't answer and the store doesn't list the change either.
 */
suspend fun Session.installPlugin(
    id: String, version: String, limitMs: Long = INSTALL_LIMIT_MS, newsMs: Long = NEWS_LIMIT_MS, backMs: Long = INSTALL_LIMIT_MS, ifStill: () -> Boolean = { true },
) {
    scope.async(line) {
        if (id in installsNow.value) return@async
        // What it was decided on can have been overtaken on the way here.
        if (!ifStill()) throw ServerError(503, Session.NO_ANSWER)
        // A restart that is on its way would cut it off.
        if (housekeeping.value.restart in listOf(Restart.Asking, Restart.Waiting, Restart.Slow)) throw IOException(Session.UNREACHABLE)
        val http = reachable()
        val before = era
        // What the store says of it: how a change is going, and the version once npm is done before the answer got here.
        fun seen() = pluginsNow.value.plugins.all.find { it.id == id }.let { it?.change to it?.installed?.version }
        val was = seen()
        val holder = Any()
        installHolders[id] = holder
        installsNow.update { it + id }
        try {
            // Without an answer the server can have taken it all the same.
            val unanswered = try {
                http.ask("/skServer/appstore/install-with-deps", JsonObject(mapOf("name" to JsonPrimitive(id), "version" to JsonPrimitive(version))), limitMs = limitMs)
                null
            } catch (error: IOException) {
                if (error is ServerError) throw error
                error
            }
            // The boat works on while the connection is away. What became of it shows once the boat is back and its store is read.
            if (unanswered != null && era == before) withTimeoutOrNull(backMs) { state.first { it.url != null } }
            val back = if (era == before && state.value.url != null) reachable() else null
            if (back != null) {
                readStore(back)
                if (withTimeoutOrNull(newsMs) { pluginsNow.first { seen() != was } } != null) return@async
            }
            unanswered?.let { throw it }
        } finally {
            // Another boat, or someone else signed in, starts with nothing held, and may hold the same package by now.
            if (installHolders.remove(id, holder)) installsNow.update { it - id }
        }
    }.await()
}

/**
 * Updates a plugin to the newest version the store has when this is asked. What the app last heard can be behind what
 * someone else has installed since, so the store is asked again, once for all the updates asked for at the same time.
 * One the store no longer offers isn't sent, and the page is told what the store says now.
 *
 * The answer is gone by only when the app has heard nothing newer of the plugin meanwhile that says otherwise, such as
 * that someone else removed it or began on it. When it has, the store is asked again.
 *
 * @param shown the version someone was shown and agreed to, with the plugins that come along with it. When the store
 * offers another by now, nothing is sent either. Without one, as for all the updates at once, the newest goes.
 * @param limitMs how long the server may take to say what the store has. It may ask npm first, which is slow on a boat.
 * @throws IOException when the store can't say, or what the app hears keeps overtaking what it says, since an older version could go over a newer one.
 */
suspend fun Session.updatePlugin(id: String, shown: String? = null, limitMs: Long = INSTALL_LIMIT_MS, newsMs: Long = NEWS_LIMIT_MS) {
    // Someone who leaves the page has still asked for the update.
    scope.async(line) {
        val before = era
        var reads = 0
        while (true) {
            val http = reachable()
            // A read that is on its way for the same person on the same boat is shared. Anyone else's says nothing here.
            val offers = updateOffers?.takeIf { it.read.isActive && it.era == before && it.url == http.url } ?: Session.Offers(
                before, http.url, storeNews,
                scope.async(line) {
                    val store = http.ask("/skServer/appstore/available/", limitMs = limitMs)
                    checkStill(before, http)
                    // Something else answering at the address, such as a proxy, isn't the store, however much of its answer fits.
                    if (store["updates"] !is JsonArray || store["installing"] !is JsonArray) throw IOException(Session.UNREACHABLE)
                    if (store["storeAvailable"].bool == false) throw ServerError(503, STORE_OFFLINE)
                    // One whose last try failed is offered again, though the server no longer lists it as an update.
                    failedUpdates(store) + (store["updates"] as JsonArray).filter { it["updateDisabled"].bool != true }.mapNotNull { offer -> offer["name"].string?.let { name -> offer["version"].string?.let { name to it } } }
                },
            ).also { updateOffers = it }
            val version = offers.read.await()[id]?.ifEmpty { null }
            // One the store no longer offers, or offers another version of than was agreed to, is shown as what it is now.
            // When that can't be read, the page still shows what was asked for, so it is told.
            if (version == null || shown != null && version != shown) return@async readStore(reachable())?.let { throw it } ?: Unit
            /** Whether the answer is still what the app knows: nothing newer came in, or what did says the same of this plugin. */
            fun stands(): Boolean {
                if (era != before) return false
                if (storeNews == offers.news) return true
                return pluginsNow.value.plugins.offered(id) == version
            }
            if (stands()) {
                // News that got in before the install was sent is a reason to ask the store again, as news during the read is.
                var isOvertaken = false
                try {
                    return@async installPlugin(id, version, newsMs = newsMs, ifStill = { stands().also { isOvertaken = !it } })
                } catch (error: ServerError) {
                    if (!isOvertaken) throw error
                }
            }
            if (++reads == STORE_READS) throw ServerError(503, Session.NO_ANSWER)
        }
    }.await()
}

/** How long the server may take over an install and over what it says of one plugin, for both of which it asks npm. */
const val INSTALL_LIMIT_MS = 60_000L

/** How long the store has to list an install that was asked for. */
const val NEWS_LIMIT_MS = 10_000L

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
        // What the store offers is as old as what it said of the updates.
        catalogReadAt = null
        catalogChecks++
        if (!isStill(before, http)) return@async
        var isOffline: Boolean? = null
        var reads = 0
        storeChecks++
        try {
            // A read that a later one overtook says nothing of the store, and one that the server's news overtook isn't shown,
            // so the check reads again for an answer that is.
            while (isOffline == null && reads++ < STORE_READS && isStill(before, http)) {
                var said: Boolean? = null
                readStore(http) { said = it?.get("storeAvailable").bool == false }?.let { throw it }
                if (isStoreCurrent) isOffline = said
            }
        } finally {
            storeChecks--
        }
        // A check that never had an answer to show has found nothing out, whatever the page still shows.
        if (isOffline == null && isStill(before, http)) throw ServerError(503, Session.NO_ANSWER)
        // A server that couldn't reach the store has checked nothing. One with its store turned off has nothing to check.
        if (isOffline == true && saysOffline && isStill(before, http)) throw ServerError(503, STORE_OFFLINE)
    }.await()
}

/** How often the store is read before giving up on an answer that nothing overtook. */
private const val STORE_READS = 3

/** The web's words for a store that can't be reached, in src/pages/UpdatesPage.tsx. */
const val STORE_OFFLINE = "This needs the internet."

private const val PLUGINS = "/skServer/plugins"
private const val ELSE = "Signal K answered with something else."

/**
 * The versions of a package, from npm itself, as the web UI asks it. Signal K only says which is newest.
 *
 * @param limit the most that is read of the answer, in bytes.
 * @throws IOException when npm can't be reached or doesn't answer with a package.
 */
suspend fun Session.pluginVersions(id: String, limit: Long = NPM_LIMIT): PluginVersions {
    // The short form leaves out each version's readme and files.
    val request = Request.Builder().url("$npmUrl/${id.replace("/", "%2f")}").header("Accept", "application/vnd.npm.install-v1+json").build()
    // Leaving the page gives the request up.
    val (status, body) = suspendCancellableCoroutine { waiting ->
        val call = npm.newCall(request)
        waiting.invokeOnCancellation { call.cancel() }
        call.enqueue(object : Callback {
            override fun onFailure(call: Call, e: IOException) { waiting.resumeWith(Result.failure(e)) }
            override fun onResponse(call: Call, response: Response) {
                waiting.resumeWith(runCatching {
                    response.use {
                        // A package with every version it ever had is a few megabytes. More than that isn't one.
                        val source = it.body.source()
                        if (source.request(limit + 1)) throw IOException(Session.UNREACHABLE)
                        it.code to source.readUtf8()
                    }
                })
            }
        })
    }
    // One that npm doesn't have has no versions to choose from.
    if (status == 404) return PluginVersions.from(null)
    if (status !in 200..299) throw ServerError(status, "npm answered $status")
    // A package with hundreds of versions is a lot to read and sort.
    return withContext(Dispatchers.Default) {
        val packument = try {
            Json.parseToJsonElement(body)
        } catch (_: SerializationException) {
            throw IOException(Session.UNREACHABLE)
        }
        // Something on the way can answer in npm's place.
        if (packument["versions"] !is JsonObject) throw IOException(Session.UNREACHABLE)
        PluginVersions.from(packument)
    }
}

/** A boat with no way out can leave the request hanging for minutes. */
private val npm by lazy {
    // npm answers for a package where it is asked. An answer that sends the app on elsewhere isn't followed.
    OkHttpClient.Builder().callTimeout(java.time.Duration.ofSeconds(15)).followRedirects(false).followSslRedirects(false).build()
}

/** The most that is read of npm's answer about one package, in bytes. */
const val NPM_LIMIT = 32L * 1024 * 1024
