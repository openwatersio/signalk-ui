package io.openwaters.signalk

import android.app.Activity
import android.app.Application
import android.content.ContentProvider
import android.content.ContentValues
import android.content.Intent
import android.database.Cursor
import android.database.MatrixCursor
import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.ComponentActivity
import androidx.activity.compose.LocalActivityResultRegistryOwner
import androidx.activity.compose.setContent
import androidx.activity.result.ActivityResultRegistry
import androidx.activity.result.ActivityResultRegistryOwner
import androidx.activity.result.contract.ActivityResultContract
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.core.app.ActivityOptionsCompat
import androidx.test.core.app.ApplicationProvider
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.pages.BackupsPage
import io.openwaters.signalk.server.Clients
import io.openwaters.signalk.server.SavedServer
import io.openwaters.signalk.server.ServerStore
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.Session
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.Headers.Companion.headersOf
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.ByteArrayOutputStream
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch

/** The app that holds the file, which says what it is called. */
class Names : ContentProvider() {
    var name = ""
    override fun onCreate() = true
    override fun query(uri: Uri, columns: Array<String>?, selection: String?, arguments: Array<String>?, order: String?): Cursor =
        MatrixCursor(arrayOf(OpenableColumns.DISPLAY_NAME)).apply { addRow(arrayOf(name)) }
    override fun getType(uri: Uri): String? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, selection: String?, arguments: Array<String>?) = 0
    override fun update(uri: Uri, values: ContentValues?, selection: String?, arguments: Array<String>?) = 0
}

