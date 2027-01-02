package io.openwaters.signalk.server

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import mockwebserver3.MockResponse
import okhttp3.Headers.Companion.headersOf
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import kotlin.time.Duration.Companion.seconds

/** The files that connections and plugins record. */
class DataLogsTest {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val store = object : ServerStore {
        override fun load() = emptyList<SavedServer>()
        override fun save(servers: List<SavedServer>) {}
        override var openId: String? = null
    }
    private val servers = Servers(store, Clients(), scope).apply { isRunning = true }
    private val boat = FakeBoat(ServersTest.AURORA)

    @After fun close() {
        scope.cancel()
        boat.close()
    }

    private suspend fun admin(): Session {
        val session = servers.add(servers.reach(listOf(boat.url)) as Reached.Boat, "boat")!!
        withTimeout(20.seconds) { session.state.first { it.connection == Connection.LOCKED } }
        session.signIn(session.state.value.url!!, "skipper", "right")
        withTimeout(20.seconds) { session.state.first { it.connection == Connection.OPEN } }
        return session
    }

    @Test fun listsTheNewestFirst() = runBlocking<Unit> {
        boat.instead["/skServer/logfiles/"] = { boat.json("""["raw_1.log","raw_3.log","raw_2.log"]""") }
        val session = admin()
        assertEquals(listOf("raw_3.log", "raw_2.log", "raw_1.log"), session.dataLogs())
        boat.instead["/skServer/logfiles/"] = { boat.json("\"Error reading logfiles list\"", 500) }
        assertEquals("Error reading logfiles list", assertThrows(ServerError::class.java) { runBlocking { session.dataLogs() } }.message)
    }

    @Test fun sendsTheSignInAndTheWholeName() = runBlocking<Unit> {
        val path = "/skServer/logfiles/a%20b%23.log"
        boat.instead[path] = { MockResponse(200, headersOf("Content-Type", "text/plain"), "recorded") }
        val session = admin()
        val into = ByteArrayOutputStream()
        assertEquals("", session.download(session.dataLog("a b#.log"), into))
        assertEquals("recorded", into.toString())
        assertTrue("token $path" in boat.secrets)
    }

    @Test fun givesTheZipAndItsNameFromOneRequest() = runBlocking<Unit> {
        val disposition = "attachment; filename=\"sk-logs-Aurora.zip\""
        boat.instead[ALL_DATA_LOGS] = { MockResponse(200, headersOf("Content-Disposition", disposition), "a zip") }
        val session = admin()
        val into = ByteArrayOutputStream()
        assertEquals(disposition, session.download(ALL_DATA_LOGS, into))
        assertEquals("a zip", into.toString())
        assertEquals(1, boat.asked.count { it == ALL_DATA_LOGS })
        assertTrue("token $ALL_DATA_LOGS" in boat.secrets)
    }

    @Test fun aRefusalIsNotTakenForTheFile() = runBlocking<Unit> {
        val session = admin()
        boat.instead[ALL_DATA_LOGS] = { MockResponse(400, headersOf("Content-Type", "text/plain"), "Invalid filename") }
        val into = ByteArrayOutputStream()
        assertEquals("Invalid filename", assertThrows(ServerError::class.java) { runBlocking { session.download(ALL_DATA_LOGS, into) } }.message)
        assertEquals("", into.toString())
    }
}
