package io.openwaters.signalk.server

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import java.util.UUID

/** Where the device keeps its servers. */
interface ServerStore {
    fun load(): List<SavedServer>
    fun save(servers: List<SavedServer>)
    /** The server that was open last. */
    var openId: String?
}

/** The boats this device knows, and the one that is open. */
class Servers(private val store: ServerStore, private val clients: Clients, private val scope: CoroutineScope) {
    private val _all: MutableStateFlow<List<Session>> = MutableStateFlow(store.load().map(::session))
    val all: StateFlow<List<Session>> = _all.asStateFlow()
    private val _open = MutableStateFlow(_all.value.find { it.id == store.openId } ?: _all.value.firstOrNull())
    val open: StateFlow<Session?> = _open.asStateFlow()

    /** Whether every server stays connected. */
    var isRunning = false
        set(value) {
            field = value
            for (session in _all.value) if (value) session.start() else session.stop()
        }

    /** For when the device leaves a network, since another boat can have the same address on the next. Nothing more is sent. */
    fun leave() {
        clients.drop()
        _all.value.forEach { it.leave() }
    }

    fun reconnect() = _all.value.forEach { it.reconnect() }

    private fun session(saved: SavedServer): Session = Session(saved, clients, scope, onSave = ::save)

    @Synchronized private fun save(): Unit = store.save(_all.value.map { it.saved.value })

    suspend fun reach(urls: List<String>, certificates: Map<String, String>) = clients.reach(urls, certificates)

    /** The boat in the list that is the one that answered. */
    fun known(boat: Reached.Boat) = _all.value.find { it.saved.value.self == boat.self }

    /**
     * Adds the boat that answered and opens it. A boat already in the list gets the address, and isn't listed twice.
     *
     * @return nothing, with nothing saved, when a boat would lose https at that host.
     */
    fun add(boat: Reached.Boat, name: String, certificate: String?): Session? {
        val known = known(boat)
        if (known?.saved?.value?.losesHttps(boat.url) == true) return null
        val session = known ?: session(
            SavedServer(UUID.randomUUID().toString(), name, boat.self, listOf(boat.url), certificates = listOfNotNull(certificate?.let { boat.url to it }).toMap()),
        )
        if (known == null) {
            _all.value += session
            save()
            if (isRunning) session.start()
        } else {
            known.addAddress(boat.url, certificate)
        }
        open(session)
        return session
    }

    /** Certificates already trusted, by address. */
    val certificates get() = _all.value.flatMap { it.saved.value.certificates.entries }.associate { it.key to it.value }

    fun open(session: Session) {
        _open.value = session
        store.openId = session.id
    }

    fun remove(session: Session) {
        session.stop()
        _all.value -= session
        save()
        if (_open.value == session) {
            _open.value = _all.value.firstOrNull()
            store.openId = _open.value?.id
        }
    }
}
