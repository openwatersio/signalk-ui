package io.openwaters.signalk.server

import io.openwaters.signalk.core.Address
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.tls.HeldCertificate
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds

class ServersTest {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val closing = mutableListOf<AutoCloseable>()
    private val store = object : ServerStore {
        var kept = emptyList<SavedServer>()
        override fun load() = kept
        override fun save(servers: List<SavedServer>) { kept = servers }
        override var openId: String? = null
    }
    private val servers by lazy { Servers(store, Clients(), scope).apply { isRunning = true } }

    @After fun close() {
        scope.cancel()
        closing.forEach { it.close() }
    }

    private fun boat(self: String = AURORA, certificate: HeldCertificate? = null, port: Int = 0, isLocked: Boolean = true) =
        FakeBoat(self, certificate, port, isLocked).also(closing::add)

    private suspend fun add(url: String) = servers.add(servers.reach(listOf(url), emptyMap()) as Reached.Boat, "boat", null)!!
    private suspend fun Session.until(condition: (SessionState) -> Boolean) = withTimeout(20.seconds) { state.first(condition) }
    private suspend fun until(condition: () -> Boolean) = withTimeout(20.seconds) { while (!condition()) delay(20.milliseconds) }
    private suspend fun Session.signedIn() = also {
        until { it.connection == Connection.LOCKED }
        signIn("skipper", "right")
        until { it.connection == Connection.OPEN }
    }

