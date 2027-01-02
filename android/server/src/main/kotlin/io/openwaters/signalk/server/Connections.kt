package io.openwaters.signalk.server

import io.openwaters.signalk.core.BoatConnection
import io.openwaters.signalk.core.Sources
import io.openwaters.signalk.core.array
import io.openwaters.signalk.core.bool
import io.openwaters.signalk.core.fields
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.number
import io.openwaters.signalk.core.string
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.io.IOException

/** How instruments reach Signal K, and the devices behind each way. */
data class ConnectionsState(
    /** Missing until it has been read. */
    val list: List<BoatConnection>? = null,
    /** Why it couldn't be read. */
    val error: String? = null,
    val sources: Sources = Sources(),
    /** How many updates come in over each connection every second, by its ID. Said while someone can see it. */
    val rates: Map<String, Double> = emptyMap(),
    /** What Signal K found on the network in the last search. */
    val found: List<BoatConnection> = emptyList(),
    /** Whether what a search finds is heard. */
    val canSearch: Boolean = false,
) {
    internal fun hear(statistics: JsonElement?): ConnectionsState {
        val all = statistics["providerStatistics"] as? JsonObject ?: return this
        return copy(rates = all.mapNotNull { (id, one) -> one["deltaRate"].number?.let { id to it } }.toMap())
    }
}

private const val CONNECTIONS = "/skServer/providers"
private const val NAMES = "/skServer/sourceAliases"
/** How long Signal K listens for most of what it can find. A slower one still joins the list. */
private const val SEARCH_MS = 10_000L

private fun somethingElse() = ServerError(200, "Signal K answered with something else.")
private fun wordsFor(error: IOException) = (error as? ServerError)?.message ?: "Can’t reach Signal K."

/** Reads the connections, and what their devices are called. */
suspend fun Session.loadConnections() = withContext(line) {
    val http = try {
        reachable()
    } catch (_: IOException) {
        return@withContext
    }
    val before = era
    coroutineScope {
        launch { readConnections(http) }
        launch { readSourceNames(http) }
        launch {
            val tree = try {
                http.ask("/signalk/v1/api/sources") as? JsonObject
            } catch (_: IOException) {
                null
            }
            if (tree != null && isStill(before, http)) connectionsNow.update { it.copy(sources = it.sources.copy(tree = tree)) }
        }
    }
}

private suspend fun Session.readConnections(http: Http) {
    val read = ++connectionReads
    val before = era
    val (list, error) = try {
        connectionsOn(http) to null
    } catch (error: IOException) {
        null to wordsFor(error)
    }
    if (read == connectionReads && isStill(before, http)) connectionsNow.update { it.copy(list = list ?: it.list, error = error) }
}

private suspend fun connectionsOn(http: Http) = (http.ask(CONNECTIONS) as? JsonArray ?: throw somethingElse()).mapNotNull(BoatConnection::from)

/** A connection as it is by now. A save replaces the whole of it, and someone else can have changed it since the list was read. */
private suspend fun Session.connectionNow(id: String, http: Http, before: Int): BoatConnection {
    val now = connectionsOn(http).find { it.id == id }?.takeIf { it.isEditable } ?: throw ServerError(200, "The connection has changed.")
    checkStill(before, http)
    return now
}

/**
 * Saves a connection, or removes it without a [body]. Only Signal K's own answer says that it did: something on the way
 * can answer for it, such as a marina's sign-in page.
 */
private suspend fun Session.changeOne(http: Http, id: String, body: JsonObject?) {
    val (method, done) = if (body == null) "DELETE" to "Connection deleted" else "PUT" to "Connection updated"
    if (http.ask("$CONNECTIONS/${part(id)}", body, method = method).string != done) throw somethingElse()
}

/** Enables or disables a connection, and leaves the rest of it as it is by now. */
suspend fun Session.setEnabled(id: String, isEnabled: Boolean) = changeConnections { http, before ->
    val now = connectionNow(id, http, before)
    val next = now.enabled(isEnabled)
    changeOne(http, id, next.saved);
    { list -> list.map { if (it.id == id) next else it } }
}

/**
 * Saves a connection's settings, which can give it another name.
 *
 * @param settings makes what to send of the connection as it is by now.
 * @return its ID from then on.
 */
