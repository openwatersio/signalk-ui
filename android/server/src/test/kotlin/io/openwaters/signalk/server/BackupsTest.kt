package io.openwaters.signalk.server

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import mockwebserver3.MockResponse
import okhttp3.Headers.Companion.headersOf
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.InputStream
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds

/** Downloading a backup, and putting one back. */
class BackupsTest {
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

    private fun answerCheck(body: String, status: Int = 200) {
        boat.instead[CHECK] = {
            MockResponse(status, headersOf("Content-Type", "text/plain; charset=utf-8", "Set-Cookie", "other=1; Path=/", "Set-Cookie", "restoreSession=1_a; Path=/; HttpOnly; SameSite=Strict"), body)
        }
    }

    private fun Session.refusal(name: String = "signalk-1.backup", open: () -> InputStream = { "a zip".byteInputStream() }) =
        assertThrows(java.io.IOException::class.java) { runBlocking { checkBackup(name, open) } }

    private fun status(state: String, percent: String = "\"-\"") = """{"type":"RESTORESTATUS","from":"signalk-server","data":{"state":"$state","message":"","percentComplete":$percent}}"""

    @Test fun downloadsWithPluginsOrWithout() = runBlocking<Unit> {
        boat.instead["/skServer/backup"] = { MockResponse(200, headersOf("Content-Disposition", "attachment; filename=\"signalk-1.backup\""), "a zip") }
        val session = admin()
        for (includes in listOf(true, false)) {
            val into = ByteArrayOutputStream()
            assertEquals("attachment; filename=\"signalk-1.backup\"", session.download(backup(includes), into))
            assertEquals("a zip", into.toString())
            assertEquals("includePlugins=$includes", boat.received.last { it.url.encodedPath == "/skServer/backup" }.url.query)
        }
    }

    @Test fun sendsTheFileAsAFormAndSaysWhatIsInIt() = runBlocking<Unit> {
        answerCheck("""["settings.json","plugin-config-data/"]""")
        val session = admin()
        val file = ByteArray(300_000) { (it % 251).toByte() }
        val found = session.checkBackup("signalk-1.backup") { file.inputStream() }
        assertEquals(CheckedBackup(listOf("settings.json", "plugin-config-data/"), "restoreSession=1_a"), found)
        val request = boat.received.single { it.url.encodedPath == CHECK }
        assertEquals("POST", request.method)
        assertEquals("Bearer good", request.headers["Authorization"])
        assertTrue(request.headers["Content-Type"]!!.startsWith("multipart/form-data; boundary="))
        val body = request.body!!.toByteArray().toString(Charsets.ISO_8859_1)
        assertTrue("""Content-Disposition: form-data; name="file"; filename="signalk-1.backup"""" in body)
        assertTrue(file.toString(Charsets.ISO_8859_1) in body)
    }

    @Test fun saysWhyABackupCouldNotBeRead() = runBlocking<Unit> {
        val session = admin()
        answerCheck("invalid signature: 0x62726167", 500)
        assertEquals("invalid signature: 0x62726167", session.refusal().message)
        answerCheck("<html>Welcome</html>")
        assertEquals("Signal K answered with something else.", session.refusal().message)
    }

    @Test fun aFileThatCannotBeReadIsNotTakenForALostBoat() = runBlocking<Unit> {
        answerCheck("[]")
        val session = admin()
        // An app that holds a file can throw anything.
        assertTrue(session.refusal { throw SecurityException("No") } is UnreadableFile)
        val halfway = object : InputStream() {
            override fun read() = 1
            private var left = 3
            override fun read(into: ByteArray, from: Int, length: Int) = if (left-- > 0) length else throw IllegalStateException("Gone")
        }
        assertTrue(session.refusal { halfway } is UnreadableFile)
    }

    @Test fun putsBackWhatWasChosenAndHearsHowThatGoes() = runBlocking<Unit> {
        // The server sends the last restore's to each new connection.
        boat.events += status("Complete", "100")
        val session = admin()
        val following = launch { session.housekeeping.collect {} }
        withTimeout(20.seconds) { session.restoreStatus.first { it?.isComplete == true } }
        session.restore(CheckedBackup(listOf("settings.json", "resources/"), "restoreSession=1_a"), listOf("resources/"))
        assertNull("The last one's is not this one's", session.restoreStatus.value)
        val request = boat.received.single { it.url.encodedPath == "/skServer/restore" }
        assertEquals("""{"resources/":true}""", request.body!!.utf8())
        assertEquals("restoreSession=1_a", request.headers["Cookie"])
        boat.eventSocket!!.send(status("Copying Files", "50"))
        assertEquals(50.0, withTimeout(20.seconds) { session.restoreStatus.first { it != null } }!!.percent)
        boat.eventSocket!!.send(status("Complete", "100"))
        withTimeout(20.seconds) { session.restoreStatus.first { it?.isComplete == true } }
        withTimeout(20.seconds) { session.housekeeping.first { it.waitingForRestart == "Restored backup" } }
        following.cancel()
    }

    @Test fun waitsToHearTheServerBeforeItAsks() = runBlocking<Unit> {
        boat.events += status("Complete", "100")
        val session = admin()
        val restoring = launch { session.restore(CheckedBackup(listOf("settings.json"), null), listOf("settings.json")) }
        delay(300.milliseconds)
        assertFalse("/skServer/restore" in boat.asked)
        val following = launch { session.housekeeping.collect {} }
        restoring.join()
        assertTrue("/skServer/restore" in boat.asked)
        following.cancel()
    }

    @Test fun saysWhyItWasNotPutBack() = runBlocking<Unit> {
        boat.instead["/skServer/restore"] = { MockResponse(400, headersOf("Content-Type", "text/html"), "restore file does not exist") }
        val session = admin()
        val following = launch { session.housekeeping.collect {} }
        val error = runCatching { session.restore(CheckedBackup(listOf("settings.json"), "restoreSession=1_a"), listOf("settings.json")) }.exceptionOrNull()
        assertEquals("restore file does not exist", error?.message)
        following.cancel()
    }

    private companion object {
        const val CHECK = "/skServer/validateBackup"
    }
}
