package io.openwaters.signalk.server

import io.openwaters.signalk.core.Access
import io.openwaters.signalk.core.AccessRequest
import io.openwaters.signalk.core.Background
import io.openwaters.signalk.core.BoatApp
import io.openwaters.signalk.core.BoatData
import io.openwaters.signalk.core.BoatNotification
import io.openwaters.signalk.core.BoatNotifications
import io.openwaters.signalk.core.Climbs
import io.openwaters.signalk.core.Conditions
import io.openwaters.signalk.core.DOING_PATHS
import io.openwaters.signalk.core.Delta
import io.openwaters.signalk.core.Expiration
import io.openwaters.signalk.core.Home
import io.openwaters.signalk.core.Housekeeping
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Meta
import io.openwaters.signalk.core.Notice
import io.openwaters.signalk.core.Permission
import io.openwaters.signalk.core.Photo
import io.openwaters.signalk.core.Photos
import io.openwaters.signalk.core.SavedDashboards
import io.openwaters.signalk.core.Scene
import io.openwaters.signalk.core.SettingsFile
import io.openwaters.signalk.core.UnitChoice
import io.openwaters.signalk.core.UnitPreset
import io.openwaters.signalk.core.array
import io.openwaters.signalk.core.bool
import io.openwaters.signalk.core.doing
import io.openwaters.signalk.core.fields
import io.openwaters.signalk.core.fixed
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.number
import io.openwaters.signalk.core.string
import io.openwaters.signalk.core.timeOf
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Deferred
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
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.merge
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.flow.updateAndGet
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.withTimeoutOrNull
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import okhttp3.OkHttpClient
import java.io.IOException
import java.net.URLEncoder
import java.time.Instant
import java.util.UUID
import java.util.concurrent.TimeUnit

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
        Answer.CLEAR.takeIf { notification.canClear },
    )

    /** Those someone here can clear: acknowledged, and Signal K allows it. */
    val clearable get() = notifications.ordered.filter { Answer.CLEAR in answersTo(it) }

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
    /** It ends for every device. Only for one that was acknowledged, where Signal K allows it. */
    CLEAR,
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

/** What Signal K itself needs an admin for. */
data class HousekeepingState(
    val housekeeping: Housekeeping = Housekeeping(),
    /** Why it couldn't say what is installed. */
    val error: String? = null,
    val restart: Restart? = null,
    /** Why each notice that someone dismissed is still there, by its ID. */
    val undismissed: Map<String, String> = emptyMap(),
) {
    val notices get() = housekeeping.notices
    /** What the row about a restart names. It stays while one is on its way. */
    val waitingForRestart get() = housekeeping.waitingForRestart
    val count get() = notices.size + if (waitingForRestart == null) 0 else 1
}

/** How a restart that someone asked for is going. */
sealed interface Restart {
    data object Asking : Restart
    data object Waiting : Restart
    /** It isn't back, long after it should be. */
    data object Slow : Restart
    /** Signal K only restarts itself with security on. */
    data object Refused : Restart
    data class Failed(val why: String) : Restart
}

/** What is behind Home: what someone chose, else what an admin chose for everyone, else a photo to suit the weather and the light. */
data class ChosenBackground(
    val own: Background?,
    val boat: Background?,
    /** Whether the boat's has been read, so nothing there means that no admin chose. */
    val isBoatKnown: Boolean,
    /** Whether no read of the boat's has failed since, so nothing newer is known to be there. */
    val isBoatCurrent: Boolean = true,
) {
    /** Missing while it may be to have nothing. */
    val current get() = own ?: if (isBoatKnown) boat ?: Background.Automatic else null
}

/**
 * What is being saved to have behind Home, or what couldn't be.
 *
 * @property isDefault for everyone who hasn't chosen their own.
 * @property problem why it couldn't be saved.
 */
data class BackgroundSave(val choice: Background?, val isDefault: Boolean, val problem: String? = null) {
    val isUnderWay get() = problem == null
}

/** The photos there are for behind Home, once something shows one, and what it is like around the boat. */
data class PhotosState(val photos: Photos = Photos(), private val scene: Scene? = null, private val sceneAt: Long = 0) {
    /** The photo to show, and how much black to lay over it, from 0 to 1. */
    data class Shown(val photo: Photo, val isChosen: Boolean, val dim: Double)

    /**
     * None at night, where a picture would cost night vision, and none until it is known that someone wants one.
     *
     * @param skipped how many photos someone moved on past.
     */
    fun shown(background: ChosenBackground?, look: Look, skipped: Int): Shown? {
        if (look == Look.NIGHT || scene == null) return null
        val (photo, isChosen) = photos.shown(background?.current ?: return null, scene, skipped, sceneAt) ?: return null
        return Shown(photo, isChosen, dim(photo, look))
    }

    /** How much black to lay over a photo, from 0 to 1. */
    fun dim(photo: Photo, look: Look) = photo.dim(scene?.light, look)
}

