package io.openwaters.signalk

import android.app.Application
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.test.core.app.ApplicationProvider
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.server.Clients
import io.openwaters.signalk.server.SavedServer
import io.openwaters.signalk.server.ServerStore
import io.openwaters.signalk.server.Servers
import java.util.concurrent.CopyOnWriteArrayList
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
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Answering an alarm and a request for access, from the pages of the app. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class AnsweringTest {
    @get:Rule val compose = createComposeRule()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val boat = MockWebServer()
    private val answers = CopyOnWriteArrayList<String>()
    @Volatile private var acknowledging = 200
    @Volatile private var requests = """[{"requestId":"1","accessIdentifier":"abc","accessDescription":"Galley tablet","requestedPermissions":true,"permissions":"readwrite"}]"""
    @Volatile private var isAcknowledged = false
    @Volatile private var isSilenced = false
    @Volatile private var level = "emergency"
    private val sockets = CopyOnWriteArrayList<WebSocket>()

    @After fun close() {
        scope.cancel()
        boat.close()
    }

    private fun json(body: String, status: Int = 200) = MockResponse(status, headersOf("Content-Type", "application/json"), body)

    private fun mob() = """{"context":"vessels.urn:wren","updates":[{"${'$'}source":"gps","timestamp":"2026-06-01T10:00:00Z","values":[{"path":"notifications.mob",
        "value":{"state":"$level","id":"7","method":["sound"],"message":"","status":{"canAcknowledge":true,"canSilence":true,"silenced":$isSilenced,"acknowledged":$isAcknowledged}}}]}]}"""

    private fun answer(request: RecordedRequest, login: String): MockResponse {
        val path = request.url.encodedPath
        if (request.method != "GET") answers += "$path ${request.body?.utf8().orEmpty()}".trim()
        return when {
            path == "/signalk" -> json("""{"endpoints":{"v1":{}}}""")
            path == "/signalk/v1/stream" -> MockResponse.Builder().webSocketUpgrade(object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: okhttp3.Response) {
                    webSocket.send("""{"name":"signalk-server","self":"vessels.urn:wren"}""")
                }
                override fun onMessage(webSocket: WebSocket, text: String) {
                    if ("requestId" !in text) return
                    sockets += webSocket
                    webSocket.send(mob())
                    webSocket.send("""{"requestId":"all-notified","state":"COMPLETED","statusCode":404}""")
                }
            }).build()
            path == "/skServer/loginStatus" -> json(login)
            path == "/signalk/v2/api/notifications/7/acknowledge" -> {
                isAcknowledged = acknowledging == 200
                if (isAcknowledged) sockets.forEach { it.send(mob()) }
                json("{}", acknowledging)
            }
            path == "/signalk/v2/api/notifications/7/silence" -> {
                isSilenced = true
                sockets.forEach { it.send(mob()) }
                json("{}")
            }
            path == "/skServer/security/access/requests" -> json(requests)
            path.startsWith("/skServer/security/access/requests/") -> json("\"Request updated\"").also { requests = "[]" }
            path == "/signalk/v1/api/vessels/self" -> json("{}")
            else -> json("{}", 404)
        }
    }

    private fun arrive(login: String = """{"status":"loggedIn","authenticationRequired":true,"userLevel":"admin","username":"skipper"}""") {
        boat.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = answer(request, login)
        }
        boat.start()
        val url = boat.url("/").toString().removeSuffix("/")
        val servers = Servers(object : ServerStore {
            override fun load() = listOf(SavedServer(id = "0", self = "urn:wren", name = "Wren", addresses = listOf(url)))
            override fun save(servers: List<SavedServer>) = Unit
            override var openId: String? = "0"
        }, Clients(), scope).apply { isRunning = true }
        val alerts = Alerts(ApplicationProvider.getApplicationContext()) {}
        compose.setContent { SignalKTheme(Look.LIGHT) { MainScreen(servers, alerts, rememberNavigator(), Appearance.LIGHT) {} } }
        compose.onNodeWithText("Notifications").performClick()
        see("Man overboard")
    }

    private fun isThere(words: String) = compose.onAllNodes(hasText(words, substring = true)).fetchSemanticsNodes().isNotEmpty()
    private fun see(words: String) = compose.waitUntil(10_000) { isThere(words) }
    private fun button(words: String) = compose.onNode(hasText(words) and hasClickAction() and !SemanticsMatcher.keyIsDefined(SemanticsActions.CustomActions))

    @Test fun aSwipeShowsTheAnswerAndATouchSendsIt() {
        arrive()
        compose.onNodeWithText("Man overboard").performTouchInput { swipeLeft() }
        see("Acknowledge")
        assertEquals(emptyList<String>(), answers.toList())
        compose.onNode(hasText("Acknowledge") and hasClickAction()).performClick()
        see("acknowledged")
        assertEquals(listOf("/signalk/v2/api/notifications/7/acknowledge"), answers.toList())
        compose.waitUntil(5_000) { !isThere("Acknowledge") }
    }

    @Test fun anAlarmHasBothAnswersAndSilenceLeavesTheOther() {
        level = "alarm"
        arrive()
        compose.onNodeWithText("Man overboard").performTouchInput { swipeLeft() }
        see("Silence")
        see("Acknowledge")
        compose.onNodeWithText("Man overboard").performClick()
        see("Silence")
        button("Silence").performClick()
        see("Alarm · silenced")
        assertEquals(listOf("/signalk/v2/api/notifications/7/silence"), answers.toList())
        compose.waitUntil(5_000) { !isThere("Silence") }
        see("Acknowledge")
    }

    @Test fun anAlarmsPageSaysWhyAnAnswerDidNotCount() {
        acknowledging = 404
        arrive()
        compose.onNodeWithText("Man overboard").performClick()
        see("Acknowledge")
        button("Acknowledge").performClick()
        see("Couldn’t acknowledge it. It may have ended, or been answered somewhere else.")
        acknowledging = 200
        button("Acknowledge").performClick()
        see("acknowledged")
        assertEquals(false, isThere("Couldn’t"))
    }

    @Test fun aRequestStartsWithWhatWasAskedFor() {
        arrive()
        see("Galley tablet wants access")
        see("Access requests")
        compose.onNodeWithText("Galley tablet wants access").performClick()
        see("Approve")
        see("Never expires")
        compose.onNodeWithText("Read and write").performClick()
        see("Read only")
        compose.onNodeWithText("Read only").performClick()
        see("Can see the boat’s data")
        compose.onNodeWithText("Approve").performClick()
        compose.waitUntil(5_000) { !isThere("Galley tablet") && isThere("Man overboard") }
        assertEquals(listOf("""/skServer/security/access/requests/abc/approved {"permissions":"readonly","expiration":"NEVER"}"""), answers.toList())
    }

    @Test fun aVisitorHasNothingToAnswer() {
        arrive("""{"status":"notLoggedIn","authenticationRequired":true,"readOnlyAccess":true}""")
        assertEquals(false, isThere("wants access"))
        // A screen reader offers what a swipe does.
        compose.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsActions.CustomActions)).assertCountEquals(0)
        compose.onNodeWithText("Man overboard").performClick()
        compose.onNodeWithContentDescription("Back").assertExists()
        see("Emergency")
        assertEquals(false, isThere("Acknowledge"))
        assertEquals(false, isThere("Silence"))
    }
}
