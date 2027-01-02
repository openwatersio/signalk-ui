package io.openwaters.signalk

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.net.Uri
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedDispatcher
import androidx.activity.compose.LocalActivityResultRegistryOwner
import androidx.activity.compose.setContent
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
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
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
import io.openwaters.signalk.server.Connection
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
import mockwebserver3.SocketEffect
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
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.io.ByteArrayOutputStream
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit

/** The pages of the boat's settings that the app draws, against a boat that keeps what is saved. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class SettingsFormPageTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()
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
    @Volatile private var zips = 0
    @Volatile private var recorded = MockResponse(200, headersOf("Content-Type", "text/plain"), "recorded")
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
        "/skServer/ziplogs" -> MockResponse(200, headersOf("Content-Disposition", "attachment; filename=\"sk-logs-Tern-2027-01-01-10-0${zips++}.zip\""), "a zip")
        "/skServer/logfiles/raw.log" -> recorded
        "/skServer/logfiles/raw.log.gz" -> MockResponse(200, headersOf("Content-Type", "application/gzip"), "packed")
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
        show(content)
    }

    private fun show(content: @Composable () -> Unit) = compose.activityRule.scenario.onActivity {
        it.setContent {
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

    @Test fun savesTheNetworkAsTheWebDoes() {
        settings = """{"interfaces":{"rest":true},"options":{"mdns":true,"wsCompression":false,"accessLogging":true,"ssl":false},"port":3000,"sslport":3443,"runFromSystemd":false}"""
        open("network")
        see("Port")
        assertEquals(false, isThere("Changes take effect when Signal K restarts."))
        field("Port").performTextReplacement("70000")
        row("Use HTTPS").assertIsOff().performClick()
        scrollTo("Trust a reverse proxy")
        compose.onNodeWithText("Advanced").assertExists()
        row("Trust a reverse proxy").assertIsOff().performClick()
        compose.onNodeWithText("Save").performClick()
        see("Must be <= 65535")
        assertEquals(emptyList<String>(), saves.toList())
        scrollTo("Port")
        field("Port").performTextReplacement("8080")
        compose.onNodeWithText("Save").performClick()
        compose.waitUntil(10_000) { session.housekeeping.value.waitingForRestart == "Network settings" }
        assertEquals(
            """PUT /skServer/settings {"options":{"ssl":true,"mdns":true,"wsCompression":false,"trustProxy":true},"port":8080,"sslport":3443}""",
            saves.single(),
        )
    }

    @Test fun leavesThePortsToAServiceManagerThatSetsThem() {
        settings = """{"options":{"mdns":true,"ssl":false,"trustProxy":["10.0.0.1"]},"port":3000,"sslport":3443,"runFromSystemd":true}"""
        open("network")
        see("Network discovery")
        see("Compress live data")
        for (hidden in listOf("Port", "Use HTTPS", "HTTPS port", "Trust a reverse proxy")) assertEquals(hidden, false, isThere(hidden))
        row("Network discovery").assertIsOn().performClick()
        compose.onNodeWithText("Save").performClick()
        compose.waitUntil(10_000) { saves.isNotEmpty() }
        assertEquals("""PUT /skServer/settings {"options":{"mdns":false}}""", saves.single())
    }

    @Test fun listsTheFeaturesTheBoatHas() {
        settings = """{"options":{},"interfaces":{"ws":true,"plugins":true,"tcp":true,"my-part":true}}"""
        open("features")
        see("Plugins and apps")
        // The app reaches the boat over it, so it is neither shown nor sent.
        assertEquals(false, isThere("Live data over WebSocket"))
        row("Plugins").assertIsOn()
        assertEquals(false, isThere("Web apps"))
        assertEquals(false, isThere("Playground"))
        compose.onNodeWithText("Tools").assertExists()
        // Nothing is said to be lost with these, so nothing is asked.
        row("my-part").assertIsOn().performClick()
        row("Signal K over TCP").performClick()
        compose.onNodeWithText("Save").performClick()
        compose.waitUntil(10_000) { saves.isNotEmpty() }
        assertEquals("""PUT /skServer/settings {"options":{},"interfaces":{"tcp":false,"plugins":true,"my-part":false}}""", saves.single())
    }

    @Test fun aGroupWithoutFeaturesHasNoHeading() {
        settings = """{"options":{},"interfaces":{"plugins":true}}"""
        open("features")
        see("Plugins and apps")
        assertEquals(false, isThere("Sharing data"))
        assertEquals(false, isThere("Tools"))
    }

    @Test fun asksBeforeItDisablesAFeatureThatIsMissed() {
        settings = """{"options":{},"interfaces":{"rest":true,"logfiles":true}}"""
        open("features")
        see("Data over HTTP")
        row("Data over HTTP").performClick()
        compose.onNodeWithText("Save").performClick()
        see("Disable Data over HTTP?")
        see("The boat’s data can’t be read here, or by many apps.")
        compose.onNodeWithText("Cancel").performClick()
        compose.waitUntil(5_000) { !isThere("Disable Data over HTTP?") }
        assertEquals(emptyList<String>(), saves.toList())
        row("Data over HTTP").assertIsOff()
        row("Download data logs").performClick()
        compose.onNodeWithText("Save").assertIsEnabled().performClick()
        see("Disable 2 features?")
        see(
            "Data over HTTP: The boat’s data can’t be read here, or by many apps.\n\n" +
                "Download data logs: Data logs can’t be listed or downloaded. They’re still kept.",
        )
        assertEquals(emptyList<String>(), saves.toList())
        compose.onNodeWithText("Disable").performClick()
        compose.waitUntil(10_000) { session.housekeeping.value.waitingForRestart == "Server features" }
        assertEquals("""PUT /skServer/settings {"options":{},"interfaces":{"rest":false,"logfiles":false}}""", saves.single())
    }

    @Test @Config(qualifiers = "w320dp-h480dp-port") fun aLongQuestionScrollsOnASmallScreen() {
        val names = listOf("rest", "unitpreferences-api", "appstore", "plugins", "webapps", "applicationData", "providers", "logfiles")
        settings = """{"options":{},"interfaces":{${names.joinToString(",") { "\"$it\":true" }}}}"""
        open("features")
        see("Data over HTTP")
        for (title in listOf(
            "Data over HTTP", "Plugin store", "Plugins", "Web apps", "App data storage", "Manage connections", "Download data logs", "Unit preferences",
        )) {
            scrollTo(title)
            row(title).performClick()
        }
        compose.onNodeWithText("Save").performClick()
        see("Disable 8 features?")
        val message = compose.onNode(hasText("Data over HTTP: ", substring = true)).fetchSemanticsNode()
        assertTrue(message.config[SemanticsProperties.VerticalScrollAxisRange].maxValue() > 0)
        compose.onNodeWithText("Disable").assertIsDisplayed()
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

    /** What was asked of the system's screen for where a file goes, which answers with [chosen], or not yet without one. */
    private val places = mutableListOf<Intent>()
    private val place = Uri.parse("content://files/1")
    private val kept = ByteArrayOutputStream()
    private var chosen: Pair<Int, Intent?>? = Activity.RESULT_OK to Intent().setData(place)
    private var asking = 0
    private val registry = object : ActivityResultRegistry(), ActivityResultRegistryOwner {
        override val activityResultRegistry get() = this
        override fun <I, O> onLaunch(requestCode: Int, contract: ActivityResultContract<I, O>, input: I, options: ActivityOptionsCompat?) {
            places += input as Intent
            asking = requestCode
            chosen?.let { (code, data) -> dispatchResult(requestCode, code, data) }
        }
    }
    private val context get() = ApplicationProvider.getApplicationContext<Application>()
    /** What the app keeps of its own until it has a place. */
    private val waiting get() = context.cacheDir.listFiles { it.name.startsWith("data-log") }!!.toList()
    private var isOpen by mutableStateOf(true)

    private val dataLogs = @Composable {
        CompositionLocalProvider(LocalActivityResultRegistryOwner provides registry) {
            if (isOpen) DataLogsPage(session, SettingsFile.all.getValue("data-logs")) { isOpen = false }
        }
    }

    private fun openDataLogs() {
        waiting.forEach { it.delete() }
        shadowOf(context.contentResolver).registerOutputStream(place, kept)
        arrive(dataLogs)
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
        see("No data logs")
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
        see("raw.log")
        assertEquals(true, isThere("Download all"))
    }

    @Test fun saysWhyTheDataLogsCouldNotLoad() {
        listing = 500
        openDataLogs()
        see("Couldn’t load the data logs")
        see("Error reading logfiles list")
        listing = 200
        scrollTo("Try again")
        compose.onNodeWithText("Try again").performClick()
        see("No data logs")
    }

    @Test fun savesADataLogWhereSomeoneChooses() {
        logs = """["a b#.log"]"""
        openDataLogs()
        see("a b#.log")
        download("a b#.log").performClick()
        compose.waitUntil(10_000) { kept.toString() == "recorded" }
        assertEquals("a b#.log", places.single().getStringExtra(Intent.EXTRA_TITLE))
        assertEquals(false, isThere("Couldn’t save the file"))
    }

    /** The server makes a zip for each request, and names it after the minute. */
    @Test fun savesAllUnderTheNameTheZipCameWith() {
        logs = """["a.log"]"""
        openDataLogs()
        see("Download all")
        row("Download all").performClick()
        compose.waitUntil(10_000) { kept.toString() == "a zip" && waiting.isEmpty() }
        assertEquals("sk-logs-Tern-2027-01-01-10-00.zip", places.single().getStringExtra(Intent.EXTRA_TITLE))
        assertEquals(1, zips)
    }

    @Test fun keepsNothingWhenSomeoneDecidesAgainstIt() {
        logs = """["raw.log"]"""
        chosen = null
        openDataLogs()
        see("raw.log")
        download("raw.log").performClick()
        compose.waitUntil(10_000) { places.size == 1 }
        assertEquals("recorded", waiting.single().readText())
        compose.runOnIdle { registry.dispatchResult(asking, Activity.RESULT_CANCELED, null) }
        compose.waitUntil(10_000) { waiting.isEmpty() }
        assertEquals(false, isThere("Couldn’t save the file"))

        download("raw.log").performClick()
        compose.waitUntil(10_000) { places.size == 2 && waiting.size == 1 }
        compose.onNodeWithContentDescription("Close").performClick()
        compose.waitUntil(10_000) { waiting.isEmpty() }
        assertEquals("", kept.toString())
    }

    @Test fun savesWhatWaitedWhileAndroidStartedTheAppAgain() {
        logs = """["raw.log"]"""
        chosen = null
        openDataLogs()
        see("raw.log")
        download("raw.log").performClick()
        compose.waitUntil(10_000) { places.size == 1 }
        compose.activityRule.scenario.recreate()
        show(dataLogs)
        see("Files")
        compose.runOnIdle { registry.dispatchResult(asking, Activity.RESULT_OK, Intent().setData(place)) }
        compose.waitUntil(10_000) { kept.toString() == "recorded" && waiting.isEmpty() }
    }

    @Test fun saysWhyADataLogStoppedHalfway() {
        logs = """["raw.log"]"""
        recorded = MockResponse.Builder().body("recorded".repeat(10_000)).onResponseBody(SocketEffect.CloseSocket()).build()
        openDataLogs()
        see("raw.log")
        download("raw.log").performClick()
        see("Couldn’t save the file")
        see("Can’t reach Signal K.")
        // No document was made for it, so there is none to remove.
        assertEquals(emptyList<Intent>(), places)
        assertEquals(emptyList<Any>(), waiting)
    }

    @Test fun leavingThePageStopsADownload() {
        logs = """["raw.log"]"""
        recorded = MockResponse.Builder().body("recorded".repeat(10_000)).throttleBody(1_000, 1, TimeUnit.SECONDS).build()
        openDataLogs()
        see("raw.log")
        download("raw.log").performClick()
        compose.waitUntil(10_000) { waiting.singleOrNull()?.let { it.length() > 0 } == true }
        compose.onNodeWithContentDescription("Close").performClick()
        compose.waitUntil(5_000) { waiting.isEmpty() }
        assertEquals(emptyList<Intent>(), places)
    }

    @Test fun aFullDeviceIsNotTakenForALostBoat() {
        logs = """["raw.log"]"""
        openDataLogs()
        see("raw.log")
        context.cacheDir.setWritable(false)
        try {
            download("raw.log").performClick()
            see("Couldn’t save the file")
            assertEquals(false, isThere("Can’t reach Signal K."))
        } finally {
            context.cacheDir.setWritable(true)
        }
    }

    /** Signal K packs the logs of connections. */
    @Test fun savesAPackedDataLogAsWhatItIs() {
        logs = """["raw.log.gz"]"""
        openDataLogs()
        see("raw.log.gz")
        download("raw.log.gz").performClick()
        compose.waitUntil(10_000) { kept.toString() == "packed" }
        assertEquals("raw.log.gz", places.single().getStringExtra(Intent.EXTRA_TITLE))
        assertEquals("application/gzip", places.single().type)
    }

    /** The server changes folders at once, and the files of the last one aren't in the new one. */
    @Test fun aFolderThatIsNotThereShowsNoFilesOfTheLast() {
        settings = """{"options":{}}"""
        logs = """["raw.log"]"""
        openDataLogs()
        see("raw.log")
        listing = 500
        scrollTo("Folder")
        field("Folder").performTextReplacement("/nowhere")
        compose.onNodeWithText("Save").performClick()
        compose.waitUntil(10_000) { saves.size == 1 }
        see("Folder")
        see("Couldn’t load the data logs")
        assertEquals(false, isThere("raw.log"))
        see("Error reading logfiles list")
        scrollTo("Try again")
    }

    @Test fun theListStaysWhileTheBoatIsAway() {
        logs = """["raw.log"]"""
        openDataLogs()
        see("raw.log")
        boat.close()
        compose.waitUntil(30_000) { session.state.value.connection == Connection.LOST }
        compose.waitForIdle()
        Thread.sleep(500)
        compose.onNodeWithText("raw.log").assertExists()
        assertEquals(false, isThere("Couldn’t load the data logs"))
    }

    @Test fun saysWhyADataLogWasNotSaved() {
        logs = """["gone.log"]"""
        openDataLogs()
        see("gone.log")
        download("gone.log").performClick()
        see("Couldn’t save the file")
        see("Invalid filename")
        compose.onNodeWithText("OK").performClick()
        download("gone.log").assertIsEnabled()
        assertEquals(emptyList<Intent>(), places)
        assertEquals(emptyList<Any>(), waiting)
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
        for (title in listOf("Boat", "Network", "Data logs", "Server features")) row(title).assertExists()
        row("Data timeouts").performClick()
        see("Other vessels")
        assertEquals(Screen.Form("timeouts"), navigator.current)
    }
}
