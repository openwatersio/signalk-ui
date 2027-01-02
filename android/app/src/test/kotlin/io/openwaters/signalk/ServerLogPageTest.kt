package io.openwaters.signalk

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import androidx.compose.ui.test.swipeUp
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.ServerLogging
import io.openwaters.signalk.core.text
import io.openwaters.signalk.pages.Answer
import io.openwaters.signalk.pages.DebugLoggingList
import io.openwaters.signalk.pages.DebugLoggingPage
import io.openwaters.signalk.pages.DebugSettings
import io.openwaters.signalk.pages.HeardLines
import io.openwaters.signalk.pages.ServerLogLines
import io.openwaters.signalk.pages.ServerLogPage
import io.openwaters.signalk.server.Clients
import io.openwaters.signalk.server.SavedServer
import io.openwaters.signalk.server.ServerError
import io.openwaters.signalk.server.ServerStore
import io.openwaters.signalk.server.Servers
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.Headers.Companion.headersOf
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class ServerLogPageTest {
    @get:Rule val compose = createComposeRule()

    private val did = mutableListOf<String>()
    private var answer = CompletableDeferred<Unit>()
    private var heard by mutableStateOf<HeardLines?>(HeardLines())
    private var debug by mutableStateOf<ServerLogging.Debug?>(ServerLogging.Debug())
    private var logsRequests by mutableStateOf<Boolean?>(true)
    private var parts by mutableStateOf<Answer<List<String>>?>(Answer.Known(listOf("signalk-server:api", "express:router")))

    private fun showLog() = compose.setContent {
        SignalKTheme(Look.LIGHT) {
            ServerLogLines(
                heard, debug, logsRequests, { did += "back" }, { did += "debug" },
                onLogRequests = { did += "log requests $it"; answer.await(); logsRequests = it }, onClear = { did += "clear"; answer.await() },
            )
        }
    }

    private lateinit var settings: DebugSettings
    private fun showParts() = compose.setContent {
        val scope = rememberCoroutineScope()
        settings = remember { DebugSettings(scope, { did += "remember $it"; answer.await() }, { did += it.text; answer.await() }).apply { hear(debug) } }
        SignalKTheme(Look.LIGHT) { DebugLoggingList(settings, parts, { did += "retry" }, { did += "back" }) }
    }
    private fun hear(debug: ServerLogging.Debug?) = compose.runOnIdle { settings.hear(debug) }

    private fun log(vararg texts: String) = compose.runOnIdle { for (text in texts) heard = heard!! + ServerLogging.Line("Jan 01 22:51:51", text) }
    private fun line(text: String) = compose.onNodeWithText("Jan 01 22:51:51  $text")
    private fun more() = compose.onNodeWithContentDescription("More").performClick()
    private fun requests() = compose.onNode(hasText("Log each request") and isToggleable())
    private fun part(name: String) = compose.onNode(hasText(name) and isToggleable())

    @Test fun nothingIsLoggedYet() {
        showLog()
        compose.mainClock.advanceTimeBy(500)
        compose.onNodeWithText("Nothing logged lately").assertIsDisplayed()
        compose.onNodeWithText("New messages appear here as they happen.").assertIsDisplayed()
        log("Started")
        line("Started").assertIsDisplayed()
        compose.onNodeWithText("Nothing logged lately").assertDoesNotExist()
    }

    @Test fun followsTheNewestUntilSomeoneScrollsUp() {
        heard = (1..ServerLogging.LIMIT).fold(HeardLines()) { all, it -> all + ServerLogging.Line("Jan 01 22:51:51", "line $it") }
        showLog()
        line("line 1000").assertIsDisplayed()
        // More than one can come before the page is drawn again, and the oldest go.
        log("line 1001", "line 1002")
        line("line 1002").assertIsDisplayed()
        val list = compose.onNode(hasScrollAction())
        // The bar covers the top of the list.
        list.performTouchInput { swipeDown(startY = centerY) }
        line("line 1002").assertDoesNotExist()
        val read = (1000 downTo 900).first { compose.onNodeWithText("Jan 01 22:51:51  line $it").runCatching { assertIsDisplayed() }.isSuccess } - 5
        val place = line("line $read").fetchSemanticsNode().positionInRoot
        log("line 1003")
        assertEquals(place, line("line $read").fetchSemanticsNode().positionInRoot)
        repeat(5) { list.performTouchInput { swipeUp(endY = centerY) } }
        line("line 1003").assertIsDisplayed()
        log("line 1004")
        line("line 1004").assertIsDisplayed()
    }

    @Test fun theMenuLeadsToDebugLogging() {
        showLog()
        more()
        compose.onNodeWithText("Useful when reporting a problem", substring = true).assertExists()
        debug = ServerLogging.Debug(listOf("a", "b"))
        compose.onNodeWithText("For 2 parts of Signal K", substring = true).assertExists()
        compose.onNodeWithText("Debug logging").performClick()
        assertEquals(listOf("debug"), did)
    }

    @Test fun loggingRequestsIsSavedAtOnce() {
        showLog()
        more()
        requests().assertIsOn().performClick()
        more()
        requests().assertIsOff().assertIsNotEnabled()
        answer.complete(Unit)
        requests().assertIsOff().assertIsEnabled()
        assertEquals(listOf("log requests false"), did)
    }

    @Test fun loggingRequestsGoesBackWhenItIsNotSaved() {
        showLog()
        more()
        requests().performClick()
        answer.completeExceptionally(ServerError(500, "Unable to save."))
        compose.onNodeWithText("Couldn’t change it").assertIsDisplayed()
        compose.onNodeWithText("Unable to save.").assertIsDisplayed()
        compose.onNodeWithText("Close").performClick()
        more()
        requests().assertIsOn()
    }

    @Test fun loggingRequestsWaitsUntilItIsKnown() {
        logsRequests = null
        showLog()
        more()
        requests().assertIsNotEnabled()
    }

    @Test fun clearingSaysOnlyTheServersWordsWhenItFails() {
        showLog()
        more()
        compose.onNodeWithText("Clear the log").performClick()
        assertEquals(listOf("clear"), did)
        answer.completeExceptionally(ServerError(500, "No."))
        compose.onNodeWithText("No.").assertIsDisplayed()
        compose.onNodeWithText("Couldn’t change it").assertDoesNotExist()
    }

    @Test fun aPartThatIsBeingChangedHoldsTheOthers() {
        debug = ServerLogging.Debug(listOf("by:hand"))
        showParts()
        part("by:hand").assertIsOn()
        part("express:router").assertIsOff().performClick()
        part("express:router").assertIsOn().assertIsNotEnabled()
        part("by:hand").assertIsNotEnabled()
        answer.completeExceptionally(ServerError(400, "No."))
        compose.onNodeWithText("Couldn’t change it").assertIsDisplayed()
        compose.onNodeWithText("Close").performClick()
        part("express:router").assertIsOff().assertIsEnabled()
        assertEquals(listOf("""{"value":"by:hand,express:router"}"""), did)
    }

    /** The server's word on a change comes on another connection, and can be later than the answer. */
    @Test fun aSecondChangeKeepsTheFirst() {
        answer.complete(Unit)
        showParts()
        part("express:router").performClick().assertIsOn().assertIsEnabled()
        part("signalk-server:api").performClick().assertIsOn()
        assertEquals(listOf("""{"value":"express:router"}""", """{"value":"express:router,signalk-server:api"}"""), did)
    }

    @Test fun aFailedChangeLeavesWhatTheServerSaidSince() {
        showParts()
        part("express:router").performClick()
        hear(ServerLogging.Debug(listOf("signalk-server:api")))
        answer.completeExceptionally(ServerError(400, "No."))
        compose.onNodeWithText("Close").performClick()
        part("signalk-server:api").assertIsOn()
        part("express:router").assertIsOff()
    }

    @Test fun nothingChangesOnceTheServerIsNotHeard() {
        val sockets = CopyOnWriteArrayList<WebSocket>()
        val boat = MockWebServer()
        boat.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = when (request.url.encodedPath) {
                "/signalk" -> json("""{"endpoints":{"v1":{}}}""")
                "/signalk/v1/stream" -> MockResponse.Builder().webSocketUpgrade(object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: okhttp3.Response) {
                        webSocket.send("""{"name":"signalk-server","self":"vessels.urn:wren"}""")
                        if (request.url.queryParameter("serverevents") == "all") sockets += webSocket
                    }
                }).build()
                "/skServer/loginStatus" -> json("""{"status":"notLoggedIn","authenticationRequired":false}""")
                "/skServer/debugKeys" -> json("""["express:router"]""")
                "/skServer/settings" -> json("""{"options":{}}""")
                else -> json("{}", 404)
            }
        }
        boat.start()
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        try {
            val servers = Servers(object : ServerStore {
                override fun load() = listOf(SavedServer(id = "0", self = "urn:wren", name = "Wren", addresses = listOf(boat.url("/").toString().removeSuffix("/"))))
                override fun save(servers: List<SavedServer>) = Unit
                override var openId: String? = "0"
            }, Clients(), scope).apply { isRunning = true }
            val session = servers.open.value!!
            var isLog by mutableStateOf(false)
            compose.setContent {
                SignalKTheme(Look.LIGHT) { if (isLog) ServerLogPage(session, {}, {}) else DebugLoggingPage(session) {} }
            }
            fun until(what: () -> Boolean) = compose.waitUntil(10_000) { what() }
            fun can(words: String) = compose.onAllNodes(hasText(words) and isToggleable() and isEnabled()).fetchSemanticsNodes().isNotEmpty()
            val said = """{"type":"DEBUG_SETTINGS","data":{"debugEnabled":"express:router","rememberDebug":false}}"""

            until { sockets.size == 1 }
            sockets[0].send(said)
            until { can("express:router") }
            sockets[0].close(1001, null)
            until { !can("express:router") }
            part("express:router").assertIsNotEnabled()
            until { sockets.size == 2 }
            part("express:router").assertIsNotEnabled()
            sockets[1].send(said)
            until { can("express:router") }

            isLog = true
            until { sockets.size == 3 }
            more()
            fun says(words: String) = compose.onAllNodes(hasText(words)).fetchSemanticsNodes().isNotEmpty()
            until { says("Useful when reporting a problem") }
            sockets[2].send(said)
            until { says("For 1 part of Signal K") }
            sockets[2].close(1001, null)
            until { says("Useful when reporting a problem") }
            // Whether each request is logged is read and saved without the stream.
            until { can("Log each request") }
        } finally {
            scope.cancel()
            boat.close()
        }
    }

    private fun json(body: String, status: Int = 200) = MockResponse(status, headersOf("Content-Type", "application/json"), body)

    @Test fun nothingChangesBeforeTheServerHasSaidWhatIsOn() {
        debug = null
        showParts()
        part("Keep logging after a restart").assertIsNotEnabled()
        part("express:router").assertIsNotEnabled()
        hear(ServerLogging.Debug(isRemembered = true))
        part("express:router").assertIsEnabled()
        part("Keep logging after a restart").assertIsOn().performClick().assertIsOff()
        assertEquals(listOf("remember false"), did)
    }

    @Test fun searchNarrowsTheParts() {
        showParts()
        compose.onNode(hasSetTextAction()).performClick().performTextReplacement("API")
        part("signalk-server:api").assertIsDisplayed()
        part("express:router").assertDoesNotExist()
        part("Keep logging after a restart").assertDoesNotExist()
        // What was above the field is gone, and typing goes on.
        compose.onNode(hasSetTextAction()).assertIsFocused()
        compose.onNodeWithContentDescription("Clear").performClick()
        part("Keep logging after a restart").assertIsDisplayed()
        part("express:router").assertIsDisplayed()
    }

    @Test fun partsThatCannotBeLoadedCanBeTriedAgain() {
        parts = Answer.Failed("Can’t reach Signal K.")
        showParts()
        compose.onNodeWithText("Couldn’t load the parts of Signal K").assertIsDisplayed()
        compose.onNodeWithText("Try again").performClick()
        assertEquals(listOf("retry"), did)
        parts = null
        part("Keep logging after a restart").assertIsDisplayed()
    }
}
