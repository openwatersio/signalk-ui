package io.openwaters.signalk

import android.app.Application
import androidx.activity.OnBackPressedDispatcher
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.SemanticsActions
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
import androidx.test.core.app.ApplicationProvider
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.SchemaForm
import io.openwaters.signalk.core.SettingsFile
import io.openwaters.signalk.core.text
import io.openwaters.signalk.core.writing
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
import mockwebserver3.SocketEffect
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
import org.robolectric.annotation.Config
import java.util.concurrent.CountDownLatch
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit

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
    /** Something on the way closes the connection in place of an answer about the web UI. */
    @Volatile private var isCutOff = false
    /** Holds the answer about the web UI back. */
    @Volatile private var hold: CountDownLatch? = null
    private val asked = CountDownLatch(1)
    @Volatile private var antennas = """{"correction":"off","sensors":[{"sensorId":"gnss1","${'$'}source":"n2k.1","fromBow":4,"fromCenter":-0.5}],"status":{"mode":"off"}}"""
    /** The receivers the boat hears. */
    @Volatile private var sources = """["n2k.2"]"""
    @Volatile private var listing = 200
    /** What the boat answers to a save of the antennas. */
    @Volatile private var saved = """{"result":"ok","restartRequired":true}"""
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
        "/ui/" -> {
            asked.countDown()
            hold?.await(20, TimeUnit.SECONDS)
            if (isCutOff) MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build() else if (hasWebUI) json("<!doctype html>") else json("{}", 404)
        }
        "/skServer/vessel" -> page(vessel, request) { vessel = it }
        "/signalk/v2/api/vessels/self/sensors/gnss" -> page(antennas, request) { antennas = it }.let { if (request.method == "PUT" && it.code == 200) json(saved) else it }
        "/skServer/positionSources" -> json(sources, listing)
        "/skServer/providers" -> json("""[{"id":"plotter","type":"NMEA0183","enabled":true,"logging":false,"options":{"type":"tcp","host":"10.0.0.5","port":10110}}]""")
        "/skServer/settings" -> page(settings, request) { settings = it }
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

    private fun sensor(id: String, source: String, fromBow: String, fromCenter: String) =
        """{"sensorId":"$id","${'$'}source":"$source","fromBow":$fromBow,"fromCenter":$fromCenter}"""

    private fun touch(label: String) = compose.onNodeWithContentDescription(label).performClick()

    @Test fun addsAnAntennaAndSaysWhatItNeeds() {
        open("antennas")
        see("n2k.1")
        touch("Add to Antennas")
        // The new antenna opens on a page of its own. Saving is the form's.
        see("Antenna 2")
        see("Starboard")
        assertEquals(false, isThere("Save"))
        touch("Back")
        compose.onNodeWithText("Save").performClick()
        see("Choose a source")
        compose.onNodeWithText("Choose a source").assertIsDisplayed()
        assertEquals(emptyList<String>(), saves.toList())
        row("Antenna 2").performClick()
        see("Choose a source")
        row("Source").performClick()
        see("n2k.2")
        compose.onNodeWithText("n2k.2").performClick()
        // It is called by its source once it has one.
        compose.onNodeWithContentDescription("Remove n2k.2").assertExists()
        // The back button of the phone leaves the antenna, not the form.
        compose.runOnIdle { back.onBackPressed() }
        see("n2k.1")
        assertEquals(false, isThere("Leave without saving?"))
        compose.onNodeWithText("Save").performClick()
        compose.waitUntil(10_000) { session.housekeeping.value.waitingForRestart == "GPS antennas" }
        val sent = listOf(sensor("gnss1", "n2k.1", "4", "-0.5"), sensor("gnss2", "n2k.2", "null", "null")).joinToString(",")
        assertEquals("""PUT /signalk/v2/api/vessels/self/sensors/gnss {"correction":"off","sensors":[$sent]}""", saves.single())
    }

    @Test fun changesAnAntennaOnItsOwnPage() {
        open("antennas")
        see("n2k.1")
        row("n2k.1").performClick()
        see("Port")
        see("0.5")
        field("From the bow (m)").performTextReplacement("-3")
        touch("Back")
        compose.onNodeWithText("Save").performClick()
        see("Must be >= 0")
        row("n2k.1").performClick()
        field("From the bow (m)").performTextReplacement("3")
        touch("Back")
        compose.onNodeWithText("Save").performClick()
        compose.waitUntil(10_000) { saves.isNotEmpty() }
        assertEquals("""PUT /signalk/v2/api/vessels/self/sensors/gnss {"correction":"off","sensors":[${sensor("gnss1", "n2k.1", "3", "-0.5")}]}""", saves.single())
    }

    @Test fun removesAnAntenna() {
        open("antennas")
        see("n2k.1")
        row("n2k.1").performClick()
        touch("Remove n2k.1")
        compose.waitUntil(5_000) { !isThere("n2k.1") }
        assertEquals("Nothing is sent until it is saved", emptyList<String>(), saves.toList())
        compose.onNodeWithText("Save").assertIsEnabled().performClick()
        compose.waitUntil(10_000) { saves.isNotEmpty() }
        assertEquals("""PUT /signalk/v2/api/vessels/self/sensors/gnss {"correction":"off","sensors":[]}""", saves.single())
    }

    @Test fun aSaveThatSignalKDidNotAnswerKeepsWhatWasChanged() {
        open("antennas")
        see("n2k.1")
        row("n2k.1").performClick()
        field("From the bow (m)").performTextReplacement("3")
        touch("Back")
        for (other in listOf("<!doctype html><title>Marina</title>", """{"error":"upstream unavailable"}""")) {
            saved = other
            compose.onNodeWithText("Save").performClick()
            see("Couldn’t save")
            see("Signal K answered with something else.")
            compose.onNodeWithText("OK").performClick()
            compose.onNodeWithText("Save").assertIsEnabled()
        }
        row("n2k.1").performClick()
        see("3")
    }

    @Test fun putsTheAntennasInAnotherOrder() {
        val first = sensor("gnss1", "n2k.1", "4", "null")
        val second = sensor("gnss2", "n2k.2", "2", "null")
        antennas = """{"correction":"off","sensors":[$first,$second]}"""
        open("antennas")
        see("n2k.2")
        val moves = row("n2k.2").fetchSemanticsNode().config[SemanticsActions.CustomActions]
        assertEquals(listOf("Move up"), moves.map { it.label })
        compose.runOnUiThread { moves.single().action() }
        compose.onNodeWithText("Save").performClick()
        compose.waitUntil(10_000) { saves.isNotEmpty() }
        assertEquals("""PUT /signalk/v2/api/vessels/self/sensors/gnss {"correction":"off","sensors":[$second,$first]}""", saves.single())
    }

    @Test fun saysWhyTheAntennasDidNotLoad() {
        loading = 500
        open("antennas")
        see("Couldn’t load the antennas")
        see("Disk unreadable")
        loading = 200
        compose.onNodeWithText("Try again").performClick()
        see("n2k.1")
    }

    @Test fun aListOfReceiversThatDidNotComeOpensNoForm() {
        listing = 500
        sources = """{"message":"Broken"}"""
        open("antennas")
        see("Couldn’t load the antennas")
        see("Broken")
        listing = 200
        compose.onNodeWithText("Try again").performClick()
        see("Signal K answered with something else.")
        see("Couldn’t load the antennas")
        sources = "[]"
        compose.onNodeWithText("Try again").performClick()
        see("n2k.1")
    }

    @Test fun anAnswerThatIsNotAboutAntennasOpensNoForm() {
        val kept = antennas
        antennas = """{"error":"upstream unavailable"}"""
        open("antennas")
        see("Couldn’t load the antennas")
        compose.onNodeWithContentDescription("Add to Antennas").assertDoesNotExist()
        compose.onNodeWithText("Save").assertIsNotEnabled()
        antennas = kept
        compose.onNodeWithText("Try again").performClick()
        see("n2k.1")
    }

    @Test fun aChoiceWithADefaultOffersNothingElse() {
        open("antennas")
        see("n2k.1")
        for ((title, other) in listOf("Reported position" to "Both, as separate sources", "Side" to "Starboard")) {
            if (title == "Side") row("n2k.1").performClick()
            row(title).performClick()
            see(other)
            assertEquals(title, false, isThere("Not set"))
            compose.onNodeWithText(other).performClick()
            compose.waitForIdle()
        }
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
        assertEquals(false, isThere("Background"))
        // Security is one of the web's only.
        assertEquals(false, isThere("Security"))
        for (drawn in listOf("Boat", "GPS antennas", "Users", "Devices", "Source priority", "Units")) {
            scrollTo(drawn)
            row(drawn).assertExists()
        }
        scrollTo("Connections")
        row("Connections").performClick()
        see("plotter")
        assertEquals(Screen.Connections, navigator.current)
        row("plotter").performClick()
        see("Enabled")
        compose.runOnIdle { navigator.open(Screen.ConnectionSettings("1", "plotter")) }
        see("Connection method")
        compose.runOnIdle { navigator.back(); navigator.back(); navigator.back() }
        see("Data timeouts")
        scrollTo("Data timeouts")
        row("Data timeouts").performClick()
        see("Other vessels")
        assertEquals(Screen.Form("timeouts"), navigator.current)
    }

    @Test fun thePagesTheAppDrawsAreThereWithoutAnAnswerAboutTheWebUI() {
        isCutOff = true
        val navigator = openTheBoatsPage()
        see("GPS antennas")
        for (web in listOf("Background", "Security")) assertEquals(false, isThere(web))
        scrollTo("Connections")
        row("Connections").assertExists()
        for (web in listOf("History", "Network", "Server log", "Standard admin UI")) assertEquals(false, isThere(web))
        scrollTo("Data timeouts")
        row("Data timeouts").performClick()
        see("Other vessels")
        assertEquals(null, session.home.value.hasWebUI)
        assertEquals(Screen.Form("timeouts"), navigator.current)
    }

    @Test fun noSettingsAreListedWhileTheBoatIsAskedAboutTheWebUI() {
        val answer = CountDownLatch(1).also { hold = it }
        openTheBoatsPage()
        compose.waitUntil(10_000) { asked.count == 0L && session.state.value.access?.isAdmin == true }
        compose.waitForIdle()
        for (words in listOf("GPS antennas", "Users", "Background", "Standard admin UI")) assertEquals(false, isThere(words))
        answer.countDown()
        see("Background")
    }
}
