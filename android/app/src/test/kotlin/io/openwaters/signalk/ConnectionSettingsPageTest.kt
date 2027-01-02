package io.openwaters.signalk

import android.app.Application
import androidx.activity.OnBackPressedDispatcher
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.compose.ui.platform.ViewRootForTest
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.text.TextLayoutResult
import androidx.test.core.app.ApplicationProvider
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.array
import io.openwaters.signalk.core.fields
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import io.openwaters.signalk.server.Clients
import io.openwaters.signalk.server.SavedServer
import io.openwaters.signalk.server.ServerStore
import io.openwaters.signalk.server.Servers
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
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
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** A connection's settings and the way back to its own page, against a boat that keeps what is saved. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class ConnectionSettingsPageTest {
    @get:Rule val compose = createComposeRule()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val boat = MockWebServer()
    private val saves = CopyOnWriteArrayList<String>()
    @Volatile private var list = """[{"id":"plotter","type":"NMEA0183","enabled":false,"logging":false,"options":{"type":"tcp","host":"10.0.0.5","port":10110,"talkerGroups":{"gps":["GP"]}}}]"""
    @Volatile private var refusal: String? = null
    /** What answers a save in place of Signal K. */
    @Volatile private var page: String? = null
    private val ports = CountDownLatch(1)
    /** Holds back the answer to a save. */
    @Volatile private var hold: CountDownLatch? = null
    private lateinit var back: OnBackPressedDispatcher
    private lateinit var navigator: Navigator

    @After fun close() {
        ports.countDown()
        hold?.countDown()
        scope.cancel()
        boat.close()
    }

    private fun json(body: String, status: Int = 200) = MockResponse(status, headersOf("Content-Type", "application/json"), body)

    private fun answer(request: RecordedRequest): MockResponse = when (val path = request.url.encodedPath) {
        "/signalk" -> json("""{"endpoints":{"v1":{}}}""")
        "/signalk/v1/stream" -> MockResponse.Builder().webSocketUpgrade(object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                webSocket.send("""{"name":"signalk-server","self":"vessels.urn:wren"}""")
            }
        }).build()
        "/skServer/loginStatus" -> json("""{"status":"loggedIn","authenticationRequired":true,"userLevel":"admin","username":"skipper"}""")
        "/ui/" -> json("<!doctype html>")
        "/skServer/providers" -> json(list)
        "/skServer/serialports" -> {
            ports.await(20, TimeUnit.SECONDS)
            json("""{"byId":["/dev/serial/by-id/gps"],"serialports":[{"path":"/dev/ttyUSB0"}]}""")
        }
        "/skServer/hasAnalyzer" -> json("true")
        else -> if (request.method == "PUT" && path.startsWith("/skServer/providers/")) save(path, request.body!!.utf8()) else json("{}", 404)
    }

    private fun save(path: String, body: String): MockResponse {
        val text = headersOf("Content-Type", "text/plain")
        hold?.await(20, TimeUnit.SECONDS)
        refusal?.let { return MockResponse(500, text, it) }
        page?.let { return MockResponse(200, headersOf("Content-Type", "text/html"), it) }
        saves += "$path $body"
        val saved = Json.parseToJsonElement(body)
        val (before, others) = Json.parseToJsonElement(list).array.partition { it["id"].string == path.substringAfterLast('/') }
        // As the server does: what is left out stays while the way of connecting does, apart from two lists.
        val kept = before.single()["options"].fields.takeIf { it["type"] == saved["options"]["type"] }.orEmpty() - setOf("talkerGroups", "nmea0183eventSentences")
        list = JsonArray(others + JsonObject(saved.fields - "originalId" + ("options" to JsonObject(kept + saved["options"].fields)))).toString()
        return MockResponse(200, text, "Connection updated")
    }

    /** Opens a connection's settings, with its own page behind them. */
    private fun open(id: String = "plotter", shows: String = "Connection method") {
        boat.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = answer(request)
        }
        boat.start()
        val url = boat.url("/").toString().removeSuffix("/")
        val servers = Servers(object : ServerStore {
            override fun load() = listOf(SavedServer(id = "0", self = "urn:wren", name = "Wren", addresses = listOf(url)))
            override fun save(servers: List<SavedServer>) = Unit
            override var openId: String? = "0"
        }, Clients(), scope).apply { isRunning = true }
        val alerts = Alerts(ApplicationProvider.getApplicationContext()) {}
        compose.setContent {
            back = LocalOnBackPressedDispatcherOwner.current!!.onBackPressedDispatcher
            SignalKTheme(Look.LIGHT) {
                navigator = rememberNavigator()
                MainScreen(servers, alerts, navigator, Appearance.LIGHT) {}
            }
        }
        compose.runOnIdle { navigator.go(Place.SETTINGS); navigator.open(Screen.Connections); navigator.open(Screen.Connection(id)) }
        see("Enabled")
        compose.runOnIdle { navigator.open(Screen.ConnectionSettings(id)) }
        see(shows)
    }

    private fun isThere(words: String) = compose.onAllNodes(hasText(words)).fetchSemanticsNodes().isNotEmpty()
    private fun see(words: String) = compose.waitUntil(10_000) { isThere(words) }
    private fun scrollTo(words: String) = compose.onNode(hasScrollToNodeAction()).performScrollToNode(hasText(words))
    private fun field(title: String) = compose.onNode(hasSetTextAction() and hasText(title))
    private fun row(title: String) = compose.onNode(hasClickAction() and hasText(title))
    private fun choose(title: String, choice: String) {
        scrollTo(title)
        row(title).performClick()
        see(choice)
        compose.onNode(hasClickAction() and hasText(choice)).performClick()
        compose.waitForIdle()
    }
    private fun save() = compose.onNodeWithText("Save").assertIsEnabled().performClick()
    private fun isAt(screen: Screen) = compose.waitUntil(10_000) { navigator.current == screen }
    private fun sent() = saves.single().let { it.substringBefore(' ') to Json.parseToJsonElement(it.substringAfter(' ')) }

    @Test fun savesOneSettingWithTheRestAsItWas() {
        open()
        assertFalse("Its own page has the switch", isThere("Enabled"))
        compose.onNodeWithText("Save").assertIsNotEnabled()
        field("Address").performTextReplacement("10.0.0.6")
        save()
        isAt(Screen.Connection("plotter"))
        val expected = """{"id":"plotter","enabled":false,"logging":false,"type":"NMEA0183","options":{"type":"tcp","host":"10.0.0.6","port":10110,"talkerGroups":{"gps":["GP"]}},"originalId":"plotter"}"""
        assertEquals("/skServer/providers/plotter" to Json.parseToJsonElement(expected), sent())
    }

    @Test fun anotherWayOfConnectingBringsUpItsOwnSettings() {
        open()
        field("Address").assertExists()
        choose("Connection method", "Serial port or USB")
        assertFalse(isThere("Address"))
        scrollTo("Baud rate")
        field("4800").assertExists()
        save()
        see("Enter a port")
        assertEquals(emptyList<String>(), saves.toList())
        // The ports can come late, which leaves what was typed.
        field("Port").performTextReplacement("/dev/tty")
        ports.countDown()
        compose.waitUntil(10_000) {
            if (!isThere("/dev/serial/by-id/gps")) field("Port").performClick()
            isThere("/dev/serial/by-id/gps")
        }
        field("/dev/tty").assertIsFocused()
        compose.onNodeWithText("/dev/serial/by-id/gps").performClick()
        save()
        isAt(Screen.Connection("plotter"))
        val expected = """{"id":"plotter","enabled":false,"logging":false,"type":"NMEA0183","options":{"type":"serial","device":"/dev/serial/by-id/gps","baudrate":4800},"originalId":"plotter"}"""
        assertEquals(Json.parseToJsonElement(expected), sent().second)
    }

    @Test fun anotherNameLeadsToTheConnectionUnderIt() {
        open()
        field("Name").performTextReplacement("my plotter")
        save()
        see("Use a name other than “new”, without spaces or dots")
        field("Name").performTextReplacement("chart")
        save()
        isAt(Screen.Connection("chart"))
        see("Enabled")
        assertFalse(isThere("There’s no such connection"))
        assertEquals("/skServer/providers/plotter", sent().first)
        compose.waitForIdle()
        assertEquals(listOf(Screen.Connections, Screen.Connection("chart")), navigator.behind.takeLast(2))
    }

    @Test fun anotherNameIsKeptWhenAnAlarmOpensBeforeItIsSaved() {
        open()
        val answer = CountDownLatch(1).also { hold = it }
        field("Name").performTextReplacement("chart")
        save()
        compose.runOnIdle { navigator.showNotifications("0") }
        compose.waitUntil(10_000) { !isThere("Connection method") }
        answer.countDown()
        compose.waitUntil(10_000) { saves.isNotEmpty() && Screen.Connection("plotter") !in settingsPages() }
        assertEquals(listOf(Screen.Connections, Screen.Connection("chart"), Screen.ConnectionSettings("chart")), settingsPages().takeLast(3))
        compose.runOnIdle { navigator.go(Place.SETTINGS) }
        see("Connection method")
        field("chart").assertExists()
        assertFalse(isThere("There’s no such connection"))
    }

    /** What is open under Settings, wherever someone is. */
    private fun settingsPages(): List<Screen> = compose.runOnIdle {
        val place = navigator.place
        navigator.go(Place.SETTINGS.takeIf { it != place } ?: return@runOnIdle navigator.behind)
        navigator.behind.also { navigator.go(place) }
    }

    @Test fun aTypeTheFormDoesNotHaveShowsItsNameAndKeepsItsOptions() {
        list = """[{"id":"shell","type":"Execute","enabled":true,"logging":false,"options":{"command":"ls"}}]"""
        open("shell", shows = "Execute")
        assertFalse("It has no way of connecting", isThere("Connection method"))
        row("Keep a data log").performClick()
        save()
        isAt(Screen.Connection("shell"))
        val expected = """{"id":"shell","enabled":true,"logging":true,"type":"Execute","options":{"command":"ls"},"originalId":"shell"}"""
        assertEquals(Json.parseToJsonElement(expected), sent().second)
    }

    @Test fun aSaveThatFailsSaysWhyAndKeepsWhatWasTyped() {
        open()
        refusal = "Unable to save to settings file"
        field("Address").performTextReplacement("10.0.0.6")
        save()
        see("Couldn’t save")
        see("Unable to save to settings file")
        compose.onNodeWithText("Close").performClick()
        field("10.0.0.6").assertExists()
        assertEquals(Screen.ConnectionSettings("plotter"), navigator.current)
        refusal = null
        save()
        isAt(Screen.Connection("plotter"))
    }

    @Test fun asksBeforeItLeavesWithChanges() {
        open()
        field("Network port").performTextReplacement("")
        compose.waitForIdle()
        compose.runOnUiThread { back.onBackPressed() }
        see("Leave without saving?")
        compose.onNodeWithText("Keep editing").performClick()
        // As it was is no change.
        field("Network port").performTextReplacement("10110")
        compose.onNodeWithText("Save").assertIsNotEnabled()
        field("Network port").performTextReplacement("")
        compose.onNodeWithContentDescription("Close").performClick()
        see("Leave without saving?")
        compose.onNodeWithText("Leave").performClick()
        isAt(Screen.Connection("plotter"))
        assertEquals(emptyList<String>(), saves.toList())
    }

    @Test fun whatSomeoneElseChangedMeanwhileStays() {
        open()
        field("Address").performTextReplacement("10.0.0.6")
        list = list.replace("10110", "2000").replace("\"enabled\":false", "\"enabled\":true")
        save()
        isAt(Screen.Connection("plotter"))
        val expected = """{"id":"plotter","enabled":true,"logging":false,"type":"NMEA0183","options":{"type":"tcp","host":"10.0.0.6","port":2000,"talkerGroups":{"gps":["GP"]}},"originalId":"plotter"}"""
        assertEquals(Json.parseToJsonElement(expected), sent().second)
    }

    @Test fun settingsThatDoNotGoWithSomeoneElsesAreNotSaved() {
        open()
        field("Network port").performTextReplacement("2000")
        list = list.replace("10.0.0.5", "")
        save()
        see("Enter an address")
        assertEquals(emptyList<String>(), saves.toList())
        assertEquals(Screen.ConnectionSettings("plotter"), navigator.current)
    }

    /** It has all it needs, and no address. */
    private val serial = """[{"id":"plotter","type":"NMEA0183","enabled":true,"logging":false,"options":{"type":"serial","device":"/dev/ttyUSB0","baudrate":4800}}]"""

    /** Saves while someone else has made the connection a serial one. */
    private fun saveOverSerial() {
        list = serial
        save()
        see("Couldn’t save")
        see("The connection has changed.")
        compose.onNodeWithText("Close").performClick()
        see("Serial port or USB")
        field("/dev/ttyUSB0").assertExists()
        assertFalse(isThere("Address"))
        assertEquals(emptyList<String>(), saves.toList())
        assertEquals(Screen.ConnectionSettings("plotter"), navigator.current)
    }

    @Test fun theFormShowsHowItConnectsByNowWhenSomeoneElseChangedThat() {
        open()
        field("Address").performTextReplacement("10.0.0.6")
        saveOverSerial()
        // The address is no setting of it, so nothing is left to save.
        compose.onNodeWithText("Save").assertIsNotEnabled()
    }

    @Test fun anotherNameIsSavedOnceTheFormShowsHowItConnectsByNow() {
        open()
        field("Address").performTextReplacement("10.0.0.6")
        field("Name").performTextReplacement("chart")
        saveOverSerial()
        field("chart").assertExists()
        save()
        isAt(Screen.Connection("chart"))
        val expected = """{"id":"chart","enabled":true,"logging":false,"type":"NMEA0183","options":{"type":"serial","device":"/dev/ttyUSB0","baudrate":4800},"originalId":"plotter"}"""
        assertEquals("/skServer/providers/plotter" to Json.parseToJsonElement(expected), sent())
    }

    @Test fun aWayOfConnectingChosenHereIsSavedOverSomeoneElses() {
        open()
        choose("Connection method", "Serial port or USB")
        field("Port").performTextReplacement("/dev/ttyUSB0")
        list = list.replace("\"tcp\"", "\"tcpserver\"")
        save()
        isAt(Screen.Connection("plotter"))
        assertEquals("serial", sent().second["options"]["type"].string)
    }

    @Test fun aPageInPlaceOfTheAnswerIsNoSave() {
        open()
        page = "<html>Sign in</html>"
        field("Name").performTextReplacement("chart")
        save()
        see("Couldn’t save")
        see("Signal K answered with something else.")
        assertEquals(Screen.ConnectionSettings("plotter"), navigator.current)
        assertEquals(listOf(Screen.Connections, Screen.Connection("plotter"), Screen.ConnectionSettings("plotter")), navigator.behind.takeLast(3))
    }

    @Test fun aChoiceWithADefaultCannotBeTakenBack() {
        list = """[{"id":"buddy","type":"SignalK","enabled":true,"logging":false,"options":{"type":"ws","host":"a","port":3000,"selfHandling":"useRemoteSelf"}}]"""
        open("buddy")
        scrollTo("Remote boat")
        row("Remote boat").performClick()
        compose.waitForIdle()
        assertTrue("The menu is open", compose.onAllNodes(hasClickAction() and hasText("Another boat")).fetchSemanticsNodes().isNotEmpty())
        assertFalse(isThere("Not set"))
    }

    private val buddy = """[{"id":"buddy","type":"SignalK","enabled":true,"logging":false,"options":{"type":"ws","host":"a","port":3000,"selfHandling":"useRemoteSelf","token":"abc"}}]"""
    private fun stored() = Json.parseToJsonElement(list).array.single()["options"]

    /** What the token's field has for the screen, and for a screen reader. */
    private fun assertTokenIsMasked(length: Int) {
        scrollTo("Authentication token")
        val node = field("Authentication token").assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Password)).fetchSemanticsNode()
        val drawn = mutableListOf<TextLayoutResult>()
        compose.runOnIdle { node.config[SemanticsActions.GetTextLayoutResult].action!!(drawn) }
        assertEquals("•".repeat(length), drawn.single().layoutInput.text.text)
        val read = compose.runOnIdle { (node.root as ViewRootForTest).view.accessibilityNodeProvider.createAccessibilityNodeInfo(node.id)!! }
        assertTrue(read.isPassword)
        assertEquals("•".repeat(length), read.text.toString())
    }

    @Test fun aStoredTokenIsMaskedAndStaysWithAnotherAddress() {
        list = buddy
        open("buddy")
        assertTokenIsMasked(3)
        scrollTo("Address")
        field("Address").performTextReplacement("b")
        assertTokenIsMasked(3)
        save()
        isAt(Screen.Connection("buddy"))
        assertEquals(listOf("b", "abc"), listOf("host", "token").map { stored()[it].string })
    }

    @Test fun aTokenSavedElsewhereIsSeenBeforeItGoesToAnotherAddress() {
        list = buddy.replace(""","token":"abc"""", "")
        open("buddy")
        field("Address").performTextReplacement("b")
        list = buddy
        save()
        see("The connection has changed.")
        compose.onNodeWithText("Close").performClick()
        assertEquals(emptyList<String>(), saves.toList())
        assertTokenIsMasked(3)
        field("Authentication token").performTextReplacement("")
        save()
        isAt(Screen.Connection("buddy"))
        assertEquals(listOf("b", ""), listOf("host", "token").map { stored()[it].string })
    }

    @Test fun aTokenTypedHereIsNotSentToAnAddressSavedElsewhere() {
        list = buddy.replace(""","token":"abc"""", "")
        open("buddy")
        scrollTo("Authentication token")
        field("Authentication token").performTextReplacement("mine")
        list = list.replace("\"host\":\"a\"", "\"host\":\"b\"")
        save()
        see("The connection has changed.")
        compose.onNodeWithText("Close").performClick()
        assertEquals(emptyList<String>(), saves.toList())
        scrollTo("Address")
        field("Address").assert(hasText("b"))
        assertTokenIsMasked(4)
        save()
        isAt(Screen.Connection("buddy"))
        assertEquals(listOf("b", "mine"), listOf("host", "token").map { stored()[it].string })
    }

    @Test fun anotherNameIsSavedAfterSomeoneElseAddedAToken() {
        list = buddy.replace(""","token":"abc"""", "")
        open("buddy")
        field("Name").performTextReplacement("friend")
        list = buddy
        save()
        isAt(Screen.Connection("friend"))
        assertEquals(listOf("a", "abc"), listOf("host", "token").map { stored()[it].string })
    }

    @Test fun aTokenThatIsClearedIsGone() {
        list = buddy
        open("buddy")
        scrollTo("Authentication token")
        field("Authentication token").performTextReplacement("")
        save()
        isAt(Screen.Connection("buddy"))
        assertEquals("", stored()["token"].string)
        // Without one, it can be asked for.
        see("Request access")
        scrollTo("Request access")
        row("Request access").performClick()
        assertEquals(Screen.Web("/settings/connections/buddy"), navigator.current)
    }

    @Test fun aConnectionThatIsGoneSaysSo() {
        open()
        compose.runOnIdle { navigator.back(); navigator.back(); navigator.open(Screen.ConnectionSettings("other")) }
        see("There’s no such connection")
        assertTrue(isThere("other"))
    }
}
