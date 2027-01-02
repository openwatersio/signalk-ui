package io.openwaters.signalk.server

import io.openwaters.signalk.core.Security
import io.openwaters.signalk.core.SettingsFile
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.JsonObject
import mockwebserver3.MockResponse
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import kotlin.time.Duration.Companion.seconds

/** Turning a boat's security on and off. */
class SecurityTest {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val store = object : ServerStore {
        override fun load() = emptyList<SavedServer>()
        override fun save(servers: List<SavedServer>) = Unit
        override var openId: String? = null
    }
    private val servers = Servers(store, Clients(), scope).apply { isRunning = true }
    private lateinit var boat: FakeBoat

    @After fun close() {
        scope.cancel()
        boat.close()
    }

    private suspend fun open(isLocked: Boolean): Session {
        boat = FakeBoat(ServersTest.AURORA, isLocked = isLocked)
        val session = servers.add(servers.reach(listOf(boat.url)) as Reached.Boat, "boat")!!
        if (isLocked) {
            withTimeout(20.seconds) { session.state.first { it.connection == Connection.LOCKED } }
            session.signIn(session.state.value.url!!, "skipper", "right")
        }
        withTimeout(20.seconds) { session.state.first { it.connection == Connection.OPEN } }
        return session
    }

    private fun has(path: String, body: String, status: Int = 200) {
        boat.instead["/skServer/$path"] = { boat.json(body, status) }
    }

    private suspend fun admin() = open(isLocked = true).also {
        has("security/users", """[{"userId":"skipper","type":"admin"}]""")
        has("security/config", """{"expiration":"1d"}""")
        has("security/hasBackup", """{"hasBackup":false}""")
    }

    private fun refusal(what: suspend () -> Unit) = assertThrows(ServerError::class.java) { runBlocking { what() } }.message

    @Test fun readsHowItStandsWhileOn() = runBlocking<Unit> {
        val session = admin()
        assertEquals(Security.Enabled("skipper"), session.security())
        has("security/hasBackup", "broken", 500)
        assertEquals("The settings don’t need the answer", Security.Enabled(null), session.security())
        boat.instead.remove("/skServer/security/hasBackup")
        assertEquals("An older server can’t disable it", Security.Enabled(null), session.security())
        has("security/config", """{"immutableConfig":true}""")
        assertEquals(Security.Fixed, session.security())
        has("security/users", "[]")
        has("security/hasBackup", """{"hasBackup":true}""")
        assertEquals(Security.TurningOff, session.security())
    }

    @Test fun readsHowItStandsWhileOff() = runBlocking<Unit> {
        val session = open(isLocked = false)
        assertEquals("An older server keeps none", Security.Disabled(hasBackup = false), session.security())
        has("security/hasBackup", """{"hasBackup":true}""")
        assertEquals(Security.Disabled(hasBackup = true), session.security())
        has("security/hasBackup", "Disk unreadable", 500)
        assertEquals("Disk unreadable", refusal { session.security() })
        // The connection was told that it's off, and isn't told of this.
        has("loginStatus", """{"status":"notLoggedIn","authenticationRequired":false,"securityWasEnabled":true}""")
        assertNull(session.housekeeping.value.waitingForRestart)
        assertEquals(Security.TurningOn, session.security())
        assertEquals("Security", session.housekeeping.value.waitingForRestart)
    }

    @Test fun aPageFromSomethingInBetweenIsNoAnswer() = runBlocking<Unit> {
        val session = admin()
        val page = "<html>Sign in</html>"
        val refused = "Signal K answered with something else."
        for (path in listOf("loginStatus", "security/users", "security/config")) {
            val before = boat.instead["/skServer/$path"]
            has(path, page)
            assertEquals(path, refused, refusal { session.security() })
            if (before == null) boat.instead.remove("/skServer/$path") else boat.instead["/skServer/$path"] = before
        }
        // Security could be turning off, so nothing is sent.
        has("security/users", "[]")
        for (answer in listOf(page, "{}", "\"no\"", """{"hasBackup":"false"}""")) {
            has("security/hasBackup", answer)
            assertEquals(answer, refused, refusal { session.security() })
            assertEquals(answer, refused, refusal { session.save(JsonObject(emptyMap()), SettingsFile.security, null) })
            assertEquals(answer, refused, refusal { session.disableSecurity("skipper", "right") })
        }
        assertEquals(emptyList<String>(), boat.answers.toList())
        // With it off, someone with an earlier admin isn't asked to become the first.
        has("loginStatus", """{"status":"notLoggedIn","authenticationRequired":false}""")
        assertEquals(refused, refusal { session.security() })
    }

