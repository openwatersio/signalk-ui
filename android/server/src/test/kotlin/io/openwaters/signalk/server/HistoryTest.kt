package io.openwaters.signalk.server

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Test
import kotlin.time.Duration.Companion.seconds

class HistoryTest {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val store = object : ServerStore {
        override fun load() = emptyList<SavedServer>()
        override fun save(servers: List<SavedServer>) = Unit
        override var openId: String? = null
    }
    private val servers = Servers(store, Clients(), scope).apply { isRunning = true }
    private val boat = FakeBoat("urn:mrn:imo:mmsi:230099998")

    @After fun close() {
        scope.cancel()
        boat.close()
    }

    private fun event(inUse: String) = """{"type":"HISTORYPROVIDERS","data":{"ids":["influx","@a/parquet"],"defaultId":"$inUse","configuredId":"$inUse","configuredAvailable":true}}"""

    private suspend fun CoroutineScope.looking(): Session {
        val session = servers.add(servers.reach(listOf(boat.url)) as Reached.Boat, "boat")!!
        withTimeout(20.seconds) { session.state.first { it.connection == Connection.LOCKED } }
        session.signIn(session.state.value.url!!, "skipper", "right")
        withTimeout(20.seconds) { session.state.first { it.connection == Connection.OPEN } }
        launch { session.housekeeping.collect {} }
        return session
    }

    private suspend fun Session.untilInUse(id: String) = withTimeout(20.seconds) { housekeeping.first { it.housekeeping.history?.inUse == id } }.housekeeping.history!!

    @Test fun choosesOneAndHearsFromTheServerThatItIsInUse() = runBlocking<Unit> {
        boat.events += event("influx")
        val session = looking()
        assertEquals(listOf("influx", "@a/parquet"), session.untilInUse("influx").ids)
        session.chooseHistoryProvider("@a/parquet")
        assertEquals("POST /signalk/v2/api/history/_providers/_default/%40a%2Fparquet", boat.answers.single())
        boat.eventSocket!!.send(event("@a/parquet"))
        session.untilInUse("@a/parquet")
        coroutineContext.cancelChildren()
    }

    @Test fun oneThatIsNotSavedSaysWhyInTheServersWords() = runBlocking<Unit> {
        boat.events += event("influx")
        boat.instead["/signalk/v2/api/history/_providers/_default/gone"] = { boat.json("""{"statusCode":400,"state":"FAILED","message":"Provider gone not found!"}""", 400) }
        val session = looking()
        session.untilInUse("influx")
        assertEquals("Provider gone not found!", runCatching { session.chooseHistoryProvider("gone") }.exceptionOrNull()?.message)
        assertEquals("influx", session.housekeeping.value.housekeeping.history?.inUse)
        coroutineContext.cancelChildren()
    }

    @Test fun onlyTheServersYesCountsAsSaved() = runBlocking<Unit> {
        val session = looking()
        for (answer in listOf("<!doctype html><title>Sign in</title>", """{"state":"FAILED"}""", "\"COMPLETED\"")) {
            boat.instead["/signalk/v2/api/history/_providers/_default/influx"] = { boat.json(answer) }
            assertEquals(answer, "Signal K answered with something else.", runCatching { session.chooseHistoryProvider("influx") }.exceptionOrNull()?.message)
        }
        coroutineContext.cancelChildren()
    }
}
