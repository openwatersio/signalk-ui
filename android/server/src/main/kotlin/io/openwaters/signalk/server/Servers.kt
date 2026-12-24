package io.openwaters.signalk.server

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.UUID

/** Where the device keeps its servers. */
interface ServerStore {
    /** Nothing on a new install, where none were ever saved. */
    fun load(): List<SavedServer>?
    fun save(servers: List<SavedServer>)
    /** The server that was open last. */
    var openId: String?
}

/**
 * The boats this device knows, and the one that is open. All stay connected, except the demo, which nobody waits to hear
 * from: it connects while it's open, and opens only when someone chooses it.
 */
class Servers(private val store: ServerStore, private val clients: Clients, private val scope: CoroutineScope) {
    private val _all: MutableStateFlow<List<Session>> = MutableStateFlow((store.load() ?: listOf(SavedServer.demo()).also(store::save)).map(::session))
    val all: StateFlow<List<Session>> = _all.asStateFlow()
    private val _open = MutableStateFlow(_all.value.find { it.id == store.openId } ?: ownBoat())
    val open: StateFlow<Session?> = _open.asStateFlow()

    private fun ownBoat() = _all.value.find { !it.saved.value.isDemo }

    /** Whether every server stays connected. */
    var isRunning = false
        set(value) {
            field = value
            for (session in _all.value) if (value && (!session.saved.value.isDemo || session == _open.value)) session.start() else session.stop()
        }

    /** For when the device leaves a network, since another boat can have the same address on the next. Nothing more is sent. */
    fun leave() {
        clients.drop()
        _all.value.forEach { it.leave() }
    }

    fun reconnect() = _all.value.forEach { it.reconnect() }

    private fun session(saved: SavedServer): Session = Session(saved, clients, scope, onSave = ::save)

    @Synchronized private fun save(): Unit = store.save(_all.value.map { it.saved.value })

    /**
     * Looks for any boat, which can be a new one. Another boat's certificate says nothing about it, except where it's the
     * very same one at the same address.
     *
     * @param trusted the certificate someone just agreed to, by address.
     */
    suspend fun reach(urls: List<String>, trusted: Map<String, String> = emptyMap()): Reached {
        val reached = clients.reach(urls, trusted)
        val isKnown = reached is Reached.NewCertificate && _all.value.any { it.saved.value.certificates[reached.url] == reached.sha256 }
        return if (isKnown) reach(urls, trusted + (reached.url to reached.sha256)) else reached
    }

    /** The boat in the list that is the one that answered. */
    fun known(boat: Reached.Boat) = _all.value.find {
        val saved = it.saved.value
        // A boat of someone's own can have the demo's ID, and its alarms matter.
        saved.self == boat.self && (!saved.isDemo || boat.url in saved.addresses)
    }

    /**
     * Adds the boat that answered and opens it. A boat already in the list gets the address, and isn't listed twice.
     *
     * @return nothing, with nothing saved, when a boat would lose https at that host.
     */
    fun add(boat: Reached.Boat, name: String): Session? {
        val known = known(boat)
        if (known?.saved?.value?.losesHttps(boat.url) == true) return null
        val session = known ?: session(
            SavedServer(UUID.randomUUID().toString(), name, boat.self, listOf(boat.url), certificates = listOfNotNull(boat.certificate?.let { boat.url to it }).toMap()),
        )
        if (known == null) {
            _all.value += session
            save()
            if (isRunning) session.start()
        } else {
            known.addAddress(boat.url, boat.certificate)
        }
        open(session)
        return session
    }

    fun open(session: Session) {
        _open.value?.let { if (it != session && it.saved.value.isDemo) it.stop() }
        _open.value = session
        store.openId = session.id
        if (isRunning) session.start()
    }

    fun remove(session: Session) {
        session.stop()
        _all.value -= session
        save()
        if (_open.value == session) {
            _open.value = ownBoat()
            store.openId = _open.value?.id
        }
    }
}