    @Test fun enablingWaitsForARestart() = runBlocking<Unit> {
        val session = open(isLocked = false)
        session.enableSecurity(Security.firstAdmin("anna", "secret", letsAnyoneRead = true))
        assertEquals(listOf("""POST /skServer/enableSecurity {"userId":"anna","password":"secret","allow_readonly":true}"""), boat.answers.toList())
        assertEquals("Security", session.housekeeping.value.waitingForRestart)
    }

    @Test fun aRefusalWaitsForNothing() = runBlocking<Unit> {
        val session = open(isLocked = false)
        has("enableSecurity", "Invalid username or password", 401)
        assertEquals("Invalid username or password", refusal { session.enableSecurity(Security.earlierAdmin("anna", "wrong")) })
        assertNull(session.housekeeping.value.waitingForRestart)
    }

    @Test fun disablingWaitsForARestart() = runBlocking<Unit> {
        val session = admin()
        session.disableSecurity("skipper", "right")
        assertEquals(listOf("""POST /skServer/disableSecurity {"username":"skipper","password":"right"}"""), boat.answers.toList())
        assertEquals("Security", session.housekeeping.value.waitingForRestart)
    }

    /** The network can lead to another boat at the same address before the connection is noticed to be gone. */
    private fun anotherBoatAnswers() {
        boat.instead["/signalk/v1/stream"] = {
            MockResponse.Builder().webSocketUpgrade(object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    webSocket.send("""{"name":"signalk-server","self":"vessels.urn:mrn:signalk:uuid:other"}""")
                }
            }).build()
        }
        boat.asked.clear()
        boat.secrets.clear()
    }

    /** The connection is still open, so only asking who is there can refuse it. */
    private fun refusedByAnotherBoat(session: Session, what: suspend () -> Unit) {
        assertEquals(Connection.OPEN, session.state.value.connection)
        assertThrows(IOException::class.java) { runBlocking { what() } }
        assertTrue("It asked who is there", "/signalk/v1/stream" in boat.asked)
        assertEquals("No password was sent", emptyList<String>(), boat.answers.toList())
        assertNull(session.housekeeping.value.waitingForRestart)
    }

    @Test fun enablingSendsNoPasswordToAnotherBoat() = runBlocking<Unit> {
        val session = open(isLocked = false)
        anotherBoatAnswers()
        refusedByAnotherBoat(session) { session.enableSecurity(Security.earlierAdmin("skipper", "right")) }
    }

    @Test fun disablingSendsNoPasswordOrTokenToAnotherBoat() = runBlocking<Unit> {
        val session = admin()
        anotherBoatAnswers()
        refusedByAnotherBoat(session) { session.disableSecurity("skipper", "right") }
        assertFalse("The admin’s token would go with it", "/skServer/security/users" in boat.asked)
    }

    @Test fun sendsNoPasswordOnceAnotherBoatComesAfterTheCheck() = runBlocking<Unit> {
        val session = admin()
        boat.instead["/skServer/security/users"] = {
            anotherBoatAnswers()
            boat.json("""[{"userId":"skipper","type":"admin"}]""")
        }
        refusedByAnotherBoat(session) { session.disableSecurity("skipper", "right") }
    }

    /** The page asks how security stands after an error, and every other page asks for its own things. */
    @Test fun sendsNoTokenOnceAnotherBoatWasFound() = runBlocking<Unit> {
        val session = admin()
        anotherBoatAnswers()
        refusedByAnotherBoat(session) { session.enableSecurity(Security.earlierAdmin("skipper", "right")) }
        boat.secrets.clear()
        assertThrows(IOException::class.java) { runBlocking { session.security() } }
        withTimeout(20.seconds) { session.state.first { it.trouble == Trouble.AnotherBoat } }
        assertThrows(IOException::class.java) { runBlocking { session.security() } }
        assertEquals(emptyList<String>(), boat.secrets.toList())
    }

    /** The page was opened before someone else disabled it. A change would stop Signal K from answering anyone. */
    @Test fun changesNothingWhileItIsBeingDisabled() = runBlocking<Unit> {
        val session = admin()
        has("security/users", "[]")
        has("security/hasBackup", """{"hasBackup":true}""")
        assertEquals("Signal K has to restart first.", refusal { session.save(JsonObject(emptyMap()), SettingsFile.security, "Security") })
        assertEquals("Signal K has to restart first.", refusal { session.disableSecurity("skipper", "right") })
        assertEquals(emptyList<String>(), boat.answers.filter { "ecurity" in it })
        assertNull(session.housekeeping.value.waitingForRestart)
        // Nothing else waits for it.
        session.save(JsonObject(emptyMap()), SettingsFile.all.getValue("boat"), null)
        assertEquals(1, boat.answers.size)
    }
}
