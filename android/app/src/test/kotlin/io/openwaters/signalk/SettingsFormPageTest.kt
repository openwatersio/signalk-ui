package io.openwaters.signalk

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.activity.OnBackPressedDispatcher
import androidx.activity.compose.LocalActivityResultRegistryOwner
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.activity.result.ActivityResultRegistry
import androidx.activity.result.ActivityResultRegistryOwner
import androidx.activity.result.contract.ActivityResultContract
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.core.app.ActivityOptionsCompat
import androidx.test.core.app.ApplicationProvider
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.SchemaForm
import io.openwaters.signalk.core.SettingsFile
import io.openwaters.signalk.core.text
import io.openwaters.signalk.core.writing
import io.openwaters.signalk.pages.DataLogsPage
import io.openwaters.signalk.pages.SettingsFormPage
import io.openwaters.signalk.server.Clients
import io.openwaters.signalk.server.SavedServer
import io.openwaters.signalk.server.ServerStore
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.Session
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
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
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.ByteArrayOutputStream
import java.util.concurrent.CopyOnWriteArrayList

/** The pages of the boat's settings that the app draws, against a boat that keeps what is saved. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class SettingsFormPageTest {
    @get:Rule val compose = createComposeRule()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val boat = MockWebServer()
    private val saves = CopyOnWriteArrayList<String>()
    @Volatile private var vessel = """{"name":"Tern","mmsi":"123456789","aisShipType":36,"uuid":"urn:wren"}"""
    @Volatile private var settings = """{"port":3000,"staleness":{"enforceDataTimeouts":true}}"""
    @Volatile private var loading = 200
    @Volatile private var saving = 200
    @Volatile private var level = "admin"
    @Volatile private var hasWebUI = true
    @Volatile private var logs = "[]"
    @Volatile private var listing = 200
    private var timesClosed = 0
    private lateinit var back: OnBackPressedDispatcher
    private lateinit var servers: Servers
    private val session: Session get() = servers.all.value.single()

    @After fun close() {
        scope.cancel()
        boat.close()
    }

    private fun json(body: String, status: Int = 200) = MockResponse(status, headersOf("Content-Type", "application/json"), body)

    private fun page(kept: String, request: RecordedRequest, keep: (String) -> Unit): MockResponse {
        if (request.method == "GET") return if (loading == 200) json(kept) else json("""{"message":"Disk unreadable"}""", loading)
        if (saving != 200) return json("""{"message":"Disk full"}""", saving)
        val body = request.body!!.utf8()
        saves += "${request.method} ${request.url.encodedPath} $body"
        keep(body)
        return json("\"Saved\"")
    }

    private fun answer(request: RecordedRequest): MockResponse = when (request.url.encodedPath) {
        "/signalk" -> json("""{"endpoints":{"v1":{}}}""")
        "/signalk/v1/stream" -> MockResponse.Builder().webSocketUpgrade(object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                webSocket.send("""{"name":"signalk-server","self":"vessels.urn:wren"}""")
            }
        }).build()
        "/skServer/loginStatus" -> json("""{"status":"loggedIn","authenticationRequired":true,"userLevel":"$level","username":"skipper"}""")
        "/ui/" -> if (hasWebUI) json("<!doctype html>") else json("{}", 404)
        "/skServer/vessel" -> page(vessel, request) { vessel = it }
        "/skServer/settings" -> page(settings, request) { settings = it }
        "/skServer/logfiles/" -> if (listing == 200) json(logs) else json("\"Error reading logfiles list\"", listing)
        "/skServer/ziplogs" -> MockResponse(200, headersOf("Content-Disposition", "attachment; filename=\"sk-logs-Tern-2027-01-01-10-00.zip\""), "a zip")
        "/skServer/logfiles/a%20b%23.log" -> MockResponse(200, headersOf("Content-Type", "text/plain"), "recorded")
        "/skServer/logfiles/gone.log" -> MockResponse(400, headersOf("Content-Type", "text/plain"), "Invalid filename")
        else -> json("{}", 404)
    }

    private fun arrive(content: @Composable () -> Unit) {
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
        compose.setContent {
            back = LocalOnBackPressedDispatcherOwner.current!!.onBackPressedDispatcher
            SignalKTheme(Look.LIGHT, content)
        }
    }

    private fun open(name: String) = arrive { SettingsFormPage(session, SettingsFile.all.getValue(name), onClose = { timesClosed++ }) }

    private fun isThere(words: String) = compose.onAllNodes(hasText(words)).fetchSemanticsNodes().isNotEmpty()
    private fun see(words: String) = compose.waitUntil(10_000) { isThere(words) }
    private fun scrollTo(words: String) = compose.onNode(hasScrollToNodeAction()).performScrollToNode(hasText(words))
    private fun field(title: String) = compose.onNode(hasSetTextAction() and hasText(title))
    private fun row(title: String) = compose.onNode(hasClickAction() and hasText(title))

    @Test fun savesWhatSomeoneChangedAndKeepsTheRest() {
        open("boat")
        see("Tern")
        see("Sailing")
        compose.onNodeWithText("Save").assertIsNotEnabled()
        field("Name").performTextReplacement("Arctic Tern")
        compose.onNodeWithText("Save").assertIsEnabled().performClick()
        compose.waitUntil(10_000) { saves.isNotEmpty() }
        assertEquals("""PUT /skServer/vessel {"name":"Arctic Tern","mmsi":"123456789","aisShipType":36,"uuid":"urn:wren"}""", saves.single())
        // It takes changes again once it has read what the boat has by now.
        compose.waitUntil(10_000) { compose.onAllNodes(hasText("Name") and isEnabled()).fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText("Save").assertIsNotEnabled()
        see("Arctic Tern")
        compose.onNodeWithContentDescription("Close").performClick()
        assertEquals(1, timesClosed)
    }

    @Test fun saysWhatIsWrongWhereItIsAndSavesNothing() {
        open("boat")
        see("Tern")
        // A new one would make the boat another one to the app.
        see("MMSI")
        assertEquals(emptyList<Any>(), compose.onAllNodes(hasSetTextAction() and hasText("MMSI")).fetchSemanticsNodes())
        scrollTo("Height (m)")
        field("Height (m)").performTextReplacement("0")
        compose.onNodeWithText("Save").performClick()
        see("Must be > 0")
        compose.onNodeWithText("Must be > 0").assertIsDisplayed()
        compose.onNode(SemanticsMatcher.expectValue(SemanticsProperties.Error, "Must be > 0")).assertExists()
        assertEquals(emptyList<String>(), saves.toList())
        field("Height (m)").performTextReplacement("12,5")
        compose.onNodeWithText("Save").performClick()
        compose.waitUntil(10_000) { saves.isNotEmpty() }
        assertEquals("""PUT /skServer/vessel {"name":"Tern","mmsi":"123456789","aisShipType":36,"uuid":"urn:wren","height":12.5}""", saves.single())
    }

    @Test fun asksBeforeItLeavesWithChanges() {
        open("boat")
        see("Tern")
        field("Name").performTextReplacement("Wren")
        compose.onNodeWithContentDescription("Close").performClick()
        see("Leave without saving?")
        compose.onNodeWithText("Keep editing").performClick()
        compose.waitUntil(5_000) { !isThere("Leave without saving?") }
        see("Wren")
        assertEquals(0, timesClosed)
        compose.runOnUiThread { back.onBackPressed() }
        see("Leave without saving?")
        compose.onNodeWithText("Leave").performClick()
        compose.waitForIdle()
        assertEquals(1, timesClosed)
    }

    @Test fun aChoiceCanBeMadeAndTakenBack() {
        vessel = """{"name":"Tern","aisShipType":99}"""
        open("boat")
        see("Tern")
        // A saved value that isn't listed stays as itself.
        see("99")
        assertEquals("Nobody chose a hull", false, isThere("Monohull"))
        row("Ship type").performClick()
        see("Not set")
        compose.onNodeWithText("Pleasure craft").performClick()
        see("Pleasure craft")
        row("Ship type").performClick()
        compose.onNodeWithText("Not set").performClick()
        compose.waitUntil(5_000) { !isThere("Not set") }
        row("Hull").performClick()
        see("Trimaran")
        assertEquals("Nothing to take back yet", false, isThere("Not set"))
        compose.onNodeWithText("Trimaran").performClick()
        compose.onNodeWithText("Save").performClick()
        compose.waitUntil(10_000) { saves.isNotEmpty() }
        assertEquals("""PUT /skServer/vessel {"name":"Tern","hullType":"trimaran"}""", saves.single())
    }

    @Test fun aSavedTimeoutWaitsForARestart() {
        open("timeouts")
        see("Other vessels")
        assertEquals(false, isThere("Changes take effect when Signal K restarts."))
        row("Clear values that stop arriving").assertIsOn()
        row("Time out everything").assertIsOn().performClick()
        row("Time out everything").assertIsOff()
        compose.onNodeWithText("Save").performClick()
        compose.waitUntil(10_000) { session.housekeeping.value.waitingForRestart == "Data timeouts" }
        assertEquals("""PUT /skServer/settings {"options":{},"staleness":{"enforceDataTimeouts":true,"useDefaultTimeouts":false}}""", saves.single())
    }

    @Test fun saysWhyItCouldNotLoadOrSave() {
        loading = 500
        open("boat")
        see("Couldn’t load. Disk unreadable")
        loading = 200
        compose.onNodeWithText("Try again").performClick()
        see("Tern")
        saving = 500
        field("Name").performTextReplacement("Wren")
        compose.onNodeWithText("Save").performClick()
        see("Couldn’t save")
        see("Disk full")
        compose.onNodeWithText("OK").performClick()
        see("Wren")
        compose.onNodeWithText("Save").assertIsEnabled()
    }

    @Test fun aSecretAndANumberKeepWhatIsTyped() {
        val schema = """{"properties":{"password":{"type":"string","title":"Password"},"rate":{"type":"number","title":"Rate"}}}"""
        val form = SchemaForm(Json.parseToJsonElement(schema).jsonObject)
        var values by mutableStateOf(JsonObject(emptyMap()))
        compose.setContent {
            SignalKTheme(Look.LIGHT) { LazyColumn { schemaFormRows(form, values, emptyMap()) { path, value -> values = values.writing(value, path) } } }
        }
        field("Password").performTextInput("se")
        field("Password").performTextInput("cret")
        field("Rate").performTextReplacement("1.")
        compose.runOnIdle { assertEquals("""{"password":"secret","rate":1}""", values.text) }
        see("1.")
        field("Password").assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Password))
        field("Password").performTextReplacement("")
        field("Rate").performTextReplacement("")
        compose.runOnIdle { assertEquals("{}", values.text) }
    }

    @Test fun leavesWhoeverIsNoAdmin() {
        level = "readwrite"
        open("boat")
        compose.waitUntil(10_000) { timesClosed == 1 }
    }

    /** What was asked of the system's screen for where a file goes, which answers with [place]. */
    private val places = mutableListOf<Intent>()
    private val place = Uri.parse("content://files/1")
    private val kept = ByteArrayOutputStream()
    private val registry = object : ActivityResultRegistry(), ActivityResultRegistryOwner {
        override val activityResultRegistry get() = this
        override fun <I, O> onLaunch(requestCode: Int, contract: ActivityResultContract<I, O>, input: I, options: ActivityOptionsCompat?) {
            places += input as Intent
            dispatchResult(requestCode, Activity.RESULT_OK, Intent().setData(place))
        }
    }

    private fun openDataLogs() {
        shadowOf(ApplicationProvider.getApplicationContext<Application>().contentResolver).registerOutputStream(place, kept)
        arrive {
            CompositionLocalProvider(LocalActivityResultRegistryOwner provides registry) {
                DataLogsPage(session, SettingsFile.all.getValue("data-logs")) { timesClosed++ }
            }
        }
        see("Files")
    }

    private fun download(name: String) = compose.onNodeWithContentDescription("Download $name")

    @Test fun listsTheNewestDataLogFirst() {
        logs = """["raw_2027-01-01.log","raw_2027-01-03.log","raw_2027-01-02.log"]"""
        openDataLogs()
        see("Download all")
        val tops = (3 downTo 1).map { day -> "raw_2027-01-0$day.log".also(::scrollTo).let { compose.onNodeWithText(it).fetchSemanticsNode().positionInRoot.y } }
        assertEquals(tops.sorted(), tops)
    }

    @Test fun savingReadsTheDataLogsAgain() {
        settings = """{"options":{}}"""
        openDataLogs()
        scrollTo("No data logs")
        see("Enable “Keep a data log” for a connection or a plugin to record one.")
        assertEquals(false, isThere("Download all"))
        logs = """["raw.log"]"""
        scrollTo("Folder")
        field("Folder").performTextReplacement("/logs")
        assertEquals(false, isThere("Files to keep"))
        scrollTo("Delete old data logs")
        row("Delete old data logs").performClick()
        scrollTo("Files to keep")
        field("Files to keep").performTextReplacement("0")
        compose.onNodeWithText("Save").performClick()
        see("Must be >= 1")
        field("Files to keep").performTextReplacement("24")
        compose.onNodeWithText("Save").performClick()
        compose.waitUntil(10_000) { session.housekeeping.value.waitingForRestart == "Data log settings" }
        assertEquals("""PUT /skServer/settings {"options":{},"loggingDirectory":"/logs","keepMostRecentLogsOnly":true,"logCountToKeep":24}""", saves.single())
        compose.waitUntil(10_000) { !isThere("No data logs") }
        scrollTo("raw.log")
        assertEquals(true, isThere("Download all"))
    }

    @Test fun saysWhyTheDataLogsCouldNotLoad() {
        listing = 500
        openDataLogs()
        scrollTo("Couldn’t load the data logs")
        see("Error reading logfiles list")
        listing = 200
        scrollTo("Try again")
        compose.onNodeWithText("Try again").performClick()
        see("No data logs")
    }

    @Test fun savesADataLogWhereSomeoneChooses() {
        logs = """["a b#.log"]"""
        openDataLogs()
        scrollTo("a b#.log")
        download("a b#.log").performClick()
        compose.waitUntil(10_000) { kept.toString() == "recorded" }
        assertEquals("a b#.log", places.single().getStringExtra(Intent.EXTRA_TITLE))
        assertEquals(false, isThere("Couldn’t save the file"))
    }

    @Test fun savesAllUnderTheServersName() {
        logs = """["a.log"]"""
        openDataLogs()
        scrollTo("Download all")
        row("Download all").performClick()
        compose.waitUntil(10_000) { kept.toString() == "a zip" }
        assertEquals("sk-logs-Tern-2027-01-01-10-00.zip", places.single().getStringExtra(Intent.EXTRA_TITLE))
    }

    @Test fun saysWhyADataLogWasNotSaved() {
        logs = """["gone.log"]"""
        openDataLogs()
        scrollTo("gone.log")
        download("gone.log").performClick()
        see("Couldn’t save the file")
        see("Invalid filename")
        compose.onNodeWithText("OK").performClick()
        download("gone.log").assertIsEnabled()
        assertEquals("", kept.toString())
    }

    private fun openTheBoatsPage(): Navigator {
        lateinit var navigator: Navigator
        val alerts = Alerts(ApplicationProvider.getApplicationContext()) {}
        arrive {
            navigator = rememberNavigator()
            MainScreen(servers, alerts, navigator, Appearance.LIGHT) {}
        }
        compose.runOnIdle { navigator.go(Place.SETTINGS); navigator.open(Screen.Boat) }
        return navigator
    }

    @Test fun opensFromTheBoatsPageAndGoesBackThere() {
        val navigator = openTheBoatsPage()
        see("GPS antennas")
        row("Boat").performClick()
        see("Tern")
        assertEquals(Screen.Form("boat"), navigator.current)
        assertEquals("The form has the whole screen", false, isThere("Notifications"))
        compose.onNodeWithContentDescription("Close").performClick()
        see("GPS antennas")
        assertEquals(Screen.Boat, navigator.current)
    }

    @Test fun aBoatWithoutTheWebUIStillHasThePagesTheAppDraws() {
        hasWebUI = false
        val navigator = openTheBoatsPage()
        see("Standard admin UI")
        assertEquals(false, isThere("GPS antennas"))
        row("Boat").assertExists()
        row("Data logs").assertExists()
        row("Data timeouts").performClick()
        see("Other vessels")
        assertEquals(Screen.Form("timeouts"), navigator.current)
    }
}