/** Backups, against a boat that says how a restore goes when a test has it say so. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class BackupsPageTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val boat = MockWebServer()
    private val asked = CopyOnWriteArrayList<String>()
    @Volatile private var checking = MockResponse(
        200, headersOf("Content-Type", "text/plain", "Set-Cookie", "restoreSession=1_a; Path=/"), """["settings.json","plugin-config-data/","charts/"]""",
    )
    @Volatile private var restoring = MockResponse(202)
    /** Holds back the answer to a restore until it is counted down. */
    @Volatile private var answering = CountDownLatch(0)
    /** What the server says to each new connection, as it does with the last restore's status. */
    @Volatile private var last: String? = null
    @Volatile private var level = "admin"
    @Volatile private var events: WebSocket? = null
    private lateinit var servers: Servers
    private val session: Session get() = servers.all.value.single()
    private var isOpen by mutableStateOf(true)

    @After fun close() {
        scope.cancel()
        boat.close()
    }

    private fun json(body: String, status: Int = 200) = MockResponse(status, headersOf("Content-Type", "application/json"), body)

    private fun status(state: String, percent: String = "\"-\"", message: String = "") =
        """{"type":"RESTORESTATUS","data":{"state":"$state","message":"$message","percentComplete":$percent}}"""

    private fun answer(request: RecordedRequest): MockResponse = when (val path = request.url.encodedPath) {
        "/signalk" -> json("""{"endpoints":{"v1":{}}}""")
        "/signalk/v1/stream" -> MockResponse.Builder().webSocketUpgrade(object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                webSocket.send("""{"name":"signalk-server","self":"vessels.urn:wren"}""")
                if (request.url.queryParameter("serverevents") == null) return
                last?.let(webSocket::send)
                webSocket.send("""{"type":"DEBUG_SETTINGS","data":{}}""")
                events = webSocket
            }
        }).build()
        "/skServer/loginStatus" -> json("""{"status":"loggedIn","authenticationRequired":true,"userLevel":"$level","username":"skipper"}""")
        "/skServer/backup" -> {
            asked += "$path?${request.url.query}"
            MockResponse(200, headersOf("Content-Disposition", "attachment; filename=\"signalk-Jan-02-2027-10T30.backup\""), "a zip")
        }
        "/skServer/validateBackup" -> checking.also { asked += path + if ("a backup" in request.body!!.utf8()) " a backup" else "" }
        "/skServer/restore" -> {
            asked += "$path ${request.headers["Cookie"]} ${request.body!!.utf8()}"
            answering.await()
            restoring
        }
        else -> json("{}", 404)
    }

    /** What the system's screens were asked for. Each answers with [place]. */
    private val launched = CopyOnWriteArrayList<Any?>()
    private val place = Uri.parse("content://files/1")
    private var picked: Uri? = place
    private val kept = ByteArrayOutputStream()
    private val registry = object : ActivityResultRegistry(), ActivityResultRegistryOwner {
        override val activityResultRegistry get() = this
        override fun <I, O> onLaunch(requestCode: Int, contract: ActivityResultContract<I, O>, input: I, options: ActivityOptionsCompat?) {
            launched += input
            dispatchResult(requestCode, if (picked == null) Activity.RESULT_CANCELED else Activity.RESULT_OK, picked?.let { Intent().setData(it) })
        }
    }
    private val context get() = ApplicationProvider.getApplicationContext<Application>()

    private fun open(name: String = "signalk-Jan-02-2027-10T30.backup") {
        val files = shadowOf(context.contentResolver)
        files.registerOutputStream(place, kept)
        files.registerInputStreamSupplier(place) { "a backup".byteInputStream() }
        Robolectric.buildContentProvider(Names::class.java).create("files").get().name = name
        boat.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = answer(request)
        }
        boat.start()
        val url = boat.url("/").toString().removeSuffix("/")
        servers = Servers(object : ServerStore {
            override fun load() = listOf(SavedServer(id = "0", self = "urn:wren", name = "Wren", addresses = listOf(url)))
            override fun save(servers: List<SavedServer>) = Unit
            override var openId: String? = "0"
        }, Clients(), scope).apply { isRunning = true }
        show()
        compose.waitUntil(10_000) { !isOpen || events != null }
    }

    private fun show() = compose.activityRule.scenario.onActivity {
        it.setContent {
            SignalKTheme(Look.LIGHT) {
                CompositionLocalProvider(LocalActivityResultRegistryOwner provides registry) { if (isOpen) BackupsPage(session) { isOpen = false } }
            }
        }
    }

    private fun isThere(words: String) = compose.onAllNodes(hasText(words)).fetchSemanticsNodes().isNotEmpty()
    private fun see(words: String) = compose.waitUntil(10_000) { isThere(words) }
    private fun row(title: String): SemanticsNodeInteraction {
        compose.onNode(hasScrollToNodeAction()).performScrollToNode(hasText(title))
        return compose.onNode(hasClickAction() and hasText(title))
    }

    /** Opens the page and chooses a backup, up to the list of what is in it. */
    private fun choose() {
        open()
        row("Choose a backup").performClick()
        see("Choose what to restore:")
    }

    @Test fun savesABackupWhereSomeoneChooses() {
        open()
        row("Include plugins and apps").assertIsOff()
        row("Download a backup").performClick()
        compose.waitUntil(10_000) { kept.toString() == "a zip" }
        assertEquals("signalk-Jan-02-2027-10T30.backup", (launched.single() as Intent).getStringExtra(Intent.EXTRA_TITLE))
        compose.waitUntil(10_000) { context.cacheDir.listFiles { it.name.startsWith("backup") }!!.isEmpty() }
        row("Include plugins and apps").performClick().assertIsOn()
        row("Download a backup").performClick()
        compose.waitUntil(10_000) { asked.size == 2 }
        assertEquals(listOf("/skServer/backup?includePlugins=false", "/skServer/backup?includePlugins=true"), asked.toList())
    }

    @Test fun putsBackWhatSomeoneChose() {
        choose()
        row("Server options and connections").assertIsOn().assert(SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.Checkbox))
        assertTrue("The file's name is beside what it holds", isThere("settings.json"))
        row("charts/").assertIsOn().performClick().assertIsOff()
        row("Restore").performClick()
        see("Starting")
        row("Restore").assertIsNotEnabled()
        row("Cancel").assertIsNotEnabled()
        // What is being put back can't be changed any more.
        row("Plugin settings").performClick().assertIsOn()
        assertEquals("""/skServer/restore restoreSession=1_a {"settings.json":true,"plugin-config-data/":true}""", asked.last())
        events!!.send(status("Copying Files", "33.4"))
        see("Copying Files · 33%")
        events!!.send(status("Complete", "100", "Please restart"))
        see("Restored. Restart Signal K to use it.")
        assertEquals(false, isThere("Choose what to restore:"))
        compose.waitUntil(10_000) { session.housekeeping.value.waitingForRestart == "Restored backup" }
        // Another device's restore.
        events!!.send(status("Copying Files", "42"))
        Thread.sleep(300)
        compose.waitForIdle()
        assertTrue(isThere("Restored. Restart Signal K to use it."))
    }

    @Test fun anEarlierRestoreIsNotThisOne() {
        last = status("Complete", "100")
        open()
        compose.waitUntil(10_000) { session.housekeeping.value.waitingForRestart == "Restored backup" }
        assertEquals(false, isThere("Restored. Restart Signal K to use it."))
        row("Choose a backup").performClick()
        see("Choose what to restore:")
        row("Restore").performClick()
        see("Starting")
        assertEquals(false, isThere("Restored. Restart Signal K to use it."))
    }

    @Test fun nothingChosenPutsNothingBack() {
        choose()
        for (title in listOf("Server options and connections", "Plugin settings", "charts/")) row(title).performClick()
        row("Restore").assertIsNotEnabled()
        row("charts/").performClick()
        row("Restore").assertIsEnabled()
        row("Cancel").performClick()
        see("Choose a backup")
        assertEquals(false, isThere("Choose what to restore:"))
    }

    @Test fun aRestoreThatFailsCanBeTriedAgain() {
        choose()
        row("Restore").performClick()
        see("Starting")
        compose.waitUntil(10_000) { asked.size == 2 }
        events!!.send(status("Copying Files"))
        events!!.send(status("error", message = "No space left"))
        see("Couldn’t restore it. No space left")
        // The server goes on to say that it is complete.
        events!!.send(status("Complete", "100"))
        compose.waitForIdle()
        row("Restore").assertIsEnabled().performClick()
        see("Starting")
        assertEquals(false, isThere("Couldn’t restore it. No space left"))
        compose.waitUntil(10_000) { asked.size == 3 }
    }

    @Test fun saysWhyTheServerRefusedTheRestore() {
        restoring = MockResponse(400, headersOf("Content-Type", "text/html"), "restore file does not exist")
        choose()
        row("Restore").performClick()
        see("Couldn’t restore it")
        see("restore file does not exist")
        compose.onNodeWithText("OK").performClick()
        row("Restore").assertIsEnabled()
    }

    @Test fun saysWhyABackupCouldNotBeRead() {
        checking = MockResponse(500, headersOf("Content-Type", "text/html"), "invalid signature: 0x62726167")
        open()
        row("Choose a backup").performClick()
        see("Couldn’t read that backup")
        see("invalid signature: 0x62726167")
        compose.onNodeWithText("OK").performClick()
        row("Choose a backup").assertExists()
    }

    @Test fun aFileWithAnotherNameIsNotSent() {
        open("photos.zip")
        row("Choose a backup").performClick()
        see("Couldn’t read that backup")
        assertEquals(emptyList<String>(), asked.toList())
    }

    @Test fun onlyTakesWhatTheSystemsScreenShares() {
        open()
        picked = Uri.parse("file:///data/data/io.openwaters.signalk/files/secrets")
        row("Choose a backup").performClick()
        see("Couldn’t read that backup")
        compose.onNodeWithText("OK").performClick()
        picked = null
        row("Choose a backup").performClick()
        compose.waitForIdle()
        assertEquals(false, isThere("Couldn’t read that backup"))
        assertEquals(emptyList<String>(), asked.toList())
    }

    @Test fun goesOnWithARestoreWhenAndroidMakesThePageAgain() {
        choose()
        row("charts/").performClick()
        row("Restore").performClick()
        compose.waitUntil(10_000) { asked.size == 2 }
        events!!.send(status("Copying Files", "50"))
        see("Copying Files · 50%")
        compose.activityRule.scenario.recreate()
        show()
        see("Copying Files · 50%")
        row("charts/").assertIsOff()
        row("Restore").assertIsNotEnabled()
    }

    @Test fun aCopyThatFailsAfterTheEndTakesItBack() {
        choose()
        row("Restore").performClick()
        compose.waitUntil(10_000) { asked.size == 2 }
        events!!.send(status("Copying Files"))
        events!!.send(status("Complete", "100"))
        see("Restored. Restart Signal K to use it.")
        events!!.send(status("error", message = "No space left"))
        see("Couldn’t restore it. No space left")
        assertEquals(false, isThere("Restored. Restart Signal K to use it."))
        row("Restore").assertIsEnabled()
    }

    @Test fun aFailureWithoutAReasonStillSaysSo() {
        choose()
        row("Restore").performClick()
        compose.waitUntil(10_000) { asked.size == 2 }
        events!!.send(status("Copying Files"))
        events!!.send("""{"type":"RESTORESTATUS","data":{"state":"error","percentComplete":"-"}}""")
        see("Couldn’t restore it")
        row("Restore").assertIsEnabled()
    }

    @Test fun isNotSentTwiceWhenThePageIsMadeAgainBeforeTheAnswer() {
        answering = CountDownLatch(1)
        choose()
        row("Restore").performClick()
        compose.waitUntil(10_000) { asked.size == 2 }
        compose.activityRule.scenario.recreate()
        show()
        see("Starting")
        row("Restore").assertIsNotEnabled()
        answering.countDown()
        events!!.send(status("Copying Files", "50"))
        see("Copying Files · 50%")
        assertEquals(2, asked.size)
    }

    @Test fun aLostConnectionGivesTheControlsBack() {
        choose()
        row("Restore").performClick()
        compose.waitUntil(10_000) { asked.size == 2 }
        events!!.send(status("Copying Files", "50"))
        see("Copying Files · 50%")
        boat.close()
        see("Can’t reach Signal K.")
        row("Restore").assertIsEnabled()
        row("Cancel").assertIsEnabled()
    }

    @Test fun choosingAnotherBackupForgetsHowTheLastWent() {
        choose()
        row("Restore").performClick()
        compose.waitUntil(10_000) { asked.size == 2 }
        events!!.send(status("Copying Files"))
        events!!.send(status("error", message = "No space left"))
        see("Couldn’t restore it. No space left")
        row("Cancel").performClick()
        row("Choose a backup").performClick()
        see("Choose what to restore:")
        assertEquals(false, isThere("Couldn’t restore it. No space left"))
    }

    @Test fun leavesWhoeverIsNoAdmin() {
        level = "readwrite"
        open()
        compose.waitUntil(10_000) { !isOpen }
    }
}
