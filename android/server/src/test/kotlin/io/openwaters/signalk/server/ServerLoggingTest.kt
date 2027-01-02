package io.openwaters.signalk.server

import io.openwaters.signalk.core.ServerLogging
import io.openwaters.signalk.core.ServerLogging.Event
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.take
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds

/** What the server logs, and what an admin changes about it. */
class ServerLoggingTest {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val store = object : ServerStore {
        override fun load() = emptyList<SavedServer>()
        override fun save(servers: List<SavedServer>) {}
        override var openId: String? = null
    }
    private val servers = Servers(store, Clients(), scope).apply { isRunning = true }
    private val boat = FakeBoat(ServersTest.AURORA)
    private val ask = """{"context":"vessels.self","subscribe":[{"path":"log"}]}"""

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

    private suspend fun until(what: () -> Boolean) = withTimeout(20.seconds) { while (!what()) delay(10.milliseconds) }

    @Test fun hearsTheLogOnlyWhileAPageShowsIt() = runBlocking<Unit> {
        boat.events += listOf(
            """{"type":"DEBUG_SETTINGS","data":{"debugEnabled":"a,b","rememberDebug":true}}""", """{"type":"SERVERSTATISTICS","data":{}}""",
            """{"type":"LOG","data":{"ts":"Jan 01 22:51:51","row":"It broke","isError":true}}""", """{"type":"LOG_CLEARED"}""",
        )
        val session = admin()
        val heard = withTimeout(20.seconds) { session.serverLogging(lines = true).take(4).toList() }
        assertEquals(
            listOf(Event.Cleared, Event.Debugging(ServerLogging.Debug(listOf("a", "b"), true)), Event.Logged(ServerLogging.Line("Jan 01 22:51:51", "It broke", true)), Event.Cleared), heard,
        )
        until { ask in boat.sent && boat.eventSocket == null }
    }

    @Test fun debugLoggingDoesNotAskForTheLines() = runBlocking<Unit> {
        boat.events += """{"type":"DEBUG_SETTINGS","data":{"debugEnabled":"","rememberDebug":false}}"""
        val session = admin()
        assertEquals(Event.Debugging(ServerLogging.Debug()), withTimeout(20.seconds) { session.serverLogging(lines = false).first() })
        assertFalse(ask in boat.sent)
    }

    @Test fun sendsEachChangeAsTheWebDoes() = runBlocking<Unit> {
        val session = admin()
        session.setDebug(ServerLogging.Debug(listOf("a")).body("b", true))
        session.rememberDebug(true)
        session.clearServerLog()
        assertNull(session.housekeeping.value.waitingForRestart)
        session.logRequests(false)
        assertEquals(
            listOf(
                """POST /skServer/debug {"value":"a,b"}""", """POST /skServer/rememberDebug {"value":true}""", "DELETE /skServer/log",
                """PUT /skServer/settings {"options":{"accessLogging":false}}""",
            ),
            boat.answers.toList(),
        )
        assertEquals("Server log", session.housekeeping.value.waitingForRestart)
    }

    @Test fun aRefusedChangeWaitsForNoRestart() = runBlocking<Unit> {
        val session = admin()
        boat.instead["/skServer/settings"] = { boat.json("""{"message":"Unable to save."}""", 500) }
        assertEquals("Unable to save.", assertThrows(ServerError::class.java) { runBlocking { session.logRequests(false) } }.message)
        assertNull(session.housekeeping.value.waitingForRestart)
    }

    @Test fun logsRequestsUnlessSomeoneTurnedItOff() = runBlocking<Unit> {
        var settings = """{"options":{}}"""
        boat.instead["/skServer/settings"] = { boat.json(settings) }
        boat.instead["/skServer/debugKeys"] = { boat.json("""["b","a"]""") }
        val session = admin()
        assertTrue(session.logsRequests())
        settings = """{"options":{"accessLogging":false}}"""
        assertFalse(session.logsRequests())
        assertEquals(listOf("b", "a"), session.debugParts())
    }
}
