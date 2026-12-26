package io.openwaters.signalk.server

import io.openwaters.signalk.core.Access
import io.openwaters.signalk.core.AccessRequest
import io.openwaters.signalk.core.BoatApp
import io.openwaters.signalk.core.BoatData
import io.openwaters.signalk.core.BoatNotification
import io.openwaters.signalk.core.BoatNotifications
import io.openwaters.signalk.core.Climbs
import io.openwaters.signalk.core.Conditions
import io.openwaters.signalk.core.Delta
import io.openwaters.signalk.core.Expiration
import io.openwaters.signalk.core.Home
import io.openwaters.signalk.core.Meta
import io.openwaters.signalk.core.Permission
import io.openwaters.signalk.core.UnitChoice
import io.openwaters.signalk.core.UnitPreset
import io.openwaters.signalk.core.array
import io.openwaters.signalk.core.bool
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import io.openwaters.signalk.core.timeOf
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.cancel
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.flow.updateAndGet
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import okhttp3.OkHttpClient
import java.io.IOException
import java.net.URLEncoder
import java.util.UUID
import kotlin.time.Duration.Companion.milliseconds

enum class Connection {
    CONNECTING, OPEN,
    /** The server answers, and shows nothing until someone signs in. */
    LOCKED,
    LOST,
}

/** What stops the app from using an address that answers. */
sealed interface Trouble {
    data object AnotherBoat : Trouble
    data class Certificate(val url: String, val sha256: String, val name: String, val isChanged: Boolean) : Trouble
}

/** How a request for access ended, when an admin didn't approve it. */
enum class Refusal { DENIED, LOST }

data class SessionState(
    val connection: Connection = Connection.CONNECTING,
    val trouble: Trouble? = null,
    /** The address in use, once the boat there is known to be this one. */
    val url: String? = null,
    /** What the server lets this person do, once it has said. */
    val access: Access? = null,
    /** The name of the single sign-on the server offers, which this app can't use. */
    val singleSignOn: String? = null,
    /** The server no longer takes the sign-in it gave. */
    val wasSignedOut: Boolean = false,
    /** A request for access is on its way to the server. */
    val isAsking: Boolean = false,
    val refusal: Refusal? = null,
    /** What decides the colors when the boat chooses them. Missing until the boat has been asked. */
    val conditions: Conditions? = null,
    val notifications: BoatNotifications = BoatNotifications(),
    /** How long each notification has gone unanswered, which says how hard to try. */
    val climbs: Climbs = Climbs(),
    /** What is known about each value that a notification is about. */
    val about: Map<String, Meta> = emptyMap(),
    /** The values just asked about, so an alert can wait a moment for its words. */
    val learning: Set<String> = emptySet(),
    /** It is about to say again what it raises, and some of what it raised before may have been answered since. */
    val isCatchingUp: Boolean = false,
    /** The keys of those it has said again so far, while it is. */
    val heardAgain: Set<String> = emptySet(),
    /** Someone has signed in here and not signed out since, even where the server no longer takes the sign-in. */
    val hasSignedIn: Boolean = false,
    /** Everyone and everything asking for access, once an admin's phone has heard. */
    val requests: List<AccessRequest>? = null,
    /** Why it couldn't hear of any. */
    val requestsError: String? = null,
) {
    fun titleOf(notification: BoatNotification) = notification.title(about[notification.subject])
    fun subjectNameOf(notification: BoatNotification) = notification.subjectName(about[notification.subject])

    /** Whether this phone hears of requests for access at all. */
    val answersRequests get() = access?.let { it.isAdmin && !it.isOpen } == true

    /** What someone here can say to it. The server refuses an answer from anyone who may only look. */
    fun answersTo(notification: BoatNotification): List<Answer> = if (access?.canWrite != true || notification.id == null) emptyList() else listOfNotNull(
        Answer.ACKNOWLEDGE.takeIf { notification.canAcknowledge }, Answer.SILENCE.takeIf { notification.canSilence },
    )

    /**
     * Someone who isn't signed in where they could be, so they have nothing to answer. Whoever lost a sign-in without signing out
     * still counts on this phone, and hears alarms as before.
     */
    val isVisitor get() = access?.canSignIn == true && !hasSignedIn

    /** How hard to try about a notification on this phone. */
    fun attempt(notification: BoatNotification, now: Long) = climbs.attempt(notification, now).let { if (isVisitor) it.plain else it }

    /** The boat shows nothing until someone does something about it. A connection that is only lost comes back by itself. */
    val isClosed get() = trouble != null || connection == Connection.LOCKED

    /** Still what it was, except that nobody is known to be at the address. */
    internal val away get() = copy(connection = if (connection == Connection.OPEN) Connection.CONNECTING else connection, url = null)
}

/** What someone can say to a notification, for everyone on the boat. */
enum class Answer {
    /** Someone has seen it. */
    ACKNOWLEDGE,
    /** Its sound stops on every device, and it goes on asking for someone. */
    SILENCE,
}

/** How a sign-in ended. */
enum class SignOut {
    CHOSEN,
    REFUSED,
    /** Someone trusted another certificate at an address, so another server may be there, and could read all that was kept for it. */
    REPLACED,
}

/** Your own boat's data, while something reads it. */
data class DataState(
    val data: BoatData = BoatData(),
    val isLoading: Boolean = true,
    val error: String? = null,
    /** Nothing has followed it since it was read, so what it says can be from long ago. */
    val isOld: Boolean = false,
)