suspend fun Session.saveConnection(id: String, settings: (now: BoatConnection) -> JsonObject): String {
    var saved = id
    changeConnections { http, before ->
        val now = connectionNow(id, http, before)
        val body = settings(now)
        changeOne(http, id, body)
        saved = body["id"].string ?: id
        val next = BoatConnection(saved, JsonObject(now.fields + body - "originalId"));
        { list -> list.map { if (it.id == id) next else it } }
    }
    return saved
}

/** Adds a connection, with all that it has. As for a save, only Signal K's own answer says that it did. */
suspend fun Session.addConnection(settings: JsonObject) = changeConnections { http, _ ->
    if (http.ask(CONNECTIONS, settings, method = "POST").string != "Connection added") throw somethingElse();
    { list -> list + listOfNotNull(BoatConnection.from(settings)) }
}

/**
 * Has Signal K search the network, which it says the results of one by one. A second search during the first would miss
 * what the first has heard, so this starts none then.
 *
 * @return how many milliseconds the search still takes.
 */
suspend fun Session.searchForConnections(): Long = scope.async(line) {
    val http = reachable()
    if (lastSearch.let { it == null || now() - it >= SEARCH_MS }) {
        lastSearch = now()
        connectionsNow.update { it.copy(found = emptyList()) }
        if (http.ask("/skServer/runDiscovery", method = "PUT").string != "Discovery started") throw somethingElse()
    }
    lastSearch!! + SEARCH_MS - now()
}.await()

/** The serial ports of the computer Signal K runs on. The names that stay the same after a restart come first. */
suspend fun Session.serialPorts(): List<String> = askAboutConnections("/skServer/serialports").let { found ->
    val named = listOf("byOpenPlotter", "byId", "byPath").flatMap { found[it].array }.mapNotNull { it.string }
    (named + found["serialports"].array.mapNotNull { it["path"].string }).distinct()
}

/** Whether canboat's programs are on the computer Signal K runs on. */
suspend fun Session.hasCanboat(): Boolean = askAboutConnections("/skServer/hasAnalyzer").bool == true

private suspend fun Session.askAboutConnections(path: String): JsonElement = withContext(line) {
    val http = reachable()
    val before = era
    http.ask(path).also { checkStill(before, http) }
}

suspend fun Session.removeConnection(id: String) = changeConnections { http, _ ->
    changeOne(http, id, null);
    { list -> list.filter { it.id != id } }
}

/** The change shows even if reading the list again fails, and the list is read again even if the change does. */
private suspend fun Session.changeConnections(save: suspend (Http, before: Int) -> (List<BoatConnection>) -> List<BoatConnection>) {
    // It goes on when whoever changed it has left the page.
    scope.async(line) {
        val http = reachable()
        val before = era
        val result = try {
            Result.success(save(http, before))
        } catch (error: IOException) {
            Result.failure(error)
        }
        if (isStill(before, http)) {
            result.onSuccess { change -> connectionsNow.update { it.copy(list = it.list?.let(change)) } }
            readConnections(http)
        }
        result.getOrThrow()
    }.await()
}

private suspend fun Session.readSourceNames(http: Http) {
    val read = ++sourceNameReads
    val before = era
    val names = try {
        http.ask(NAMES) as? JsonObject
    } catch (_: IOException) {
        null
    }
    if (names != null && read == sourceNameReads && isStill(before, http)) showNames(names)
}

private fun Session.showNames(names: JsonObject) = connectionsNow.update { state ->
    state.copy(sources = state.sources.copy(names = names.fields.mapNotNull { (source, name) -> name.string?.let { source to it } }.toMap()))
}

/** Names a device for everyone. An empty name goes back to the one Signal K gives it. */
suspend fun Session.nameSource(source: String, name: String) {
    // It goes on when whoever named it has left the page.
    scope.async(line) {
        val http = reachable()
        val before = era
        // Saving replaces all the names, and someone else can have given one since they were read.
        val names = http.ask(NAMES) as? JsonObject ?: throw somethingElse()
        checkStill(before, http)
        val given = name.trim()
        val next = JsonObject(if (given.isEmpty()) names - source else names + (source to JsonPrimitive(given)))
        http.ask(NAMES, next, method = "PUT")
        if (!isStill(before, http)) return@async
        // What is still being read can be from before the change.
        sourceNameReads++
        showNames(next)
    }.await()
}
