package io.openwaters.signalk.server

import io.openwaters.signalk.core.BoatConnection
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.healthOf
import io.openwaters.signalk.core.string
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import mockwebserver3.MockResponse
import okhttp3.Headers.Companion.headersOf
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
    private fun json(text: String) = Json.parseToJsonElement(text) as JsonObject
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

    @Test fun savesSettingsMadeOfWhatTheConnectionIsByNowUnderItsNewName() = runBlocking<Unit> {
        answer(LIST, "[$gps]")
        val session = signedIn()
        session.loadConnections()
        answer(LIST, "[${gps.replace("10110", "10111")}]")
        val seen = mutableListOf<BoatConnection>()
        val saved = session.saveConnection("gps") { now ->
            seen += now
            // The list can't be read again afterwards, so what was saved shows.
            answer(LIST, """{"message":"Disk full"}""", 500)
            json("""{"id":"mast","type":"NMEA0183","enabled":true,"logging":true,"options":{"type":"udp","port":2000},"originalId":"gps"}""")
        }
        assertEquals("mast", saved)
        assertEquals("10111", seen.single().fields["options"]["port"].string)
        val (sent, body) = boat.answers.single().split("/gps ")
        assertEquals("PUT $LIST", sent)
        assertEquals(json("""{"id":"mast","type":"NMEA0183","enabled":true,"logging":true,"options":{"type":"udp","port":2000},"originalId":"gps"}"""), json(body))
        assertEquals(json("""{"id":"mast","type":"NMEA0183","enabled":true,"logging":true,"options":{"type":"udp","port":2000}}"""), session.connections.value.list!!.single().fields)
    }

    @Test fun readsTheServersPlainText() = runBlocking<Unit> {
        answer(LIST, "[$gps]")
        val session = signedIn()
        boat.instead["$LIST/gps"] = { MockResponse(200, headersOf("Content-Type", "text/plain"), "Connection updated") }
        assertEquals("gps", session.saveConnection("gps") { it.saved })
        boat.instead["$LIST/gps"] = { MockResponse(401, headersOf("Content-Type", "text/html"), "Connection with ID 'mast' already exists") }
        assertEquals("Connection with ID 'mast' already exists", runCatching { session.saveConnection("gps") { it.saved } }.exceptionOrNull()?.message)
    }

    @Test fun onlySignalKsOwnAnswerIsASave() = runBlocking<Unit> {
        val session = signedIn()
        for ((type, page) in listOf("text/html" to "<html>Sign in</html>", "application/json" to "{}", "text/plain" to "")) {
            answer(LIST, "[$gps]")
            session.loadConnections()
            boat.instead["$LIST/gps"] = { MockResponse(200, headersOf("Content-Type", type), page) }
            val failure = runCatching {
                session.saveConnection("gps") { now ->
                    // The list can't be read again afterwards, so anything applied here would show.
                    answer(LIST, """{"message":"Disk full"}""", 500)
                    JsonObject(now.saved + json("""{"id":"mast"}"""))
                }
            }.exceptionOrNull()
            assertEquals(page, "Signal K answered with something else.", failure?.message)
            assertEquals(listOf("gps" to true), session.shown())
        }
    }

    @Test fun theSwitchAndRemovingCountOnlyOnSignalKsOwnAnswer() = runBlocking<Unit> {
        val session = signedIn()
        fun says(text: String, type: String = "text/plain") { boat.instead["$LIST/gps"] = { MockResponse(200, headersOf("Content-Type", type), text) } }
        val changes = listOf<Pair<String, suspend () -> Unit>>(
            "Connection updated" to { session.setEnabled("gps", false) }, "Connection deleted" to { session.removeConnection("gps") },
        )
        for ((done, change) in changes) {
            /** The list is read before the change and, for the switch, in it. It can't be read afterwards, so what is applied here shows. */
            suspend fun run(): String? {
                var reads = 0
                val most = if (done == "Connection updated") 2 else 1
                boat.instead[LIST] = { if (++reads <= most) boat.json("[$gps]") else boat.json("""{"message":"Disk full"}""", 500) }
                session.loadConnections()
                return runCatching { change() }.exceptionOrNull()?.message
            }
            for ((text, type) in listOf("<html>Sign in</html>" to "text/html", "Connection added" to "text/plain", changes.first { it.first != done }.first to "text/plain")) {
                says(text, type)
                assertEquals("$done: $text", "Signal K answered with something else.", run())
                assertEquals(listOf("gps" to true), session.shown())
            }
            says(done)
            assertNull(run())
            assertEquals(if (done == "Connection updated") listOf("gps" to false) else emptyList(), session.shown())
        }
    }

    @Test fun anAddCountsOnlyOnSignalKsOwnAnswer() = runBlocking<Unit> {
        val session = signedIn()
        val added = json("""{"id":"mast","type":"NMEA0183","enabled":true,"logging":false,"options":{"type":"udp","port":2000}}""")
        fun text(body: String, type: String = "text/plain", status: Int = 200) = MockResponse(status, headersOf("Content-Type", type), body)
        /** The list is read before the add and can't be read afterwards, so what is applied here shows. */
        suspend fun add(answer: MockResponse?): String? {
            boat.instead[LIST] = { boat.json("[$gps]") }
            session.loadConnections()
            val before = boat.answers.size
            var requests = 0
            // Without an answer of its own, the boat gives the real one.
            boat.instead[LIST] = { if (++requests == 1) (answer ?: text("Connection added")) else boat.json("""{"message":"Disk full"}""", 500) }
            return runCatching { session.addConnection(added) }.exceptionOrNull()?.message.also { assertEquals(before, boat.answers.size) }
        }
        for (answer in listOf(text("<html>Sign in</html>", "text/html"), text("Connection updated"), text(""), text("{}", "application/json"))) {
            assertEquals("Signal K answered with something else.", add(answer))
            assertEquals(listOf("gps" to true), session.shown())
        }
        assertEquals("Connection with ID 'mast' already exists", add(text("Connection with ID 'mast' already exists", "text/html", 401)))
        assertEquals(listOf("gps" to true), session.shown())
        assertNull(add(null))
        assertEquals(listOf("gps" to true, "mast" to true), session.shown())
        assertEquals(added, session.connections.value.list!!.last().fields)
    }

    @Test fun anAddSendsTheWholeConnectionAndReadsTheListAgain() = runBlocking<Unit> {
        val session = signedIn()
        val added = json("""{"id":"mast","type":"NMEA0183","enabled":true,"logging":false,"options":{"type":"udp","port":2000}}""")
        session.addConnection(added)
        val (method, path, body) = boat.answers.single().split(" ", limit = 3)
        assertEquals("POST" to LIST, method to path)
        assertEquals(added, json(body))
        assertEquals("It is read once more", 2, boat.asked.count { it == LIST })
    }

    @Test fun aSearchSaysWhatItFoundAndLosesWhatTheLastOneDid() = runBlocking<Unit> {
        val session = signedIn()
        var time = 1_000L
        session.uptime = { time }
        assertFalse("Nobody hears what it finds", session.connections.value.canSearch)
        val looking = launch { session.housekeeping.collect {} }
        withTimeout(20.seconds) { session.connections.first { it.canSearch } }
        fun searches() = boat.answers.count { it == "PUT /skServer/runDiscovery" }
        suspend fun find(vararg ids: String) {
            withTimeout(20.seconds) { while (boat.eventSocket == null) kotlinx.coroutines.delay(10) }
            val found = ids.joinToString { """{"id":"$it","type":"NMEA0183","enabled":true,"options":{"type":"udp","port":"2000"},"isNew":true,"wasDiscovered":true}""" }
            boat.eventSocket!!.send("""{"type":"DISCOVERY_CHANGED","from":"discovery","data":[$found]}""")
            withTimeout(20.seconds) { session.connections.first { state -> state.found.map { it.id } == ids.toList() } }
        }
        assertEquals(10_000L, session.searchForConnections())
        find("WLN10")
        find("WLN10", "Zeus (1)")
        // It would miss what the first one has heard.
        time += 4_000
        assertEquals(6_000L, session.searchForConnections())
        assertEquals(1, searches())
        assertEquals(2, session.connections.value.found.size)
        time += 6_000
        assertEquals(10_000L, session.searchForConnections())
        assertEquals(2, searches())
        assertEquals(emptyList<Any>(), session.connections.value.found)
        time += 10_000
        answer("/skServer/runDiscovery", "\"<html>\"")
        assertEquals("Signal K answered with something else.", runCatching { session.searchForConnections() }.exceptionOrNull()?.message)
        looking.cancel()
        withTimeout(20.seconds) { session.connections.first { !it.canSearch } }
    }

    @Test fun listsThePortsThatKeepTheirNamesFirst() = runBlocking<Unit> {
        answer("/skServer/serialports", """{"byId":["/dev/serial/by-id/gps"],"byPath":["/dev/serial/by-path/1"],"byOpenPlotter":["/dev/ttyOP_gps"],
            "serialports":[{"path":"/dev/ttyUSB0"},{"path":"/dev/ttyOP_gps"}]}""")
        answer("/skServer/hasAnalyzer", "true")
        val session = signedIn()
        assertEquals(listOf("/dev/ttyOP_gps", "/dev/serial/by-id/gps", "/dev/serial/by-path/1", "/dev/ttyUSB0"), session.serialPorts())
        assertTrue(session.hasCanboat())
        answer("/skServer/serialports", "{}")
        answer("/skServer/hasAnalyzer", "false")
        assertEquals(emptyList<String>(), session.serialPorts())
        assertFalse(session.hasCanboat())
        answer("/skServer/serialports", "{}", 500)
        assertTrue(runCatching { session.serialPorts() }.exceptionOrNull() is IOException)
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
            assertEquals("The connection has changed.", runCatching { session.saveConnection(id) { it.saved } }.exceptionOrNull()?.message)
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