/** The apps on the boat's server, and what is on Home. */
data class HomeState(
    val home: Home? = null,
    /** Whether the web UI is on. Missing until it is known. */
    val hasWebUI: Boolean? = null,
    /** Which Signal K the boat runs, once an admin's phone has asked. */
    val serverVersion: String? = null,
    val isLoading: Boolean = true,
    val error: String? = null,
    /** Whether what the boat arranged for everyone has never been read, so [home] may lack dashboards that are there. */
    val isPartial: Boolean = false,
    /** Whether the dashboards can be changed. Not while what shows may be old, since saving it could replace something newer. */
    val canEdit: Boolean = false,
    /** Whether this person has dashboards of their own in place of the boat's. */
    val hasOwn: Boolean = false,
    /** What this person and the boat chose to have behind Home. Missing until Home has loaded. */
    val background: ChosenBackground? = null,
) {
    val installed get() = home?.installed.orEmpty()

    /** What shows stays, and may be old. */
    internal fun failed(why: String) = copy(isLoading = false, error = why, canEdit = false, background = background?.copy(isBoatCurrent = false))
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
    internal val scope: CoroutineScope,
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
    private val _doing = MutableStateFlow<String?>(null)
    /** What the boat is doing, in a few words, kept current while anyone collects it. Nothing when it doesn't say. */
    val doing: StateFlow<String?> = _doing.asStateFlow()
    private val _unitDefinitions = MutableStateFlow<JsonElement?>(null)
    /** The server's units, with a formula for each. Read along with the data. */
    val unitDefinitions: StateFlow<JsonElement?> = _unitDefinitions.asStateFlow()
    private val _units = MutableStateFlow(UnitsState())
    val units: StateFlow<UnitsState> = _units.asStateFlow()
    private val _home = MutableStateFlow(HomeState())
    val home: StateFlow<HomeState> = _home.asStateFlow()
    private val _photos = MutableStateFlow(PhotosState())
    val photos: StateFlow<PhotosState> = _photos.asStateFlow()
    private var arePhotosCurrent = false
    private val _housekeeping = MutableStateFlow(HousekeepingState())
    /** Follows what Signal K itself needs while anyone collects it, for an admin. What it last said stays after that. */
    val housekeeping: StateFlow<HousekeepingState> = _housekeeping.asStateFlow()

    internal val connectionsNow = MutableStateFlow(ConnectionsState())
    /** How instruments reach Signal K, for an admin. Read once something shows it. */
    val connections: StateFlow<ConnectionsState> = connectionsNow.asStateFlow()
    /** Changed from Plugins.kt too. */
    internal val pluginsNow = MutableStateFlow(PluginsState())
    /** The packages on the boat, for an admin. They are read along with [housekeeping], while someone follows that. */
    val plugins: StateFlow<PluginsState> = pluginsNow.asStateFlow()
    internal val catalogNow = MutableStateFlow(CatalogState())
    /** The read of the store's offer that is under way, which everyone who asks meanwhile waits for. */
    internal var catalogRead: Deferred<Unit>? = null
    /** When the store's offer was last read, by [now]. None when it wasn't, or is to be read again: that clock starts near nothing. */
    internal var catalogReadAt: Long? = null
    /** How often Check for updates has made the store's offer old. */
    internal var catalogChecks = 0
    /** Where npm is, which a test puts elsewhere. */
    internal var npmUrl = "https://registry.npmjs.org"
    /** The read of what the store offers as updates that is under way, which every update asked for meanwhile goes by. */
    internal var updateOffers: Offers? = null

    /** What the store offers as updates, while it is being read, for whoever was signed in to the boat at that address then. */
    internal class Offers(val era: Int, val url: String, val read: Deferred<Map<String, String>>)
    internal val installsNow = MutableStateFlow(emptySet<String>())
    /** Which request holds each of them, so that one from before a change of boat or of who is signed in lets go of nothing. */
    internal val installHolders = java.util.concurrent.ConcurrentHashMap<String, Any>()
    /**
     * The packages whose install or update was asked for and that the store may not list yet. A restart would cut them
     * off, and asking again would queue them twice.
     */
    val installs: StateFlow<Set<String>> = installsNow
    /** What the plugin store offers, once [loadCatalog] has read it. */
    val catalog: StateFlow<CatalogState> = catalogNow.asStateFlow()
    /** Count the times each was asked for, since only the last answer is current. */
    internal var connectionReads = 0
    internal var sourceNameReads = 0

    /** Everything below is only touched here, one step at a time. */
    internal val line = dispatcher.limitedParallelism(1)
    /** A save of a plugin's options reads them and then replaces them all, so one finishes before the next reads. */
    internal val pluginSaves = Mutex()
    private var running: Job? = null
    @Volatile private var isWanted = false
    private var stream: Stream? = null
    /** Ends with the connection, and takes its requests along: the next boat at the address can be another one. */
    private var listening: CoroutineScope? = null
    internal var feed = Feed()
        private set
    private var loading: Job? = null
    private var followsConditions = false
    private var following = Following.NOTHING
    private var wanted = Following.NOTHING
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
            following = Following.NOTHING
            heard = heard.startOver()
            hasHeardAll = false
            hasRestarted()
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
                launch {
                    readUnits(http)
                    // A page that asked while the boat was away, or as it went, got nothing.
                    if (wantsUnitSamples) readUnitSamples(http)
                }
                if (Access.of(login).isAdmin) launch { followHousekeeping(http) } else {
                    _housekeeping.value = HousekeepingState()
                    connectionsNow.value = ConnectionsState()
                    pluginsNow.value = PluginsState()
                    catalogNow.value = CatalogState()
        installHolders.clear()
        installsNow.value = emptySet()
                }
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
        if (following == Following.NOTHING) return
        feed.add(delta)
        redrawSoon()
    }

    private fun redrawSoon() {
        if (redraw?.isActive != true) redraw = scope.launch(line) {
            delay(DATA_REDRAW_MS.milliseconds)
            feed.apply(System.currentTimeMillis())
            _doing.value = feed.data.doing
            // Of what the boat is doing alone there is only part of the boat to show.
            if (following != Following.DOING) _data.update { it.copy(data = feed.data) }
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
        if (following != Following.NOTHING) redrawSoon()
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
            if (following != Following.NOTHING) redrawSoon()
        }
    }

    // Choosing units

    /** Counts the times the choice was asked for or changed, since only the last answer is current. */
    private var unitReads = 0
    private var sampleReads = 0
    /** Whether a page has shown them, so they are read again each time the boat is back. */
    private var wantsUnitSamples = false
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
        wantsUnitSamples = true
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

    /**
     * Writes one of the boat's own values, and comes back when whatever takes the write says it is done. Signal K answers at once where it
     * can, and otherwise with an address to ask, less and less often. No source is named: Signal K knows whatever takes a write by a name
     * of its own, which the source of a reading doesn't give. It gives up when the connection ends, though the write can still be done.
     */
    suspend fun put(path: String, value: JsonElement) {
        // The server takes the address as it is written, so nothing is escaped but what would end it or be taken for an escape.
        val address = path.replace(Regex("[%?#]")) { part(it.value) }.replace('.', '/')
        var reply = reachable().ask("/signalk/v1/api/vessels/self/$address", JsonObject(mapOf("value" to value)), method = "PUT")
        var wait = 1.seconds
        while (reply["state"].string == "PENDING") {
            val href = reply["href"].string?.takeIf { it.startsWith("/") } ?: break
            delay(wait)
            wait = minOf(wait * 2, 15.seconds)
            // Another boat can have the address by now, and is found out before anything is asked of it.
            reply = reachable().ask(href)
        }
        // Anything else came from something in between, and says nothing of the write.
        val status = reply["statusCode"].number?.takeIf { reply["state"].string == "COMPLETED" && it in 100.0..599.0 && it % 1 == 0.0 }?.toInt()
            ?: throw ServerError(200, "Signal K answered with something else.")
        // Whatever took the write doesn't always say why it failed.
        if (status >= 400) throw ServerError(status, reply["message"].string.orEmpty())
    }

    // Pages of settings

    /** What the server has for a page of settings. Anything else that answers would be an empty form, and saving that would lose what is there. */
    suspend fun load(file: SettingsFile): JsonObject = reachable().ask(file.load) as? JsonObject ?: throw IOException(UNREACHABLE)

    /** Sends a page of settings, and remembers the restart that it waits for. */
    suspend fun save(body: JsonObject, file: SettingsFile, restart: String?) {
        // It goes on when whoever saved has left the page.
        scope.async(line) {
            val before = era
            reachable().ask(file.saveTo, body, file.saveMethod)
            if (restart != null && era == before) keepHouse { it.needsRestart(restart) }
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
        val path = "/signalk/v2/api/notifications/${part(id)}"
        scope.async(line) {
            val http = reachable()
            val live = stream
            if (answer != Answer.CLEAR) return@async http.ask("$path/${answer.name.lowercase()}", method = "POST").let {}
            // The server clears one at any level, whether or not it was acknowledged. This device may have missed that it got
            // worse, and that someone acknowledged that too, which has a time of its own.
            val now = try {
                http.ask(path)["value"]
            } catch (error: ServerError) {
                if (error.status == 404) return@async
                throw error
            }
            // It has ended, which is what was asked for.
            if (now["state"].string == "normal") return@async
            val status = now["status"]
            // The boat can have said otherwise while that answer was on its way, and Signal K keeps the time of the last
            // acknowledgement on one that got worse. What was heard counts, since what is shown waits while it catches up.
            // While the boat is away, what was heard last says nothing of now. It is kept for the screen. The stream goes
            // first when the connection ends, before the rest has been put away, and a boat that came back has another.
            val isHere = live != null && stream === live && state.value.connection == Connection.OPEN && state.value.url == http.url
            if (!isHere) throw IOException(UNREACHABLE)
            val heardNow = heard.ordered.find { it.id == id }
            val isSame = status["acknowledged"].bool == true && status["acknowledgedAt"].string == notification.acknowledgedAt &&
                heardNow?.canClear == true && heardNow.acknowledgedAt == notification.acknowledgedAt
            if (!isSame) throw ServerError(400, "It has changed since it was acknowledged")
            http.ask(path, method = "DELETE")
        }.await()
    }

    /** Clears each of them, and tells why for each it couldn't. The server has no way to ask for all at once. */
    suspend fun clear(all: List<BoatNotification>): List<IOException> = coroutineScope {
        all.map { one ->
            async {
                try {
                    answer(one, Answer.CLEAR)
                    null
                } catch (error: IOException) {
                    error
                }
            }
        }.awaitAll().filterNotNull()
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

    internal fun isStill(before: Int, http: Http) = era == before && state.value.url == http.url

    internal fun checkStill(before: Int, http: Http) {
        if (!isStill(before, http)) throw IOException("The connection has changed.")
    }

    /** Asks again who wants access, such as after it couldn't be read. */
    fun reloadRequests() {
        scope.launch(line) { state.value.url?.let { readRequestsNow(http(it)) } }
    }

    internal fun reachable() = http(state.value.url ?: throw IOException(UNREACHABLE))

    /**
     * Asks the boat one thing after another at the address in use, for what only a page keeps. It gives up when the address changes
     * on the way, and goes on when whoever asked has left the page.
     */
    internal suspend fun <T> ask(what: suspend (ask: Ask) -> T): T = scope.async(line) {
        val http = reachable()
        val before = era
        what { path, body, method ->
            checkStill(before, http)
            http.ask(path, body, method)
        }
    }.await()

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

    internal fun part(text: String) = URLEncoder.encode(text, "UTF-8").replace("+", "%20")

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

    /** How much of the boat's data comes as it changes, from least to most. What it is doing takes three values, where a busy boat has hundreds. */
    private enum class Following { NOTHING, DOING, EVERYTHING }

    private suspend fun followWhileRead() = combine(_data.subscriptionCount, _doing.subscriptionCount) { data, doing ->
        if (data > 0) Following.EVERYTHING else if (doing > 0) Following.DOING else Following.NOTHING
    }.distinctUntilChanged().collectLatest { asked ->
        // Going from one page to the next leaves a moment with no reader.
        if (asked < wanted) delay(LINGER_MS.milliseconds)
        wanted = asked
        follow()
    }

    private fun follow() {
        val stream = stream ?: return
        val before = following
        if (wanted == before) return
        following = wanted
        if (before == Following.EVERYTHING) {
            stopLoading()
            _data.update { it.copy(isOld = true) }
        }
        if (wanted < before) {
            // The only unsubscribe the server accepts. It ends every subscription, so the others start again.
            stream.send(request("*", "unsubscribe", JsonObject(mapOf("path" to JsonPrimitive("*")))))
            if (followsConditions) subscribe(stream, *Conditions.PATHS.toTypedArray())
            subscribe(stream, NOTIFICATIONS)
        }
        when (wanted) {
            Following.NOTHING -> Unit
            Following.DOING -> subscribe(stream, *DOING_PATHS.toTypedArray())
            // Every update, as it happens. A period would resend old values, which hides a source that has stopped.
            Following.EVERYTHING -> {
                subscribe(stream, "*")
                loadData()
            }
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
                _doing.value = feed.data.doing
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
        val current = ++homeReads
        try {
            coroutineScope {
                val webapps = async { http.ask("/skServer/webapps") }
                // The server keeps none with security off, and only someone who may write has one of their own.
                val isSecure = login["authenticationRequired"].bool == true
                val boat = async {
                    // Without it the last one read keeps showing, and before any there is still every app to open.
                    try { Result.success(if (isSecure) arrangement(http, "global") else null) } catch (error: IOException) { Result.failure(error) }
                }
                val own = async { if (Access.of(login).keepsOwn) arrangement(http, "user") else dashboardsHere }
                val read = boat.await()
                val kept = boatHome
                val ownHome = own.await()
                val home = Home.of(BoatApp.from(webapps.await()), ownHome, if (read.isSuccess) read.getOrNull() else kept?.value)
                // Changed while this was on its way.
                if (current != homeReads) return@coroutineScope
                boatHome = if (read.isSuccess) Kept(read.getOrNull()) else kept?.copy(isCurrent = false)
                val hasOwn = ownHome["pages"] is JsonArray
                _home.update {
                    it.copy(
                        home = home, isLoading = false, error = null, isPartial = read.isFailure && kept == null,
                        canEdit = home.isArranged && (read.isSuccess || hasOwn), hasOwn = hasOwn,
                        background = ChosenBackground(
                            Background.from(ownHome["background"]), Background.from(boatHome?.value["background"]),
                            isBoatKnown = read.isSuccess || it.background?.isBoatKnown == true, isBoatCurrent = read.isSuccess,
                        ),
                    )
                }
            }
        } catch (error: IOException) {
            if (current == homeReads) _home.update { it.failed(wordsFor(error)) }
        }
    }

    /** How many times Home was asked for or changed. An answer from before the last time is out of date. */
    private var homeReads = 0

    /** The dashboards and the background kept on this device, as the server would answer with them. */
    private val dashboardsHere get() = saved.value.run { JsonObject(listOfNotNull(dashboards?.let { "pages" to it }, background?.let { "background" to it }).toMap()) }

    /** Saves the dashboards for this person, on the server or, when it keeps none for them, here. */
    suspend fun save(dashboards: SavedDashboards) = changeHome { http, before ->
        val pages = JsonArray(dashboards.pages)
        saveOwn(http, before, pages)
        show(JsonObject(mapOf("pages" to pages)))
    }

    /** Back to the boat's dashboards. */
    suspend fun undoDashboards() = changeHome { http, before ->
        // Taking them away fails on the server when they are already gone, so something that doesn't read as dashboards
        // takes their place.
        saveOwn(http, before, JsonObject(emptyMap()))
        show(null)
    }

    /**
     * Makes these what everyone starts from. Dashboards of this person's own would hide them, so those go.
     *
     * @throws OwnDashboardsStay when everyone has them and only the last part failed.
     */
    suspend fun saveForEveryone(dashboards: SavedDashboards) = changeHome { http, before ->
        val pages = JsonArray(dashboards.pages)
        write(http, before, "global", pages)
        // Only the dashboards changed, and the background for everyone stays.
        boatHome = Kept(JsonObject(boatHome?.value.fields + ("pages" to pages)))
        if (_home.value.hasOwn) try {
            saveOwn(http, before, JsonObject(emptyMap()))
        } catch (error: IOException) {
            throw OwnDashboardsStay(error)
        }
        show(null)
    }

    private suspend fun saveOwn(http: Http, before: Int, pages: JsonElement) {
        if (state.value.access?.keepsOwn != true) return save { it.copy(dashboards = pages as? JsonArray) }
        write(http, before, "user", pages)
    }

    /** Only one part is sent, so what another device saves of the rest of Home stays. */
    private suspend fun write(http: Http, before: Int, whose: String, value: JsonElement, part: String = "pages") {
        val words = http.ask("${arrangementOf(whose)}/home/$part", value).string?.trim { it.isWhitespace() || it == '\uFEFF' }
        checkStill(before, http)
        // Signal K says "ApplicationData saved". A page from a proxy comes as text too, or with nothing in it.
        if (words.isNullOrEmpty() || words.startsWith("<")) throw notSignalK()
    }

    /** Goes on when whoever asked has left the page. */
    private suspend fun changeHome(change: suspend (http: Http, before: Int) -> Unit) = scope.async(line) {
        if (!_home.value.canEdit) throw IOException(NOT_LOADED)
        // An answer already on its way would put back what this replaces, and so would one asked for meanwhile.
        homeReads++
        change(reachable(), era)
    }.await()

    private fun show(own: JsonElement?) {
        homeReads++
        val home = Home.of(_home.value.installed, own, boatHome?.value)
        _home.update { it.copy(home = home, isLoading = false, error = null, canEdit = home.isArranged && (boatHome?.isCurrent == true || own != null), hasOwn = own != null, isPartial = boatHome == null) }
    }

    // What is behind Home

    /** Saves what this person wants behind Home, on the server or, when it keeps nothing for them, here. With none they follow the boat. */
    suspend fun setBackground(choice: Background?) = scope.async(line) {
        if (_home.value.background == null) throw IOException(NOT_LOADED)
        // An answer already on its way would put back what this replaces.
        homeReads++
        if (state.value.access?.keepsOwn != true) save { it.copy(background = choice?.json) }
        // Taking a part away fails on the server when it is already gone, so something that doesn't read as one takes its place.
        else write(reachable(), era, "user", choice?.json ?: JsonObject(emptyMap()), "background")
        homeReads++
        _home.update { it.copy(isLoading = false, background = it.background?.copy(own = choice)) }
    }.await()

    /** For admins: makes this what is behind Home for everyone who hasn't chosen their own. */
    suspend fun setDefaultBackground(choice: Background) = scope.async(line) {
        // One that may be old could replace something newer.
        if (state.value.access?.keepsEveryones != true || _home.value.background?.run { isBoatKnown && isBoatCurrent } != true) throw IOException(NOT_LOADED)
        // An answer already on its way would put back what this replaces.
        homeReads++
        write(reachable(), era, "global", choice.json, "background")
        homeReads++
        // Only the background changed, and the dashboards for everyone stay.
        boatHome = Kept(JsonObject(boatHome?.value.fields + ("background" to choice.json)), isCurrent = boatHome?.isCurrent == true)
        _home.update { it.copy(isLoading = false, background = it.background?.copy(boat = choice)) }
    }.await()

    private val _backgroundSave = MutableStateFlow<BackgroundSave?>(null)
    /** It outlives the page it started on, since another page shows the same choice. */
    val backgroundSave: StateFlow<BackgroundSave?> = _backgroundSave.asStateFlow()

    /**
     * Saves a choice as what is behind Home, for this person or as the default. One at a time, whichever page asks, or an earlier
     * one could arrive last. Everyone starts from something, so the default is never nothing.
     */
    fun chooseBackground(choice: Background?, isDefault: Boolean) {
        val save = BackgroundSave(choice, isDefault)
        val before = _backgroundSave.value
        if (before?.isUnderWay == true || !_backgroundSave.compareAndSet(before, save)) return
        scope.launch(line) {
            _backgroundSave.value = try {
                if (isDefault) setDefaultBackground(choice ?: Background.Automatic) else setBackground(choice)
                null
            } catch (error: IOException) { save.copy(problem = (error as? ServerError)?.message ?: if (error.message == NOT_LOADED) NOT_LOADED else UNREACHABLE) }
        }
    }

    /** Someone has read why it couldn't be saved. */
    fun forgetBackgroundProblem() = _backgroundSave.update { it?.takeIf(BackgroundSave::isUnderWay) }

    /** Keeps up with what decides which photo is behind Home, until it is cancelled. */
    suspend fun followScene(): Unit = withContext(line) {
        while (true) {
            loadPhotos()
            readScene()
            delay(READ_SCENE_EVERY_MS)
        }
    }

    /**
     * The plugin lists the photos. A server without it has none, and answers with a page that isn't found. So does one that is
     * still starting, and any other answer says nothing of the photos, so both are asked again.
     */
    suspend fun loadPhotos() = withContext(line) {
        if (arePhotosCurrent) return@withContext
        val before = era
        val http = http(state.value.url ?: return@withContext)
        val list = try { http.ask(Photo.LIST) } catch (error: IOException) {
            if ((error as? ServerError)?.status != 404) return@withContext
            null
        }
        if (!isStill(before, http) || list != null && list["photos"] !is JsonArray) return@withContext
        val photos = Photos.listed(list)
        _photos.update { it.copy(photos = it.photos.with(photos)) }
        arePhotosCurrent = photos.isNotEmpty()
    }

    /** The forecast and the warnings need a weather plugin, and a boat without one answers with an error, read as nothing. */
    private suspend fun readScene() = coroutineScope {
        if (_photos.value.photos.all.isEmpty()) return@coroutineScope
        val before = era
        val http = http(state.value.url ?: return@coroutineScope)
        fun ask(path: String) = async { withTimeoutOrNull(SCENE_LIMIT_MS) { try { http.ask(path) } catch (_: IOException) { null } } }
        val environment = ask("$SELF_API/environment")
        val doing = ask("$SELF_API/navigation/state/value")
        val at = ask("$SELF_API/navigation/position/value").await()
        // Plain decimals, which a number near zero isn't by itself.
        val here = at["latitude"].number?.let { latitude -> at["longitude"].number?.let { "lat=${fixed(latitude, 6)}&lon=${fixed(it, 6)}" } }
        val forecast = here?.let { ask("$WEATHER_API/forecasts/point?$it&count=12") }
        val warnings = here?.let { ask("$WEATHER_API/warnings?$it") }
        val now = System.currentTimeMillis()
        val scene = Scene.of(environment.await(), doing.await(), forecast?.await(), warnings?.await(), now)
        if (isStill(before, http)) _photos.update { it.copy(scene = scene, sceneAt = now) }
    }

    /**
     * Another takes the place of one that wouldn't come, or that came and can't be drawn.
     *
     * @param status what the boat answered, or none when nothing came.
     */
    suspend fun failed(photo: Photo, status: Int?) = withContext(line) {
        _photos.update { it.copy(photos = it.photos.failed(photo.id, status, System.currentTimeMillis())) }
        // Which ones the boat has kept is worth asking again.
        arePhotosCurrent = false
        loadPhotos()
    }

    /** The server lists the web UI even while it is off, so only its own address can tell. */
    private suspend fun findSettings(http: Http) {
        // The settings are listed without it too.
        val version = try { http.ask("/signalk")["server"]["version"].string } catch (_: IOException) { null }
        val hasWebUI = try {
            http.ask(BoatApp.WEB_UI)
            true
        } catch (_: ServerError) {
            false
        } catch (_: IOException) {
            return
        }
        _home.update { it.copy(hasWebUI = hasWebUI, serverVersion = version) }
    }

    /**
     * What the boat arranged for everyone when it was last read, which can be nothing.
     *
     * @property isCurrent whether no read of it has failed since, so nothing newer is known to be there.
     */
    private data class Kept(val value: JsonElement?, val isCurrent: Boolean = true)

    private var boatHome: Kept? = null

    private suspend fun arrangement(http: Http, whose: String): JsonElement? {
        // Anything else says nothing of what is saved, and would read as nothing.
        val answer = http.ask(arrangementOf(whose)) as? JsonObject ?: throw notSignalK()
        return answer["home"]
    }

    private fun arrangementOf(whose: String) = "/signalk/v1/applicationData/$whose/signalk-ui/1.0.0"

    /** Reads Home again. */
    suspend fun reloadHome() = withContext(line) {
        val url = state.value.url ?: return@withContext
        // It ends with the connection, so what the last person could see doesn't come after they signed out.
        listening?.launch {
            val http = http(url)
            val current = homeReads
            try {
                loadHome(http, http.loginStatus())
            } catch (error: IOException) {
                // A newer read knows better.
                if (current == homeReads) _home.update { it.failed(wordsFor(error)) }
            }
        }?.join()
    }

    // What Signal K itself needs

    /**
     * Plugins say how they are only on a stream of its own kind, which also has the server's statistics several times a minute.
     * So it is open only while someone can see what it says, and never wakes a phone that waits for alarms.
     */
    private suspend fun followHousekeeping(http: Http) =
        _housekeeping.subscriptionCount.map { it > 0 }.distinctUntilChanged().collectLatest { isRead ->
            while (isRead) {
                try {
                    hearHousekeeping(http)
                } catch (_: IOException) {
                    // It is tried again soon, and the boat's own connection says whether Signal K is there.
                } finally {
                    // Nobody says how many there are now.
                    connectionsNow.update { it.copy(rates = emptyMap()) }
                }
                delay(RETRY_MS.milliseconds)
            }
        }

    private suspend fun hearHousekeeping(http: Http) = coroutineScope {
        val opened = withTimeoutOrNull(ATTEMPT_LIMIT_MS) { http.stream("subscribe=none&sendCachedValues=false&serverevents=all") } ?: return@coroutineScope
        opened.use { stream ->
            // Much can have been installed since it was last read.
            areListsCurrent = false
            isStoreCurrent = false
            listsProblem = null
            storeProblem = null
            keepHouse { it.resume(now()) }
            var listing = launch { readLists(http) }
            var storing = launch { readStore(http) }
            launch { readDismissed(http) }
            launch {
                var looks = 0
                while (true) {
                    delay(LOOK_MS.milliseconds)
                    looks++
                    keepHouse { it }
                    val state = _housekeeping.value.housekeeping
                    // The next time it happens, nobody has tried to dismiss it yet.
                    val ids = state.notices.mapTo(mutableSetOf()) { it.id }
                    if (_housekeeping.value.undismissed.keys.any { it !in ids }) _housekeeping.update { it.copy(undismissed = it.undismissed.filterKeys(ids::contains)) }
                    if (listsProblem != null && !listing.isActive) listing = launch { readLists(http) }
                    // An event that was missed would leave a change on its way forever. A restart reads for itself, and this
                    // would make its answer an old one.
                    val isRestarting = _housekeeping.value.restart == Restart.Asking
                    if ((state.isChanging || !isStoreCurrent) && !storing.isActive && !isRestarting) storing = launch { readStore(http) }
                    // The server doesn't tell anyone that another admin dismissed one.
                    if (state.hasFailures && looks % LOOKS_PER_REREAD == 0) launch { readDismissed(http) }
                    forgetWhatIsOver(http)
                }
            }
            for (message in stream.messages) {
                if (message["type"].string == "PLUGINS_CHANGED") launch { readLists(http) }
                else if (message["type"].string == "SERVERSTATISTICS") connectionsNow.update { it.hear(message["data"]) }
                else {
                    if (message["type"].string == "APP_STORE_CHANGED") storeEvents++
                    keepHouse { it.hear(message) }
                    pluginsNow.update { it.copy(plugins = it.plugins.hear(message)) }
                }
            }
            coroutineContext[Job]?.children?.forEach { it.cancel() }
        }
    }

    /** Every change is also a look at which plugins fail, and at least one comes every [LOOK_MS]. */
    private fun keepHouse(change: (Housekeeping) -> Housekeeping) = _housekeeping.update { it.copy(housekeeping = change(it.housekeeping).look(now())) }

    /** It only goes forward, whatever someone does to the phone's clock. */
    /** How long the machine has run, in milliseconds, where that is what its clock counts. A test sets it. */
    internal var uptime: () -> Long = { System.nanoTime() / 1_000_000 }
    internal fun now() = uptime()

    /** Counts the times each list was asked for, since only the last answer is current. */
    private var listReads = 0
    private var storeReads = 0
    /** What the server said about its store on its own, which can overtake an answer. */
    private var storeEvents = 0
    /** Whether what is installed has been read since the connection opened, and since the server last said it changed. */
    private var areListsCurrent = false
    /** Whether the store has been read since the connection opened, with nothing newer said meanwhile. */
    private var isStoreCurrent = false
    private var listsProblem: String? = null
    private var storeProblem: String? = null

    /** Reads what is installed and what is in the store. */
    private suspend fun readHousekeeping(http: Http): Unit = coroutineScope {
        launch { readLists(http) }
        launch { readStore(http) }
    }

    /** Reads which plugins and web apps are installed. */
    internal suspend fun readLists(http: Http) {
        val read = ++listReads
        val before = era
        areListsCurrent = false
        // Something else can answer in the server's place, such as a proxy with a page about an error.
        suspend fun list(path: String) = http.ask(path) as? JsonArray ?: throw IOException(UNREACHABLE)
        val (lists, problem) = try {
            coroutineScope { listOf(async { list("/skServer/plugins") }, async { list("/skServer/webapps") }).awaitAll() } to null
        } catch (error: IOException) {
            null to wordsFor(error)
        }
        if (read != listReads || !isStill(before, http)) return
        if (lists != null) {
            keepHouse { it.withPlugins(lists[0]).withWebapps(lists[1]) }
            pluginsNow.update { it.copy(plugins = it.plugins.withLists(lists[0], lists[1])) }
            areListsCurrent = true
        }
        pluginsNow.update { it.copy(error = problem) }
        listsProblem = problem
        sayWhatIsWrong()
    }

    /**
     * Reads what the store has, and gives why it couldn't when this is still the latest read.
     *
     * @param onAnswer is handed what this read was answered with, or nothing by a server with its store turned off. It isn't
     * called when another read overtook this one: that one is newer, and this one says nothing.
     */
    internal suspend fun readStore(http: Http, onAnswer: (JsonElement?) -> Unit = {}): IOException? {
        val read = ++storeReads
        val heard = storeEvents
        val before = era
        var store: JsonElement? = null
        var problem: IOException? = null
        try {
            store = http.ask("/skServer/appstore/available/").also { if (it["installing"] !is JsonArray) throw IOException(UNREACHABLE) }
        } catch (error: IOException) {
            problem = error
        }
        if (read != storeReads || !isStill(before, http)) return null
        // An answer that an event overtook can be older than the event, so it is asked for again at the next look.
        isStoreCurrent = problem == null && heard == storeEvents
        val answer = store
        if ((problem as? ServerError)?.status == 404) {
            // One with its store turned off has nothing to say, and what it said before no longer counts.
            isStoreCurrent = true
            problem = null
            store = NO_STORE
        }
        if (problem == null) onAnswer(answer)
        if (isStoreCurrent || problem != null) keepHouse { it.withStore(store) }
        if (isStoreCurrent) store?.let { read -> pluginsNow.update { it.copy(plugins = it.plugins.withStore(read)) } }
        storeProblem = problem?.let(::wordsFor)
        sayWhatIsWrong()
        return problem
    }

    private fun sayWhatIsWrong() = _housekeeping.update { it.copy(error = listsProblem ?: storeProblem) }

    /** Asks again what is installed, such as after it couldn't be read. */
    suspend fun reloadHousekeeping() = withContext(line) {
        val url = state.value.url ?: return@withContext
        listening?.launch { readHousekeeping(http(url)) }?.join()
    }

    /** Counts the times the dismissals were asked for or changed, since only the last answer is current. */
    private var dismissalReads = 0

    /** On the server they count for every admin on every device. With security off it keeps nothing for apps, so this phone does. */
    private suspend fun readDismissed(http: Http) {
        if (state.value.access?.isOpen == true) return keepHouse { it.withDismissed(saved.value.dismissed) }
        val read = ++dismissalReads
        val before = era
        val names = try {
            http.ask(DISMISSED).fields.keys
        } catch (_: IOException) {
            // One that was dismissed is better shown again than one that wasn't left out.
            _housekeeping.value.housekeeping.dismissed.orEmpty()
        }
        if (read == dismissalReads && isStill(before, http)) keepHouse { it.withDismissed(names) }
    }

    /** Takes a problem out of sight, for every admin on every device. */
    suspend fun dismiss(notice: Notice) {
        // It goes on when whoever dismissed it has left the page.
        scope.async(line) {
            fun say(why: String?) = _housekeeping.update { it.copy(undismissed = if (why == null) it.undismissed - notice.id else it.undismissed + (notice.id to why)) }
            say(null)
            val before = era
            try {
                saveDismissed(reachable(), setOf(notice.id), isDismissed = true)
            } catch (error: IOException) {
                // Its row was gone until now, so nothing on the page can say why it came back.
                if (era == before) say(wordsFor(error))
                throw error
            }
        }.await()
    }

    private suspend fun saveDismissed(http: Http, names: Set<String>, isDismissed: Boolean) {
        val before = era
        fun show(isDismissed: Boolean) = keepHouse { names.fold(it) { house, name -> house.dismissing(name, isDismissed) } }
        dismissalReads++
        show(isDismissed)
        if (state.value.access?.isOpen == true) return save { it.copy(dismissed = if (isDismissed) it.dismissed + names else it.dismissed - names) }
        val patch = names.flatMap { name ->
            val path = "/" + name.replace("~", "~0").replace("/", "~1")
            val add = JsonObject(mapOf("op" to JsonPrimitive("add"), "path" to JsonPrimitive(path), "value" to JsonObject(mapOf("at" to JsonPrimitive(Instant.now().toString())))))
            // Removing one that another admin's screen has just removed fails the whole patch, so it is put there first.
            if (isDismissed) listOf(add) else listOf(add, JsonObject(mapOf("op" to JsonPrimitive("remove"), "path" to JsonPrimitive(path))))
        }
        try {
            http.ask(DISMISSED, JsonArray(patch))
        } catch (error: IOException) {
            if (isStill(before, http)) show(!isDismissed)
            throw error
        }
        if (isStill(before, http)) readDismissed(http)
    }

    /** So that a problem that comes back is news again. */
    private suspend fun forgetWhatIsOver(http: Http) {
        // A plugin missing from an old list, or from one that couldn't be read, hasn't been uninstalled.
        if (!areListsCurrent || !isStoreCurrent || _housekeeping.value.error != null) return
        val over = _housekeeping.value.housekeeping.over(now()).ifEmpty { return }
        try {
            saveDismissed(http, over, isDismissed = false)
        } catch (_: IOException) {
            // Nobody asked for this, and it is tried again at the next look.
        }
    }

    // Restarting Signal K

    private var waitingForReturn: Job? = null

    /** Asks Signal K to restart, and says how that goes until it is back. */
    suspend fun restartServer() {
        // It goes on when whoever asked has left the page.
        scope.async(line) {
            if (_housekeeping.value.restart in listOf(Restart.Asking, Restart.Waiting, Restart.Slow)) return@async
            fun say(restart: Restart?) = _housekeeping.update { it.copy(restart = restart) }
            val stream = stream
            // It is back already when it has connected again since.
            fun isGone() = this@Session.stream !== stream
            var isSent = false
            say(Restart.Asking)
            val problem = try {
                // Someone else can have begun an install since the store was last read, and news of it is lost with the connection.
                val isWaiting = _housekeeping.value.waitingForRestart != null
                isStoreCurrent = false
                storeProblem = null
                // Something can change while it answers.
                for (attempt in 1..3) {
                    readStore(reachable())
                    if (_housekeeping.value.restart != Restart.Asking) return@async
                    if (isStoreCurrent || storeProblem != null) break
                }
                // Without an answer, that install could be under way.
                if (!isStoreCurrent) return@async say(Restart.Failed(storeProblem ?: "It didn’t answer."))
                val now = _housekeeping.value
                if (now.housekeeping.isChanging || installsNow.value.isNotEmpty() || (isWaiting && now.waitingForRestart == null)) return@async say(null)
                val boat = reachable()
                isSent = true
                withTimeoutOrNull(RESTART_LIMIT_MS.milliseconds) { boat.ask("/skServer/restart", method = "PUT") } ?: throw IOException()
                null
            } catch (error: IOException) {
                when {
                    error is ServerError && error.status == 401 -> Restart.Refused
                    error is ServerError -> Restart.Failed(error.message!!)
                    // Losing the connection is what a restart looks like, whether or not the answer got here first.
                    isSent && isGone() && stream != null -> null
                    else -> Restart.Failed("It didn’t answer.")
                }
            }
            if (_housekeeping.value.restart != Restart.Asking) return@async
            say(problem ?: Restart.Waiting)
            if (problem != null) return@async
            waitingForReturn = scope.launch(line) {
                delay(SLOW_MS.milliseconds)
                _housekeeping.update { if (it.restart == Restart.Waiting) it.copy(restart = Restart.Slow) else it }
            }
        }.await()
    }

    /** Someone has read how the restart is going. */
    fun forgetRestart() = _housekeeping.update { it.copy(restart = null) }

    /** Being connected again ends the wait, also when someone restarted it by hand. */
    private fun hasRestarted() {
        if (_housekeeping.value.restart == null) return
        waitingForReturn?.cancel()
        _housekeeping.update {
            val isUnderWay = it.restart == Restart.Asking || it.restart == Restart.Waiting || it.restart == Restart.Slow
            it.copy(housekeeping = if (isUnderWay) it.housekeeping.restarted() else it.housekeeping, restart = null)
        }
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
    @Volatile internal var era = 0
        private set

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
        _doing.value = null
        _unitDefinitions.value = null
        unitReads++
        sampleReads++
        _units.value = UnitsState()
        _home.value = HomeState()
        _photos.value = PhotosState()
        arePhotosCurrent = false
        boatHome = null
        homeReads++
        waitingForReturn?.cancel()
        dismissalReads++
        _housekeeping.value = HousekeepingState()
        pluginsNow.value = PluginsState()
        catalogNow.value = CatalogState()
        installHolders.clear()
        installsNow.value = emptySet()
        connectionReads++
        sourceNameReads++
        connectionsNow.value = ConnectionsState()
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
            val client = clients.of(url, this.saved.value.certificates[url])
            val isPhoto = request.url.encodedPath.startsWith("${Photo.LIST}/")
            (if (isPhoto) client.newBuilder().readTimeout(PHOTO_LIMIT_S, TimeUnit.SECONDS).build() else client).newCall(signed).execute()
        }.build()
    }

    private fun subscribe(stream: Stream, vararg paths: String) = stream.send(
        request("vessels.self", "subscribe", *paths.map { JsonObject(mapOf("path" to JsonPrimitive(it), "policy" to JsonPrimitive("instant"))) }.toTypedArray()),
    )

    private fun request(context: String, what: String, vararg entries: JsonElement) =
        JsonObject(mapOf("context" to JsonPrimitive(context), what to JsonArray(entries.toList())))

    companion object {
        private const val NOT_LOADED = "Home hasn’t loaded yet."
        private const val READ_SCENE_EVERY_MS = 10 * 60_000L
        /** The weather is a nicety, and no photo shows before it is asked for. */
        private const val SCENE_LIMIT_MS = 10_000L
        /** The boat fetches a photo it doesn't have yet, and gives Pexels a minute, after another that can take as long. */
        private const val PHOTO_LIMIT_S = 130L
        private const val WEATHER_API = "/signalk/v2/api/weather"
        private const val SELF_API = "/signalk/v1/api/vessels/self"
        private const val NOTIFICATIONS = "notifications.*"
        private const val REQUESTS = "/skServer/security/access/requests"
        private const val ANNOUNCED_EARLY_MS = 1000L
        /** The server drops a request after an hour, and doesn't say so. */
        private const val REREAD_REQUESTS_MS = 5 * 60_000L
        private val NO_STORE = JsonObject(mapOf("installing" to JsonArray(emptyList()), "storeAvailable" to JsonPrimitive(false)))
        internal const val UNREACHABLE = "Can’t reach Signal K."
        internal const val RETRY_MS = 2000L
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
        /** The name is from 0.1.0 of the web UI, so it stays. */
        private const val DISMISSED = "/signalk/v1/applicationData/global/signalk-ui-failing-addons/1.0.0"
        /** How often to look at the clock while plugins say the same thing. */
        private const val LOOK_MS = 5000L
        private const val LOOKS_PER_REREAD = 12
        private const val RESTART_LIMIT_MS = 10_000L
        private const val SLOW_MS = 90_000L
        private const val ALL_HEARD = "all-notifications"

        private fun wordsFor(error: IOException) = if (error is ServerError) error.message!! else UNREACHABLE
    }
}
