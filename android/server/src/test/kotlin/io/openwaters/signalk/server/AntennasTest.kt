package io.openwaters.signalk.server

import io.openwaters.signalk.core.SettingsFile
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.text
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import kotlin.time.Duration.Companion.seconds

/** What the page of GPS antennas asks the boat, and what it sends. */
class AntennasTest {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val boat = FakeBoat("urn:wren", isLocked = false)
    private val file = SettingsFile.all.getValue("antennas")
    private val sources = "/skServer/positionSources"
    private val store = object : ServerStore {
        override fun load() = emptyList<SavedServer>()
        override fun save(servers: List<SavedServer>) = Unit
        override var openId: String? = null
    }

    @After fun close() {
        scope.cancel()
        boat.close()
    }

    private suspend fun open(): Session {
        boat.instead[file.load] = { boat.json("""{"correction":"off","sensors":[{"sensorId":"gnss1","${'$'}source":"serial.GP","fromBow":2,"fromCenter":null}],"status":{"mode":"off"}}""") }
        val servers = Servers(store, Clients(), scope).apply { isRunning = true }
        val session = servers.add(servers.reach(listOf(boat.url)) as Reached.Boat, "boat")!!
        withTimeout(20.seconds) { session.state.first { it.connection == Connection.OPEN } }
        return session
    }

    private fun offers(vararg sources: String) = mapOf("positionSources" to sources.toList())

    @Test fun offersTheReceiversThatSignalKHears() = runBlocking<Unit> {
        val session = open()
        val answer = session.load(file)
        // Nothing reports a position, and the antenna that is set up is quiet.
        boat.instead[sources] = { boat.json("[]") }
        assertEquals(offers("serial.GP"), session.choices(file, answer))
        boat.instead[sources] = { boat.json("""["n2k.2","gnss1.ccrp","n2k.1"]""") }
        assertEquals(offers("n2k.1", "n2k.2", "serial.GP"), session.choices(file, answer))
        boat.asked.clear()
        assertEquals(emptyMap<String, List<String>>(), session.choices(SettingsFile.all.getValue("timeouts"), answer))
        assertEquals(false, sources in boat.asked)
    }

    @Test fun aListOfReceiversThatDidNotComeIsAFailedLoad() = runBlocking<Unit> {
        val session = open()
        val answer = session.load(file)
        suspend fun why() = (runCatching { session.choices(file, answer) }.exceptionOrNull() as? ServerError)?.message
        boat.instead[sources] = { boat.json("""{"error":"Broken"}""", 500) }
        assertEquals("Broken", why())
        for (other in listOf("""{"error":"upstream unavailable"}""", "<!doctype html><title>Marina</title>", "[1]")) {
            boat.instead[sources] = { boat.json(other) }
            assertEquals(other, "Signal K answered with something else.", why())
        }
    }

    @Test fun anAnswerThatIsNotAboutAntennasIsAFailedLoad() = runBlocking<Unit> {
        val session = open()
        for (other in listOf("""{"error":"upstream unavailable"}""", """{"correction":"off","sensors":null}""", """{"sensors":[]}""")) {
            boat.instead[file.load] = { boat.json(other) }
            val error = runCatching { session.load(file) }.exceptionOrNull()
            assertEquals(other, "Signal K answered with something else.", (error as? ServerError)?.message)
        }
        boat.instead[file.load] = { boat.json("""{"correction":"off","sensors":[]}""") }
        assertEquals("""{"correction":"off","sensors":[]}""", session.load(file).text)
    }

    @Test fun waitsForARestartOnlyWhenTheBoatSaysSo() = runBlocking<Unit> {
        val session = open()
        val looking = launch { session.housekeeping.collect {} }
        val answer = session.load(file)
        val body = file.body(file.values(answer), answer)
        assertEquals("""{"correction":"off","sensors":[{"sensorId":"gnss1","${'$'}source":"serial.GP","fromBow":2,"fromCenter":null}]}""", body.text)
        boat.instead[file.saveTo] = { boat.json("""{"result":"ok","restartRequired":false}""") }
        session.save(body, file, file.restart(file.values(answer), answer))
        assertNull(session.housekeeping.value.waitingForRestart)
        boat.instead[file.saveTo] = { boat.json("""{"result":"ok","restartRequired":true}""") }
        session.save(body, file, file.restart(file.values(answer), answer))
        assertEquals("GPS antennas", session.housekeeping.value.waitingForRestart)
        looking.cancel()
    }

    @Test fun anAnswerThatIsNotSignalKsIsAFailedSave() = runBlocking<Unit> {
        val session = open()
        val answer = session.load(file)
        val body = file.body(file.values(answer), answer)
        for (other in listOf("<!doctype html><title>Marina</title>", """{"error":"upstream unavailable"}""", """{"restartRequired":true}""")) {
            boat.instead[file.saveTo] = { boat.json(other) }
            val error = runCatching { session.save(body, file, null) }.exceptionOrNull()
            assertEquals(other, "Signal K answered with something else.", (error as? ServerError)?.message)
        }
        assertNull(session.housekeeping.value.waitingForRestart)
        // The boat's own list of what it was sent has nothing that `instead` answered.
        boat.instead.remove(file.saveTo)
        runCatching { session.save(body, file, null) }
        assertEquals("PUT ${file.saveTo} ${body.text}", boat.answers.single())
        // What the other pages of settings answer is their own.
        val timeouts = SettingsFile.all.getValue("timeouts")
        boat.instead[timeouts.saveTo] = { boat.json("\"Saved\"") }
        session.save(body, timeouts, null)
    }
}