    @Test fun signsInAndReadsTheBoat() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url)
        session.until { it.connection == Connection.LOCKED }
        assertEquals(emptyList<String>(), boat.secrets.toList())

        val refusal = runCatching { session.signIn("skipper", "wrong") }.exceptionOrNull()
        assertEquals("Invalid username/password", refusal?.message)

        session.signIn("skipper", "right")
        assertEquals("night", session.until { it.conditions?.mode != null }.conditions?.mode.let { (it as kotlinx.serialization.json.JsonPrimitive).content })
        withTimeout(5.seconds) { session.saved.first { it.name == "Aurora" } }
        val home = withTimeout(5.seconds) { session.home.first { !it.isLoading } }
        assertEquals(listOf("Dock", "Kip"), home.installed.map { it.name })
        assertEquals(listOf("kip"), home.shown.map { it.id })
        assertEquals("good", store.kept.single().token)
        assertFalse("good" in store.kept.single().json.toString() + store.kept.single())
    }

    /** Two boats often share an address on different networks. One boat's sign-in must not go to the other. */
    @Test fun keepsTheSignInFromAnotherBoat() = runBlocking<Unit> {
        val aurora = boat()
        val session = add(aurora.url).signedIn()
        aurora.close()
        session.until { it.connection == Connection.LOST }
        val other = boat("urn:mrn:signalk:uuid:other", port = aurora.port)
        assertEquals(Trouble.AnotherBoat, session.until { it.trouble != null }.trouble)
        assertTrue(runCatching { session.signIn("skipper", "right") }.isFailure)
        assertEquals(emptyList<String>(), other.secrets.toList())
        assertEquals("good", session.saved.value.token)

        val away = boat()
        session.addAddress(away.url, null)
        session.until { it.connection == Connection.LOCKED }
        assertEquals(away.url, session.state.value.url)
    }

    @Test fun findsTheBoatAgainOnAnotherNetwork() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        val before = boat.socket
        servers.leave()
        assertNull(session.state.value.url)
        servers.reconnect()
        until { boat.socket !== before }
        assertEquals(boat.url, session.until { it.url != null }.url)
    }

    @Test fun refusesAnotherCertificate() = runBlocking<Unit> {
        val first = boat(certificate = HeldCertificate.Builder().build())
        val reached = servers.reach(listOf(first.url), emptyMap()) as Reached.NewCertificate
        val found = servers.reach(listOf(first.url), mapOf(first.url to reached.sha256)) as Reached.Boat
        val session = servers.add(found, "boat", reached.sha256)!!.signedIn()
        first.close()
        val second = boat(certificate = HeldCertificate.Builder().build(), port = first.port)
        val trouble = session.until { it.trouble != null }.trouble as Trouble.Certificate
        assertTrue(trouble.isChanged)
        assertEquals(emptyList<String>(), second.secrets.toList())
        session.trust(trouble)
        session.until { it.connection == Connection.OPEN }
    }

    /** Anyone can announce this boat's ID, so an address has to earn the sign-in. */
    @Test fun keepsTheSignInFromAnAddressNobodySignedInAt() = runBlocking<Unit> {
        val home = boat()
        val session = add(home.url).signedIn()
        val away = boat()
        assertEquals(session, add(away.url))
        val state = session.until { it.connection == Connection.LOCKED }
        assertEquals(away.url, state.url)
        assertFalse(state.wasSignedOut)
        assertEquals(emptyList<String>(), away.secrets.toList())
        assertEquals("good", session.saved.value.token)
        assertEquals(setOf(home.url), store.kept.single().signedInAt)

        session.signIn("skipper", "right")
        session.until { it.connection == Connection.OPEN }
        assertEquals(setOf(home.url, away.url), store.kept.single().signedInAt)
    }

    @Test fun httpsTakesThePlaceOfHttpAtItsHost() {
        val plain = "http://192.168.1.4:3000"
        val saved = SavedServer(
            "1", "boat", AURORA, listOf(plain, "http://aurora.local:3000"), token = "good", signedInAt = setOf(plain, "http://aurora.local:3000"),
            request = PendingRequest(plain, "/7", "client", "phone"),
        )
        val secure = saved.with("https://192.168.1.4:3443", "b")
        assertEquals(listOf("https://192.168.1.4:3443", "http://aurora.local:3000"), secure.addresses)
        assertEquals(mapOf("https://192.168.1.4:3443" to "b"), secure.certificates)
        assertEquals(setOf("http://aurora.local:3000"), secure.signedInAt)
        assertNull(secure.request)
        assertEquals(saved.request, saved.with("https://aurora.local:3443", null).request)

        assertTrue(secure.losesHttps(plain))
        assertFalse(secure.losesHttps("http://aurora.local:4000"))
        assertFalse(secure.losesHttps("https://192.168.1.4"))
    }

    @Test fun httpNeverTakesThePlaceOfHttps() = runBlocking<Unit> {
        val certificate = HeldCertificate.Builder().build()
        val secure = boat(certificate = certificate)
        val hash = certificate.certificate.sha256()
        val session = servers.add(Reached.Boat(secure.url, AURORA), "boat", hash)!!
        val before = session.saved.value
        assertNull(servers.add(Reached.Boat(boat().url, AURORA), "boat", null))
        assertEquals(before.addresses, session.saved.value.addresses)
        assertEquals(mapOf(secure.url to hash), store.kept.single().certificates)
    }

    @Test fun onlyTheAddressThatWasAskedCanLetItIn() = runBlocking<Unit> {
        val home = boat()
        val session = add(home.url)
        session.until { it.connection == Connection.LOCKED }
        session.askForAccess("Signal K on a phone")
        assertEquals(home.url, SavedServer.from(store.kept.single().json, null)?.request?.url)

        val away = boat()
        away.requestAnswer = """{"state":"COMPLETED","accessRequest":{"permission":"APPROVED","token":"theirs"}}"""
        add(away.url)
        session.until { it.url == away.url }
        delay(4.seconds)
        assertNull(session.saved.value.token)
        assertFalse(away.asked.any { "requests" in it })

        home.requestAnswer = """{"state":"COMPLETED","accessRequest":{"permission":"APPROVED","token":"good"}}"""
        away.close()
        servers.reconnect()
        session.until { it.connection == Connection.OPEN }
        assertEquals(setOf(home.url), session.saved.value.signedInAt)
    }

    @Test fun anAddressWhereAnAdminLetItInGetsTheSignIn() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url)
        session.until { it.connection == Connection.LOCKED }
        boat.requestAnswer = """{"state":"COMPLETED","accessRequest":{"permission":"APPROVED","token":"good"}}"""
        session.askForAccess("Signal K on a phone")
        session.until { it.connection == Connection.OPEN }
        assertEquals(setOf(boat.url), session.saved.value.signedInAt)
    }

    @Test fun neverFallsBackFromAChangedCertificate() = runBlocking<Unit> {
        val plain = boat()
        val changed = boat(certificate = HeldCertificate.Builder().build())
        val remembered = mapOf(changed.url to "another")
        assertTrue(servers.reach(listOf(plain.url, changed.url), remembered) is Reached.ChangedCertificate)

        val certificate = HeldCertificate.Builder().build()
        val other = boat(certificate = certificate)
        val both = remembered + (other.url to certificate.certificate.sha256())
        assertEquals(Reached.Boat(other.url, AURORA), servers.reach(listOf(plain.url, changed.url, other.url), both))
        // One that doesn't answer leaves only the plain one, as when a boat turns https off.
        assertEquals(Reached.Boat(plain.url, AURORA), servers.reach(listOf(plain.url, "https://127.0.0.1:1"), mapOf("https://127.0.0.1:1" to "x")))
    }

    @Test fun prefersTheAddressWithACertificate() = runBlocking<Unit> {
        val certificate = HeldCertificate.Builder().build()
        val plain = boat()
        val secure = boat(certificate = certificate)
        val reached = servers.reach(listOf(plain.url, secure.url), mapOf(secure.url to certificate.certificate.sha256()))
        assertEquals(Reached.Boat(secure.url, AURORA), reached)
    }

    @Test fun signingOutEndsTheSignInEverywhere() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        val told = async { withTimeout(5.seconds) { session.signOuts.first() } }
        delay(100.milliseconds)
        session.signOut()
        told.await()
        assertNull(session.saved.value.token)
        assertEquals(emptySet<String>(), session.saved.value.signedInAt)
    }

    @Test fun asksToSignInAgain() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        val told = async { withTimeout(20.seconds) { session.signOuts.first() } }
        delay(100.milliseconds)
        boat.token = "changed"
        boat.socket!!.close(1000, null)
        val state = session.until { it.connection == Connection.LOCKED }
        assertTrue(state.wasSignedOut)
        told.await()
        assertNull(session.saved.value.token)
        assertEquals(1, servers.all.value.size)
    }

    @Test fun waitsForAnAdmin() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url)
        session.until { it.connection == Connection.LOCKED }
        session.askForAccess("Signal K on a phone")
        boat.requestStatus = 404
        assertEquals(Refusal.LOST, session.until { it.refusal != null }.refusal)
        assertNull(session.saved.value.request)

        boat.requestStatus = 200
        session.askForAccess("Signal K on a phone")
        assertEquals("/signalk/v1/requests/7", store.kept.single().request?.href)
        boat.requestAnswer = """{"state":"COMPLETED","accessRequest":{"permission":"APPROVED","token":"good"}}"""
        session.until { it.connection == Connection.OPEN }
        assertEquals("Signal K on a phone", session.saved.value.user)
    }

    @Test fun followsDataOnlyWhileItIsRead() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        val session = add(boat.url)
        session.until { it.connection == Connection.OPEN }
        assertFalse(boat.sent.any { "\"*\"" in it })
        val reader = launch { session.data.collect {} }
        withTimeout(5.seconds) { session.data.first { it.data.items.isNotEmpty() } }
        boat.say("navigation.speedOverGround", "3")
        withTimeout(5.seconds) { session.data.first { it.data.items["navigation.speedOverGround"]?.text == "3 m/s" } }
        reader.cancel()
        until { boat.sent.indexOfLast { "notifications.*" in it } > boat.sent.indexOfFirst { "unsubscribe" in it }.coerceAtLeast(0) }
        assertTrue(boat.sent.any { "unsubscribe" in it })
    }

    @Test fun dropsWhatEndedWhileAway() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        val session = add(boat.url)
        session.until { it.connection == Connection.OPEN }
        until { boat.socket != null }
        boat.say("notifications.navigation.anchor", """{"state":"alarm","message":"Anchor dragging","method":["sound"]}""")
        assertEquals("Anchor dragging", session.until { it.notifications.ordered.isNotEmpty() }.notifications.mostUrgent?.title)
        boat.socket!!.close(1000, null)
        session.until { it.connection == Connection.LOST }
        session.until { it.connection == Connection.OPEN }
        // It may still be coming, so it stays until the server has had time to send it.
        assertEquals(1, session.state.value.notifications.ordered.size)
        session.until { it.notifications.ordered.isEmpty() }
    }

    @Test fun listsABoatOnce() = runBlocking<Unit> {
        val session = add(boat().url)
        val away = boat()
        assertEquals(session, add(away.url))
        assertEquals(2, session.saved.value.addresses.size)
        assertEquals(away.url, session.saved.value.addresses.first())
        assertEquals(store.kept, store.kept.map { SavedServer.from(it.json, it.token) })
    }

    @Test fun findsTheAddressThatAnswers() = runBlocking<Unit> {
        val boat = boat()
        val urls = (Address.of("127.0.0.1:${boat.port}") as Address.Candidates).urls
        assertEquals(Reached.Boat("http://127.0.0.1:${boat.port}", AURORA), servers.reach(listOf("http://127.0.0.1:1") + urls, emptyMap()))
        assertEquals(Reached.Nobody, servers.reach(listOf("http://127.0.0.1:1"), emptyMap()))
    }

    companion object {
        const val AURORA = "urn:mrn:signalk:uuid:aurora"
    }
}
