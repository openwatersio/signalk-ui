package io.openwaters.signalk.server

import io.openwaters.signalk.core.Restoring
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
import mockwebserver3.SocketEffect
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
import java.util.concurrent.CountDownLatch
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

    private val checked = CheckedBackup(listOf("settings.json", "resources/"), "restoreSession=1_a")
    private suspend fun Session.untilRestoring(condition: (Restoring) -> Boolean) = withTimeout(20.seconds) { restoring.first { it != null && condition(it) } }!!
    private suspend fun untilAsked(times: Int = 1) = withTimeout(20.seconds) { while (boat.asked.count { it == RESTORE } < times) delay(20.milliseconds) }
    private suspend fun untilHeard() = withTimeout(20.seconds) { while (boat.eventSocket == null) delay(20.milliseconds) }
    private fun hear(vararg statuses: String) = statuses.forEach { boat.eventSocket!!.send(it) }

    @Test fun putsBackWhatWasChosenAndHearsHowThatGoes() = runBlocking<Unit> {
        // The server repeats the last restore's to each new connection.
        boat.events += status("Complete", "100")
        val session = admin()
        val id = session.restore(checked, listOf("resources/"))
        untilAsked()
        val request = boat.received.single { it.url.encodedPath == RESTORE }
        assertEquals("""{"resources/":true}""", request.body!!.utf8())
        assertEquals("restoreSession=1_a", request.headers["Cookie"])
        hear(status("Copying Files", "50"))
        assertEquals(id, session.untilRestoring { it.status?.percent == 50.0 }.id)
        hear(status("Complete", "100"))
        session.untilRestoring { it.isDone }
        withTimeout(20.seconds) { session.housekeeping.first { it.waitingForRestart == "Restored backup" } }
    }

    @Test fun waitsToHearTheServerBeforeItAsks() = runBlocking<Unit> {
        boat.endsReplay = false
        val session = admin()
        val following = launch { session.housekeeping.collect {} }
        untilHeard()
        session.restore(checked, checked.names)
        delay(300.milliseconds)
        assertFalse(RESTORE in boat.asked)
        // The last restore's, as late as the server can send it.
        hear(status("Complete", "100"), FakeBoat.REPLAY_END)
        untilAsked()
        delay(300.milliseconds)
        assertTrue(session.restoring.value!!.run { isWorking && status == null })
        following.cancel()
    }

    /** Once someone changed debugging, the server also repeats what otherwise comes after all it repeats. */
    @Test fun anEarlierEndThatComesLateIsNotThisOnes() = runBlocking<Unit> {
        boat.endsReplay = false
        boat.events += FakeBoat.REPLAY_END
        val answer = CountDownLatch(1)
        boat.instead[RESTORE] = { answer.await(); MockResponse(202) }
        val session = admin()
        session.restore(checked, checked.names)
        untilAsked()
        hear(status("Complete", "100"))
        withTimeout(20.seconds) { session.housekeeping.first { it.waitingForRestart == "Restored backup" } }
        assertTrue(session.restoring.value!!.run { isWorking && status == null })
        answer.countDown()
        hear(status("Copying Files"), status("Complete", "100"))
        session.untilRestoring { it.isDone }
    }

    @Test fun aFailedCopyIsNoSuccessAndAsksForNoRestart() = runBlocking<Unit> {
        val session = admin()
        val following = launch { session.housekeeping.collect {} }
        session.restore(checked, checked.names)
        untilAsked()
        hear(status("Copying Files"), status("Installing Plugins", "100"), """{"type":"RESTORESTATUS","data":{"state":"error","percentComplete":"-"}}""")
        session.untilRestoring { it.hasFailed }
        hear(status("Complete", "100"), """{"type":"SERVERSTATISTICS","data":{"deltaRate":1}}""")
        delay(300.milliseconds)
        assertTrue(session.restoring.value!!.hasFailed)
        assertNull(session.housekeeping.value.waitingForRestart)
        // Another device's.
        hear(status("Copying Files"), status("Complete", "100"))
        withTimeout(20.seconds) { session.housekeeping.first { it.waitingForRestart == "Restored backup" } }
        following.cancel()
    }

    @Test fun aLostConnectionIsNotWaitedForForever() = runBlocking<Unit> {
        val session = admin()
        val following = launch { session.housekeeping.collect {} }
        session.restore(checked, checked.names)
        untilAsked()
        hear(status("Copying Files", "50"))
        session.untilRestoring { it.status != null }
        // The next connection repeats the end, and not a failure before it.
        boat.events += status("Complete", "100")
        boat.eventSocket!!.close(1001, null)
        session.untilRestoring { it.isLost && !it.isWorking }
        withTimeout(20.seconds) { session.housekeeping.first { it.waitingForRestart == "Restored backup" } }
        assertTrue(session.restoring.value!!.run { isLost && !isDone })
        following.cancel()
    }

    @Test fun saysWhyItWasNotPutBack() = runBlocking<Unit> {
        boat.instead[RESTORE] = { MockResponse(400, headersOf("Content-Type", "text/html"), "restore file does not exist") }
        val session = admin()
        session.restore(checked, checked.names)
        assertFalse(session.untilRestoring { it.refusal == "restore file does not exist" }.isWorking)
    }

    @Test fun aCopyThatFailsAfterTheEndTakesTheRestartBack() = runBlocking<Unit> {
        val session = admin()
        val following = launch { session.housekeeping.collect {} }
        session.restore(checked, checked.names)
        untilAsked()
        hear(status("Copying Files"), status("Complete", "100"))
        withTimeout(20.seconds) { session.housekeeping.first { it.waitingForRestart == "Restored backup" } }
        hear(status("error"))
        session.untilRestoring { it.hasFailed }
        withTimeout(20.seconds) { session.housekeeping.first { it.waitingForRestart == null } }
        following.cancel()
    }

    private val noAnswer = { MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build() }

    @Test fun aRestoreWithoutAnAnswerIsFollowedOnceItIsHeardOf() = runBlocking<Unit> {
        boat.instead[RESTORE] = noAnswer
        val session = admin()
        session.restore(checked, checked.names, patience = 1000)
        untilAsked()
        hear(status("Copying Files", "50"))
        session.untilRestoring { it.status != null }
        delay(1500.milliseconds)
        assertTrue(session.restoring.value!!.isWorking)
        hear(status("Complete", "100"))
        session.untilRestoring { it.isDone }
        assertEquals(1, boat.asked.count { it == RESTORE })
    }

    @Test fun aRestoreThatNothingIsHeardOfEndsAsLost() = runBlocking<Unit> {
        boat.instead[RESTORE] = noAnswer
        val session = admin()
        val following = launch { session.housekeeping.collect {} }
        session.restore(checked, checked.names, patience = 300)
        assertNull(session.untilRestoring { it.isLost }.refusal)
        // With the connection gone too, there is nothing left to wait for.
        session.restore(checked, checked.names)
        untilAsked(2)
        delay(300.milliseconds)
        assertTrue(session.restoring.value!!.isWorking)
        boat.eventSocket!!.close(1001, null)
        assertNull(session.untilRestoring { it.isLost }.refusal)
        following.cancel()
    }

    @Test fun signingOutForgetsTheRestore() = runBlocking<Unit> {
        val session = admin()
        session.restore(checked, checked.names)
        untilAsked()
        session.signOut()
        withTimeout(20.seconds) { session.restoring.first { it == null } }
    }

    private companion object {
        const val CHECK = "/skServer/validateBackup"
        const val RESTORE = "/skServer/restore"
    }
}
