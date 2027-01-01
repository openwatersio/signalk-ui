package io.openwaters.signalk.server

import io.openwaters.signalk.core.healthOf
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import kotlin.time.Duration.Companion.seconds

private const val LIST = "/skServer/providers"
private const val NAMES = "/skServer/sourceAliases"

class ConnectionsTest {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val store = object : ServerStore {
        override fun load() = emptyList<SavedServer>()
        override fun save(servers: List<SavedServer>) = Unit
        override var openId: String? = null
    }
    private val servers = Servers(store, Clients(), scope).apply { isRunning = true }
    private val boat = FakeBoat("urn:mrn:imo:mmsi:230099999")
    private val gps = """{"id":"gps","type":"NMEA0183","enabled":true,"options":{"type":"udp","port":"10110"}}"""

    @After fun close() {
        scope.cancel()
        boat.close()
    }

    private suspend fun signedIn(): Session {
        val session = servers.add(servers.reach(listOf(boat.url)) as Reached.Boat, "boat")!!
        withTimeout(20.seconds) { session.state.first { it.connection == Connection.LOCKED } }
        session.signIn(session.state.value.url!!, "skipper", "right")
        withTimeout(20.seconds) { session.state.first { it.connection == Connection.OPEN } }
        return session
    }

    private fun answer(path: String, body: String, status: Int = 200) { boat.instead[path] = { boat.json(body, status) } }
    private fun Session.shown() = connections.value.list?.map { it.id to it.isEnabled }

    @Test fun enablesAConnectionAsItIsByNow() = runBlocking<Unit> {
        answer(LIST, "[$gps]")
        val session = signedIn()
        session.loadConnections()
        assertEquals(listOf("gps" to true), session.shown())
        // Someone else changes its port, which disabling it leaves alone.
        answer(LIST, "[${gps.replace("10110", "10111")}]")
        launch { session.setEnabled("gps", false) }.join()
        val (sent, body) = boat.answers.single().split("/gps ")
        assertEquals("PUT $LIST", sent)
        val expected = """{"id":"gps","type":"NMEA0183","enabled":false,"options":{"type":"udp","port":"10111"},"originalId":"gps"}"""
        assertEquals(Json.parseToJsonElement(expected), Json.parseToJsonElement(body))
    }

    @Test fun aChangeShowsWhenTheListCannotBeReadAgain() = runBlocking<Unit> {
        val session = signedIn()
        var reads = 0
        boat.instead[LIST] = { if (++reads < 3) boat.json("[$gps]") else boat.json("""{"message":"Disk full"}""", 500) }
        session.loadConnections()
        session.setEnabled("gps", false)
        assertEquals(listOf("gps" to false), session.shown())
        session.removeConnection("gps")
        assertEquals("DELETE $LIST/gps", boat.answers.last())
        assertEquals(emptyList<Any>(), session.shown())
    }

    @Test fun nothingIsSavedOverOneThatIsGoneOrSetUpByHand() = runBlocking<Unit> {
        answer(LIST, """[{"id":"by hand","editable":false}]""")
        val session = signedIn()
        session.loadConnections()
        for (id in listOf("gps", "by hand")) {
            assertEquals("The connection has changed.", runCatching { session.setEnabled(id, false) }.exceptionOrNull()?.message)
        }
        assertEquals(emptyList<String>(), boat.answers)
    }

    @Test fun aSaveThatFailsSaysWhyAndLeavesItAsItWas() = runBlocking<Unit> {
        answer(LIST, "[$gps]")
        answer("$LIST/gps", """{"message":"Disk full"}""", 500)
        val session = signedIn()
        session.loadConnections()
        assertEquals("Disk full", runCatching { session.setEnabled("gps", false) }.exceptionOrNull()?.message)
        assertEquals("Disk full", runCatching { session.removeConnection("gps") }.exceptionOrNull()?.message)
        assertEquals(listOf("gps" to true), session.shown())
    }

    @Test fun aListThatCannotBeReadSaysWhyAndTheLastOneStays() = runBlocking<Unit> {
        answer(LIST, "\"<html>\"")
        val session = signedIn()
        session.loadConnections()
        assertNull(session.connections.value.list)
        assertEquals("Signal K answered with something else.", session.connections.value.error)
        answer(LIST, "[$gps]")
        session.loadConnections()
        assertNull(session.connections.value.error)
        answer(LIST, """{"message":"Disk full"}""", 500)
        session.loadConnections()
        assertEquals(listOf("gps" to true), session.shown())
        session.signOut()
        assertEquals(ConnectionsState(), session.connections.value)
        assertTrue(runCatching { session.setEnabled("gps", false) }.exceptionOrNull() is IOException)
    }

    @Test fun saysHowAConnectionIsDoingWhileSomeoneLooks() = runBlocking<Unit> {
        answer(LIST, "[$gps]")
        boat.events += """{"type":"PROVIDERSTATUS","data":[{"id":"gps","statusType":"provider","type":"status","message":"Listening"}]}"""
        boat.events += """{"type":"SERVERSTATISTICS","data":{"deltaRate":3,"providerStatistics":{"gps":{"deltaRate":0,"writeRate":0}}}}"""
        val session = signedIn()
        session.loadConnections()
        val looking = launch { session.housekeeping.collect {} }
        val rates = withTimeout(20.seconds) { session.connections.first { it.rates.isNotEmpty() } }.rates
        val health = session.housekeeping.value.housekeeping.healthOf(session.connections.value.list!!.single(), rates["gps"])
        assertEquals("No data coming in · Listening", health.text)
        assertTrue(health.isProblem)
        looking.cancel()
        // Hours later it can be another number, and nobody was there to hear it.
        withTimeout(20.seconds) { session.connections.first { it.rates.isEmpty() } }
    }

    @Test fun namesADeviceAndKeepsTheOtherNames() = runBlocking<Unit> {
        answer(LIST, "[$gps]")
        answer("/signalk/v1/api/sources", """{"gps":{"GP":{"talker":"GP"}}}""")
        var names = """{"can0.9":"Mast"}"""
        boat.instead[NAMES] = { boat.json(names) }
        val session = signedIn()
        session.loadConnections()
        assertEquals("GPS", session.connections.value.sources.titleOf("gps.GP"))
        // Someone else names one meanwhile.
        names = """{"can0.9":"Bow"}"""
        session.nameSource("gps.GP", " Stern ")
        assertEquals(mapOf("can0.9" to "Bow", "gps.GP" to "Stern"), session.connections.value.sources.names)
        session.nameSource("can0.9", " ")
        assertEquals(emptyMap<String, String>(), session.connections.value.sources.names)
        answer(NAMES, "\"<html>\"")
        assertEquals("Signal K answered with something else.", runCatching { session.nameSource("gps.GP", "Stern") }.exceptionOrNull()?.message)
        assertFalse(session.connections.value.sources.names.containsKey("gps.GP"))
    }
}