/** The units someone sees and may choose. */
data class UnitsState(
    /** Missing until the server has said. */
    val choice: UnitChoice? = null,
    /** What each preset's units look like, by its ID. Read once something shows them. */
    val samples: Map<String, String> = emptyMap(),
)

/** The apps on the boat's server, and what is on Home. */
data class HomeState(
    val home: Home? = null,
    /** Where an admin changes the boat's settings, once it is known which page has them. */
    val settings: BoatApp? = null,
    val isLoading: Boolean = true,
    val error: String? = null,
) {
    val installed get() = home?.installed.orEmpty()
}

/**
 * Everything about one server, kept current while it runs. Pages read its flows and never handle messages.
 *
 * @param onSave keeps what changed about the server for next time.
 */
@OptIn(ExperimentalCoroutinesApi::class)
class Session(
    saved: SavedServer,
    private val clients: Clients,
    private val scope: CoroutineScope,
    private val onSave: () -> Unit,
    dispatcher: CoroutineDispatcher = Dispatchers.Default,
) {
    val id = saved.id
    private val _saved = MutableStateFlow(saved)
    val saved: StateFlow<SavedServer> = _saved.asStateFlow()
    private val _state = MutableStateFlow(SessionState(hasSignedIn = saved.hasSignedIn))
    val state: StateFlow<SessionState> = _state.asStateFlow()
    private val _data = MutableStateFlow(DataState())
    /** Follows the boat's data while anyone collects it. */
    val data: StateFlow<DataState> = _data.asStateFlow()
    private val _unitDefinitions = MutableStateFlow<JsonElement?>(null)
    /** The server's units, with a formula for each. Read along with the data. */
    val unitDefinitions: StateFlow<JsonElement?> = _unitDefinitions.asStateFlow()
    private val _units = MutableStateFlow(UnitsState())
    val units: StateFlow<UnitsState> = _units.asStateFlow()
    private val _home = MutableStateFlow(HomeState())
    val home: StateFlow<HomeState> = _home.asStateFlow()

    /** Everything below is only touched here, one step at a time. */
    private val line = dispatcher.limitedParallelism(1)
    private var running: Job? = null
    @Volatile private var isWanted = false
    private var stream: Stream? = null
    /** Ends with the connection, and takes its requests along: the next boat at the address can be another one. */
    private var listening: CoroutineScope? = null
    internal var feed = Feed()
        private set
    private var loading: Job? = null
    private var followsConditions = false
    private var followsData = false
    private var isDataWanted = false
    private var redraw: Job? = null
    /** Those heard on this connection. The server sends every one it has when asked, so any it dropped while away go. */
    private var heard = BoatNotifications()
    private var hasHeardAll = false
    private var readingPartUnits: Job? = null
    private var readingRequests: Job? = null
    /** How far the boat's clock is ahead of this phone's, in milliseconds. */
    private var boatAhead = 0L
    /** What has been asked about on this connection, with the time each limit was passed. */
    private val asked = mutableMapOf<String, String>()

    private val _signOuts = MutableSharedFlow<SignOut>(extraBufferCapacity = 8)
    /** Each time a sign-in ends. */
    val signOuts: Flow<SignOut> = _signOuts.asSharedFlow()

    /** Each time nothing of the boat may stay on the screen: its sign-in ended, or it shows nothing until someone acts. */
    val closings: Flow<Unit> = merge(signOuts.map {}, state.map { it.isClosed }.distinctUntilChanged().filter { it }.map {})

    /** Connects, and stays connected until [stop]. */
    @Synchronized fun start() {
        isWanted = true
        if (running?.isActive == true) return
        running = scope.launch(line) {
            launch { followWhileRead() }
            launch { waitForAdmin() }
            while (true) {
                attempt()
                delay((if (state.value.connection == Connection.LOCKED) LOCKED_RETRY_MS else RETRY_MS).milliseconds)
            }
        }
    }

    @Synchronized fun stop() {
        isWanted = false
        running?.cancel()
        running = null
        _state.update { it.copy(connection = Connection.CONNECTING, url = null) }
    }

    /** Stops using the address in use, from this moment until [reconnect]. */
    @Synchronized fun leave() {
        running?.cancel()
        _state.update { it.away }
    }

    /** Connects again, finding out anew who is at each address. */
    fun reconnect() = restartLater()

    private suspend fun restart() {
        _state.update { it.away }
        running?.cancelAndJoin()
        synchronized(this) { if (isWanted) start() }
    }

    private fun save(change: (SavedServer) -> SavedServer) {
        val before = _saved.value
        if (_saved.updateAndGet(change) != before) onSave()
    }

    private fun http(url: String, token: String? = saved.value.tokenFor(url)) =
        Http(clients.of(url, saved.value.certificates[url]), url, token)

    /** Connects once, and returns when the connection ends. */
    private suspend fun attempt() {
        try {
            val saved = saved.value
            val url = when (val reached = clients.reach(saved.addresses, saved.certificates, saved.self)) {
                is Reached.Boat -> reached.url
                is Reached.NewCertificate -> return lost(Trouble.Certificate(reached.url, reached.sha256, reached.name, isChanged = false))
                is Reached.ChangedCertificate -> return lost(Trouble.Certificate(reached.url, reached.sha256, reached.name, isChanged = true))
                Reached.AnotherBoat -> return lost(Trouble.AnotherBoat)
                Reached.Nobody -> return lost(null)
            }
            save { it.reachedAt(url, tried = saved.addresses) }
            val login = http(url).loginStatus()
            val access = Access.of(login)
            if (saved.tokenFor(url) != null && access.canSignIn) {
                save { it.copy(signIns = it.signIns - url) }
                _state.update { it.copy(wasSignedOut = true) }
                forget()
                _signOuts.tryEmit(SignOut.REFUSED)
            }
            _state.update {
                it.copy(
                    url = url, access = access, trouble = null,
                    singleSignOn = if (login["oidcEnabled"].bool == true) login["oidcProviderName"].string ?: "single sign-on" else null,
                )
            }
            if (!access.canRead) return _state.update { it.copy(connection = Connection.LOCKED) }
            listen(url, login)
        } catch (_: IOException) {
            // The next attempt says more, and there is nothing to do about one that fails.
        }
        lost(null)
    }

    /** Something on the way can answer in the server's place, and that says nothing about the sign-in. */
    private suspend fun Http.loginStatus() =
        ask("/skServer/loginStatus").also { if (it["status"].string == null) throw IOException(UNREACHABLE) }

    private fun lost(trouble: Trouble?) {
        _state.update { it.copy(connection = Connection.LOST, trouble = trouble, url = null) }
        tries.update { it + 1 }
    }

    /** How many times connecting has ended, whether or not it had worked. */
    private val tries = MutableStateFlow(0)

    /**
     * Returns once the boat has been looked for twice from now, and for a while, without being found. Just after the app
     * comes back, tries fail at once until Android gives the network back. Cancel it when the boat is found.
     */
    suspend fun lookTwice() {
        val enough = tries.value + 2
        delay(ATTEMPT_LIMIT_MS.milliseconds)
        tries.first { it >= enough }
    }

    private suspend fun listen(url: String, login: JsonElement) = coroutineScope {
        val http = http(url)
        val opened = withTimeoutOrNull(ATTEMPT_LIMIT_MS) { http.stream("subscribe=none&sendMeta=all&displayUnitsOverride=true") } ?: return@coroutineScope
        opened.use { stream ->
            this@Session.stream = stream
            listening = this
            feed.forgetMeta()
            asked.clear()
            followsConditions = false
            followsData = false
            heard = heard.startOver()
            hasHeardAll = false
            try {
                _state.update { it.copy(connection = Connection.OPEN, climbs = climbed(it, cameBack = true), isCatchingUp = true, heardAgain = emptySet()) }
                subscribe(stream, NOTIFICATIONS)
                // The answer to this comes after the last one it had, unless there are very many. It changes nothing there.
                stream.send(JsonObject(mapOf("requestId" to JsonPrimitive(ALL_HEARD), "query" to JsonPrimitive(true))))
                launch {
                    // For a server that never says they have all come.
                    delay(SETTLE_MS.milliseconds)
                    hearAll()
                }
                launch { askForConditions(http, stream) }
                launch { loadHome(http, login) }
                launch { readName(http) }
                launch { readUnits(http) }
                launch {
                    while (true) {
                        readRequestsNow(http)
                        delay(REREAD_REQUESTS_MS.milliseconds)
                    }
                }
                follow()
                for (message in stream.messages) receive(message)
            } finally {
                if (this@Session.stream === stream) this@Session.stream = null
                coroutineContext[Job]?.children?.forEach { it.cancel() }
                _data.update { it.copy(isOld = true) }
                // Nothing more is coming that an alert should wait for.
                _state.update { it.copy(learning = emptySet(), isCatchingUp = false) }
            }
        }
    }

    private fun climbed(state: SessionState, cameBack: Boolean = false) =
        state.climbs.follow(heard.ordered, System.currentTimeMillis(), boatAhead, cameBack)

    private fun hearAll() {
        if (hasHeardAll) return
        hasHeardAll = true
        _state.update { it.copy(notifications = heard, isCatchingUp = false, heardAgain = emptySet()) }
    }

    private fun receive(message: JsonElement) {
        if (message["requestId"].string == ALL_HEARD) return hearAll()
        if (message["updates"] !is JsonArray) {
            // Only the server's first message says who it is, and its time is the one to go by.
            if (message["self"] != null) timeOf(message["timestamp"].string)?.let { boatAhead = it - System.currentTimeMillis() }
            return
        }
        val delta = Delta.from(message)
        val isOwn = delta.context == null || delta.context == "vessels.self" || vesselId(delta.context!!) == saved.value.self
        if (!isOwn) return
        val before = heard
        heard = heard.apply(delta)
        val toLearn = if (heard === before) emptyList() else unasked()
        _state.update { state ->
            state.copy(
                conditions = state.conditions?.apply(delta),
                // Until they have all come, one from before the connection was lost may only be late.
                notifications = if (hasHeardAll) heard else state.notifications.apply(delta),
                climbs = if (heard === before) state.climbs else climbed(state),
                heardAgain = if (hasHeardAll) emptySet() else heard.ordered.mapTo(mutableSetOf()) { it.key },
                about = delta.updates.flatMap { update -> update.meta.map { (path, fields) -> Triple(path, fields, update.source) } }
                    .fold(state.about) { about, (path, fields, source) -> about[path]?.let { about + (path to it.updated(fields, source)) } ?: about },
                // Along with the notifications, so nobody shows one before its words are known.
                learning = state.learning + (toLearn - state.about.keys),
            )
        }
        if (delta.updates.any { update -> update.values.any { AccessRequest.isAbout(it.path) } }) readRequestsSoon()
        feed.keepMeta(delta)
        for (path in toLearn) listening?.launch {
            val reading = launch { readMeta(path) }
            withTimeoutOrNull(WORDS_LIMIT_MS.milliseconds) { reading.join() }
            _state.update { it.copy(learning = it.learning - path) }
        }
        // Changing the unit preferences sends every value's units at once.
        if (delta.updates.any { it.meta.size > 1 }) {
            readPartUnits()
            readUnitsSoon()
        }
        if (!followsData) return
        feed.add(delta)
        redrawSoon()
    }

    private fun redrawSoon() {
        if (redraw?.isActive != true) redraw = scope.launch(line) {
            delay(DATA_REDRAW_MS.milliseconds)
            feed.apply(System.currentTimeMillis())
            _data.update { it.copy(data = feed.data) }
        }
    }

    /** The values to ask about, since something was raised about them. The limit it passed can be new since the last time. */
    private fun unasked() = heard.ordered.filter { one ->
        val passedAt = one.timestamp.takeIf { one.isFromLimit }.orEmpty()
        !one.isKnown && asked.put(one.key, passedAt) != passedAt
    }.map { it.subject }.distinct()

    private suspend fun readMeta(path: String) {
        val url = state.value.url ?: return
        val address = path.split('.').joinToString("/", transform = ::part)
        var fields: JsonObject
        do {
            val changes = feed.metaChanges(path)
            fields = try {
                http(url).ask("$SELF_API/$address/meta?displayUnitsOverride=true") as? JsonObject
            } catch (_: IOException) {
                null
            } ?: return
            // Something newer may have come while it was on its way.
        } while (feed.metaChanges(path) != changes)
        _state.update { it.copy(about = it.about + (path to Meta(fields))) }
        feed.setMeta(path, Meta(fields))
        if (followsData) redrawSoon()
    }

    /** Your own unit preferences, or the boat's when you have none. */
    private fun readPartUnits() {
        val url = state.value.url ?: return
        readingPartUnits?.cancel()
        readingPartUnits = listening?.launch {
            val http = http(url)
            suspend fun read(path: String) = try {
                http.ask(path)
            } catch (_: IOException) {
                null
            }
            // A widget can have a unit of its own, whatever anyone prefers.
            val definitions = read("$UNITS_API/definitions")
            if (definitions != null) _unitDefinitions.value = definitions
            val own = read(OWN_UNITS)["activePreset"].string
                ?.let { read("$UNITS_API/presets/${part(it)}") }
            val preset = own ?: read("$UNITS_API/active") ?: return@launch
            val units = BoatData.partUnitsFrom(preset, read("$UNITS_API/categories"), definitions, read("$UNITS_API/primary-categories"))
            feed.prefer(units)
            if (followsData) redrawSoon()
        }
    }

    // Choosing units

    /** Counts the times the choice was asked for or changed, since only the last answer is current. */
    private var unitReads = 0
    private var sampleReads = 0
    private var readingUnits: Job? = null

    /** Without every answer the last one stays, since a guess could name the wrong units. */
    private suspend fun readUnits(http: Http) {
        val access = state.value.access ?: return
        val read = ++unitReads
        val before = era
        val choice = try {
            coroutineScope {
                val list = async { http.ask("$UNITS_API/presets") }
                val active = async { http.ask("$UNITS_API/active") }
                val config = async { if (access.isAdmin) http.ask("$UNITS_API/config") else null }
                val own = async { if (access.isOpen || access.canSignIn) null else http.ask(OWN_UNITS) }
                UnitChoice.of(list.await(), active.await(), config.await(), own.await(), access)
            }
        } catch (_: IOException) {
            return
        }
        if (choice != null && read == unitReads && isStill(before, http)) _units.update { it.copy(choice = choice) }
    }

    /** The server can tell of many values in a row, such as after connecting. */
    private fun readUnitsSoon() {
        val url = state.value.url ?: return
        if (readingUnits?.isActive == true) return
        readingUnits = listening?.launch {
            delay(READ_UNITS_AFTER_MS.milliseconds)
            // From here on, more to hear about may have come after what this reads.
            readingUnits = null
            readUnits(http(url))
        }
    }

    /** Asks which units someone sees and may choose. */
    suspend fun loadUnits() = withContext(line) {
        val url = state.value.url ?: return@withContext
        listening?.launch { readUnits(http(url)) }?.join()
    }

    /** Reads what each preset's units look like. */
    suspend fun loadUnitSamples() = withContext(line) {
        val url = state.value.url ?: return@withContext
        listening?.launch { readUnitSamples(http(url)) }?.join()
    }

    private suspend fun readUnitSamples(http: Http) = coroutineScope {
        val read = ++sampleReads
        val before = era
        suspend fun ask(path: String) = try { http.ask(path) } catch (_: IOException) { null }
        val definitions = ask("$UNITS_API/definitions") as? JsonObject ?: return@coroutineScope
        val presets = _units.value.choice?.presets.orEmpty()
        val samples = presets.map { preset ->
            async { ask("$UNITS_API/presets/${part(preset.id)}")?.let { UnitPreset.sample(it, definitions) }?.let { preset.id to it } }
        }.awaitAll().filterNotNull().toMap()
        if (read == sampleReads && isStill(before, http)) _units.update { units ->
            // One that couldn't be read keeps what it had.
            units.copy(samples = units.samples.filterKeys { id -> presets.any { it.id == id } } + samples)
        }
    }

    /** Chooses the units someone sees, or with none, goes back to the boat's. */
    suspend fun chooseUnits(preset: String?) = changeUnits({ it.copy(own = preset) }) { http, _ ->
        // A patch leaves whatever else is kept there as it is.
        suspend fun save(vararg change: Pair<String, String>) = http.ask(OWN_UNITS, JsonArray(listOf(JsonObject(change.associate { (key, value) -> key to JsonPrimitive(value) }))))
        suspend fun isChosen() = http.ask(OWN_UNITS)["activePreset"].string != null
        if (preset != null) save("op" to "add", "path" to "/activePreset", "value" to preset)
        else if (isChosen()) try {
            save("op" to "remove", "path" to "/activePreset")
        } catch (error: IOException) {
            // Another device may have just removed it, which the server refuses to do twice.
            if (isChosen()) throw error
        }
    }

    /** Sets the units of everyone who hasn't chosen their own. */
    suspend fun setBoatUnits(preset: String) = changeUnits({ it.copy(boat = preset) }) { http, before ->
        // Saving replaces the whole file, which can hold more than the preset.
        val config = http.ask("$UNITS_API/config") as? JsonObject ?: throw ServerError(200, "Signal K answered with something else.")
        checkStill(before, http)
        http.ask("$UNITS_API/config", JsonObject(config + ("activePreset" to JsonPrimitive(preset))), method = "PUT")
    }

    /** The values' own units come over the connection. The choice shows at once, even if reading it again fails. */
    private suspend fun changeUnits(change: (UnitChoice) -> UnitChoice, save: suspend (Http, before: Int) -> Unit) {
        // It goes on when whoever chose has left the page.
        scope.async(line) {
            val http = reachable()
            val before = era
            save(http, before)
            if (!isStill(before, http)) return@async
            // What is still being read can be from before the change.
            unitReads++
            _units.update { it.copy(choice = it.choice?.let(change)) }
            readUnits(http)
        }.await()
    }

    /** Takes one out of sight on this device. Nothing changes on the boat. */
    fun close(notification: BoatNotification) {
        scope.launch(line) {
            heard = heard.close(notification)
            _state.update { it.copy(notifications = it.notifications.close(notification)) }
        }
    }

    // Answering

    /** Answers it for everyone. The change comes back from the boat, as it does to every other device. */
    suspend fun answer(notification: BoatNotification, answer: Answer) {
        val id = notification.id ?: return
        // It goes on when whoever answered has left the page.
        scope.async(line) { reachable().ask("/signalk/v2/api/notifications/${part(id)}/${answer.name.lowercase()}", method = "POST") }.await()
    }

    suspend fun answer(request: AccessRequest, approves: Boolean, permission: Permission, expiration: Expiration) {
        scope.async(line) {
            val http = reachable()
            val before = era
            // How many wait under its name. Without the server's list, those last heard of.
            var named = state.value.requests.orEmpty().count { it.identifier == request.identifier }
            if (approves) {
                // The server gives the answer to the first with the name, which can be a stranger's, so a yes goes by its newest list.
                val read = ++requestReads
                val list = http.ask(REQUESTS)
                val all = AccessRequest.all(list) ?: throw ServerError(200, "Signal K answered with something else.")
                // Someone who signed out in the meantime gives no answer.
                checkStill(before, http)
                if (read == requestReads) _state.update { it.copy(requests = all, requestsError = null) }
                named = AccessRequest.countNamed(request.identifier, list)
                if (named > 1) throw ServerError(409, "Another request uses the same name. Deny both, and they can ask again.")
                if (all.none { it.id == request.id }) throw hasEnded()
            } else {
                val list = try { http.ask(REQUESTS) } catch (_: IOException) { null }
                checkStill(before, http)
                if (list is JsonArray) {
                    named = AccessRequest.countNamed(request.identifier, list)
                    if (named == 0) {
                        readRequestsNow(http)
                        throw hasEnded()
                    }
                }
            }
            suspend fun send() = http.ask(
                "$REQUESTS/${part(request.identifier)}/${if (approves) "approved" else "denied"}",
                JsonObject(mapOf("permissions" to JsonPrimitive(permission.id), "expiration" to JsonPrimitive(expiration.id))), "PUT",
            )
            send()
            // A no goes to the first with the name too. All of them are denied, or the one meant could be the one left.
            // This can go once Signal K takes the request's own ID.
            var denied = 1
            if (!approves) try {
                repeat(named - 1) {
                    if (!isStill(before, http)) return@async
                    send()
                    denied++
                }
                denied = Int.MAX_VALUE
            } catch (error: ServerError) {
                // The server says this when none is left, and also when it couldn't save. Its list says which.
                if (error.status != 500) throw error
            }
            if (!isStill(before, http)) return@async
            // Reading the list can fail, and one that is answered can't be answered again.
            _state.update { state ->
                var left = denied
                state.copy(requests = state.requests?.filter { if (approves) it.id != request.id else it.identifier != request.identifier || left-- <= 0 })
            }
            readRequestsNow(http)
        }.await()
    }

    private fun hasEnded() = ServerError(404, "It has ended, or was answered somewhere else.")

    private fun isStill(before: Int, http: Http) = era == before && state.value.url == http.url

    private fun checkStill(before: Int, http: Http) {
        if (!isStill(before, http)) throw IOException("The connection has changed.")
    }

    /** Asks again who wants access, such as after it couldn't be read. */
    fun reloadRequests() {
        scope.launch(line) { state.value.url?.let { readRequestsNow(http(it)) } }
    }

    private fun reachable() = http(state.value.url ?: throw IOException(UNREACHABLE))

    /** The server announces an answer a moment before it takes the request off its list. */
    private fun readRequestsSoon() {
        val url = state.value.url ?: return
        readingRequests?.cancel()
        readingRequests = listening?.launch {
            delay(ANNOUNCED_EARLY_MS.milliseconds)
            readRequestsNow(http(url))
        }
    }

    /** Counts the times the requests were asked for, since only the last answer is current. */
    private var requestReads = 0

    private suspend fun readRequestsNow(http: Http) {
        val read = ++requestReads
        val before = era
        fun show(change: (SessionState) -> SessionState) {
            if (read == requestReads && era == before && state.value.url == http.url) _state.update(change)
        }
        if (!state.value.answersRequests) return show { it.copy(requests = null, requestsError = null) }
        try {
            val found = AccessRequest.all(http.ask(REQUESTS)) ?: throw ServerError(200, "Signal K answered with something else.")
            show { it.copy(requests = found, requestsError = null) }
        } catch (error: IOException) {
            // Those already here can still be answered.
            show { if (it.requests == null) it.copy(requestsError = wordsFor(error)) else it }
        }
    }

    private fun part(text: String) = URLEncoder.encode(text, "UTF-8").replace("+", "%20")

    private suspend fun readName(http: Http) {
        val name = try {
            http.ask("$SELF_API/name").string?.trim()
        } catch (_: IOException) {
            return
        }
        if (!name.isNullOrEmpty()) save { if (it.isRenamed) it else it.copy(name = name) }
    }

    // Conditions

    /**
     * Reads each one, then asks for changes. The server sends nothing for a value it doesn't have, so only reading them
     * tells a boat that doesn't say from one that hasn't answered yet.
     */
    private suspend fun askForConditions(http: Http, stream: Stream) {
        while (true) {
            val read = coroutineScope {
                Conditions.PATHS.map { path ->
                    async {
                        try {
                            path to http.ask("$SELF_API/${path.replace('.', '/')}/value")
                        } catch (error: ServerError) {
                            if (error.status in setOf(401, 403, 404)) path to null else null
                        } catch (_: IOException) {
                            null
                        }
                    }
                }.awaitAll()
            }
            // An answer that didn't come says nothing about the boat, so the colors stay as they are until one does.
            if (null !in read) {
                _state.update { state ->
                    // A server that has just started doesn't know a value until it hears it, so what it said before stays.
                    state.copy(conditions = read.filterNotNull().fold(state.conditions ?: Conditions()) { conditions, (path, value) ->
                        if (value == null) conditions else conditions.with(path, value)
                    })
                }
                followsConditions = true
                subscribe(stream, *Conditions.PATHS.toTypedArray())
                return
            }
            delay(RETRY_MS.milliseconds)
        }
    }

    // Data

    private suspend fun followWhileRead() = _data.subscriptionCount.map { it > 0 }.distinctUntilChanged().collectLatest { isRead ->
        // Going from one page to the next leaves a moment with no reader.
        if (!isRead) delay(LINGER_MS.milliseconds)
        isDataWanted = isRead
        follow()
    }

    private fun follow() {
        val stream = stream ?: return
        if (isDataWanted == followsData) return
        followsData = isDataWanted
        if (isDataWanted) {
            // Every update, as it happens. A period would resend old values, which hides a source that has stopped.
            subscribe(stream, "*")
            loadData()
        } else {
            stopLoading()
            _data.update { it.copy(isOld = true) }
            // The only unsubscribe the server accepts. It ends every subscription, so the others start again.
            stream.send(request("*", "unsubscribe", JsonObject(mapOf("path" to JsonPrimitive("*")))))
            if (followsConditions) subscribe(stream, *Conditions.PATHS.toTypedArray())
            subscribe(stream, NOTIFICATIONS)
        }
    }

    private fun loadData() {
        val url = state.value.url ?: return
        // An older answer that comes later would take the place of a newer one.
        loading?.cancel()
        feed.startLoading()
        readPartUnits()
        loading = listening?.launch {
            try {
                val tree = http(url).ask("$SELF_API?displayUnitsOverride=true")
                feed.load(tree, System.currentTimeMillis())
                _data.value = DataState(feed.data, isLoading = false)
            } catch (error: IOException) {
                feed.stopLoading()
                _data.update { it.copy(isLoading = false, error = wordsFor(error)) }
            }
        }
    }

    private fun stopLoading() {
        loading?.cancel()
        feed.stopLoading()
    }

    /** Reads the boat's data again, such as after it couldn't be read. */
    fun reloadData() {
        scope.launch(line) {
            _data.update { it.copy(isLoading = true, error = null) }
            loadData()
        }
    }

    // Home

    private suspend fun loadHome(http: Http, login: JsonElement) = coroutineScope {
        // It needs none of what Home does, and may be how someone fixes that.
        if (Access.of(login).isAdmin) launch { findSettings(http) }
        _home.update { it.copy(error = null) }
        try {
            coroutineScope {
                val webapps = async { http.ask("/skServer/webapps") }
                // The server keeps none with security off, and only someone who may write has one of their own.
                val isSecure = login["authenticationRequired"].bool == true
                val boat = async {
                    // Without it, there is still every app to open.
                    try { if (isSecure) arrangement(http, "global") else null } catch (_: IOException) { null }
                }
                val own = async { if (isSecure && Access.of(login).canWrite) arrangement(http, "user") else null }
                val home = Home.of(BoatApp.from(webapps.await()), own.await(), boat.await())
                _home.update { HomeState(home, it.settings, isLoading = false) }
            }
        } catch (error: IOException) {
            _home.update { it.copy(isLoading = false, error = wordsFor(error)) }
        }
    }

    /** The server lists the web UI even while it is off, so only its own address can tell. */
    private suspend fun findSettings(http: Http) {
        val hasWebUI = try {
            http.ask(BoatApp.WEB_UI)
            true
        } catch (_: ServerError) {
            false
        } catch (_: IOException) {
            return
        }
        _home.update { it.copy(settings = BoatApp.settings(hasWebUI)) }
    }

    private suspend fun arrangement(http: Http, whose: String) = http.ask("/signalk/v1/applicationData/$whose/signalk-ui/1.0.0")["home"]

    /** Reads Home again. */
    suspend fun reloadHome() = withContext(line) {
        val url = state.value.url ?: return@withContext
        // It ends with the connection, so what the last person could see doesn't come after they signed out.
        listening?.launch {
            val http = http(url)
            try {
                loadHome(http, http.loginStatus())
            } catch (error: IOException) {
                _home.update { it.copy(isLoading = false, error = wordsFor(error)) }
            }
        }?.join()
    }

    // Signing in

    /** Makes sure the boat at the address in use is still this one, right before sending something secret. */
    private suspend fun verified(url: String): Http {
        if (state.value.url != url) throw IOException(UNREACHABLE)
        val reached = clients.identify(url, saved.value.certificates[url])
        if (reached is Reached.Boat && reached.self == saved.value.self) return http(url, token = null)
        restart()
        throw IOException(UNREACHABLE)
    }

    /**
     * Throws the server's refusal, or an [IOException] with what went wrong.
     *
     * @param url the address the person was told their password goes to. It goes nowhere else.
     */
    suspend fun signIn(url: String, user: String, password: String) = withContext(line) {
        val http = verified(url)
        val answer = http.ask(
            "/signalk/v1/auth/login",
            JsonObject(mapOf("username" to JsonPrimitive(user), "password" to JsonPrimitive(password), "rememberMe" to JsonPrimitive(true))),
        )
        signedIn(answer["token"].string ?: throw IOException("Signal K didn’t answer the sign-in."), user, http.url)
    }

    /** Counts the times that who is let in here changed. An answer to a request made before the last one is too late. */
    @Volatile private var era = 0

    private fun signedIn(token: String, user: String, url: String) {
        era++
        save { it.copy(signIns = it.signIns + (url to SignIn(token, user)), request = null, hasSignedIn = true) }
        startOver()
    }

    private fun startOver() {
        _state.update { it.copy(wasSignedOut = false, refusal = null, hasSignedIn = saved.value.hasSignedIn) }
        forget()
        // The server decides what a connection may see when it opens.
        restartLater()
    }

    /** What the last person could see isn't for the next one. */
    private fun forget() {
        listening?.cancel()
        feed = Feed()
        heard = BoatNotifications()
        _data.value = DataState()
        _unitDefinitions.value = null
        unitReads++
        sampleReads++
        _units.value = UnitsState()
        _home.value = HomeState()
        _state.update { it.copy(access = null, conditions = null, notifications = BoatNotifications(), climbs = Climbs(), about = emptyMap(), requests = null, requestsError = null) }
    }

    /** Restarting ends whatever runs inside the connection, which may be what asked for it. */
    private fun restartLater() {
        scope.launch(line) { restart() }
    }

    suspend fun signOut() = withContext(line) {
        era++
        save { it.copy(signIns = emptyMap(), request = null, hasSignedIn = false) }
        startOver()
        _signOuts.tryEmit(SignOut.CHOSEN)
    }

    /**
     * Asks an admin to let this device in, and does nothing while another request is waiting. It goes on when whoever asked has
     * left the page, since the server may have the request by then.
     */
    suspend fun askForAccess(description: String) = scope.async(line) {
        if (state.value.isAsking || saved.value.request != null) return@async
        _state.update { it.copy(isAsking = true) }
        try {
            send(description)
        } finally {
            _state.update { it.copy(isAsking = false) }
        }
    }.await()

    private suspend fun send(description: String) {
        val before = era
        val clientId = UUID.randomUUID().toString()
        val http = verified(state.value.url ?: throw IOException(UNREACHABLE))
        val answer = http.ask(
            "/signalk/v1/access/requests",
            JsonObject(mapOf("clientId" to clientId, "description" to description, "permissions" to "readwrite").mapValues { JsonPrimitive(it.value) }),
        )
        val href = answer["href"].string?.takeIf { it.startsWith("/") } ?: throw IOException("Signal K didn’t take the request.")
        if (era != before) return
        _state.update { it.copy(refusal = null) }
        save { it.copy(request = PendingRequest(http.url, href, clientId, description)) }
    }

    /** Someone has seen how the last request ended. */
    fun forgetRefusal() = _state.update { it.copy(refusal = null) }

    fun stopWaiting() = save { it.copy(request = null) }

    private suspend fun waitForAdmin() = _saved.map { it.request }.distinctUntilChanged().collectLatest { request ->
        while (request != null) {
            // Only once this boat is known to be the one that answers: another one never heard of the request. And only
            // where it was made, since what answers elsewhere may only say that it's this boat.
            state.value.url?.takeIf { it == request.url }?.let { url ->
                try {
                    val answer = http(url, token = null).ask(request.href)
                    if (answer["state"].string == "COMPLETED") {
                        val token = answer["accessRequest"]["token"].string
                        if (answer["accessRequest"]["permission"].string == "APPROVED" && token != null)
                            return@collectLatest signedIn(token, request.description, url)
                        refuse(Refusal.DENIED)
                    }
                } catch (error: ServerError) {
                    // Signal K 2.38 answers 500 for one it no longer has.
                    if (error.status == 404 || error.status == 500 && "not found" in error.message.orEmpty()) refuse(Refusal.LOST)
                } catch (_: IOException) {
                    // It is asked again soon.
                }
            }
            delay(ASK_EVERY_MS.milliseconds)
        }
    }

    private fun refuse(refusal: Refusal) {
        save { it.copy(request = null) }
        _state.update { it.copy(refusal = refusal) }
    }

    // The server itself

    /** Trusts the certificate at an address from now on. */
    fun trust(certificate: Trouble.Certificate) {
        change { it.trusting(certificate.url, certificate.sha256) }
    }

    fun addAddress(url: String, certificate: String?) = change { it.with(url, certificate) }

    /** What its web apps fetched with a sign-in goes along with the sign-in. */
    private fun change(how: (SavedServer) -> SavedServer) {
        val before = _saved.value
        save(how)
        val after = _saved.value
        if (before.addresses.any { it in after.addresses && before.certificates[it] != after.certificates[it] }) {
            era++
            _signOuts.tryEmit(SignOut.REPLACED)
        } else if (!after.signIns.keys.containsAll(before.signIns.keys)) _signOuts.tryEmit(SignOut.REFUSED)
        restartLater()
    }

    /** An empty name goes back to the boat's own. */
    fun rename(name: String) {
        val chosen = name.trim()
        save { if (chosen.isEmpty()) it.copy(isRenamed = false) else it.copy(name = chosen, isRenamed = true) }
        if (chosen.isEmpty()) scope.launch(line) { state.value.url?.let { readName(http(it)) } }
    }

    /** For pictures: signed in at this boat's own address, and nowhere else. */
    val pictures: OkHttpClient by lazy {
        OkHttpClient.Builder().followRedirects(false).addInterceptor { chain ->
            val request = chain.request()
            val url = state.value.url ?: throw IOException(UNREACHABLE)
            if (!request.url.toString().startsWith("$url/")) throw IOException("Not on this boat.")
            val token = this.saved.value.tokenFor(url)
            val signed = if (token == null) request else request.newBuilder().header("Authorization", "Bearer $token").build()
            // The client for the address knows its certificate, which can change while this one lives.
            clients.of(url, this.saved.value.certificates[url]).newCall(signed).execute()
        }.build()
    }

    private fun subscribe(stream: Stream, vararg paths: String) = stream.send(
        request("vessels.self", "subscribe", *paths.map { JsonObject(mapOf("path" to JsonPrimitive(it), "policy" to JsonPrimitive("instant"))) }.toTypedArray()),
    )

    private fun request(context: String, what: String, vararg entries: JsonElement) =
        JsonObject(mapOf("context" to JsonPrimitive(context), what to JsonArray(entries.toList())))

    companion object {
        private const val SELF_API = "/signalk/v1/api/vessels/self"
        private const val NOTIFICATIONS = "notifications.*"
        private const val REQUESTS = "/skServer/security/access/requests"
        private const val ANNOUNCED_EARLY_MS = 1000L
        /** The server drops a request after an hour, and doesn't say so. */
        private const val REREAD_REQUESTS_MS = 5 * 60_000L
        private const val UNREACHABLE = "Can’t reach Signal K."
        private const val RETRY_MS = 2000L
        /** Someone may turn security off, or let everyone look. */
        private const val LOCKED_RETRY_MS = 30_000L
        private const val ASK_EVERY_MS = 3000L
        private const val READ_UNITS_AFTER_MS = 1000L
        private const val UNITS_API = "/signalk/v1/unitpreferences"
        private const val OWN_UNITS = "/signalk/v1/applicationData/user/unitpreferences/1.0.0"
        /** How long an alert waits to learn how to say what it is about. */
        private const val WORDS_LIMIT_MS = 1000L
        /** Live data redraws at most this often, however fast it arrives. */
        private const val DATA_REDRAW_MS = 500L
        private const val LINGER_MS = 2000L
        /** By when a new connection has sent every notification the server has. */
        private const val SETTLE_MS = 10_000L
        private const val ALL_HEARD = "all-notifications"

        private fun wordsFor(error: IOException) = if (error is ServerError) error.message!! else UNREACHABLE
    }
}
