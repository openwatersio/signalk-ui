package io.openwaters.signalk

import android.app.Application
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.pages.JoinPage
import io.openwaters.signalk.pages.Joining
import io.openwaters.signalk.server.Clients
import io.openwaters.signalk.server.PendingRequest
import io.openwaters.signalk.server.SavedServer
import io.openwaters.signalk.server.ServerStore
import io.openwaters.signalk.server.Servers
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
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The ways into a boat, against one that says who may do what. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class JoinPageTest {
    @get:Rule val compose = createComposeRule()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val boat = MockWebServer()
    @Volatile private var answer = """{"state":"PENDING"}"""
    @Volatile private var login = ""
    /** What someone sent to make the first admin. */
    @Volatile private var admin = ""
    private var timesDone = 0
    private var timesBack = 0

    @After fun close() {
        scope.cancel()
        boat.close()
    }

    private fun json(body: String, status: Int = 200) = MockResponse(status, headersOf("Content-Type", "application/json"), body)

    private fun arrive(loginStatus: String, joining: Joining = Joining.ADDED, request: String? = null) {
        login = loginStatus
        boat.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = when (request.url.encodedPath) {
                "/signalk" -> json("""{"endpoints":{"v1":{}}}""")
                "/signalk/v1/stream" -> MockResponse.Builder().webSocketUpgrade(object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: Response) {
                        webSocket.send("""{"name":"signalk-server","self":"vessels.urn:wren"}""")
                    }
                }).build()
                "/skServer/loginStatus" -> json("""{"status":"notLoggedIn",$login}""")
                "/skServer/enableSecurity" -> {
                    admin = request.body!!.utf8()
                    // The account is there all the same.
                    login = """"authenticationRequired":true"""
                    json("Unable to save security configuration change", 500)
                }
                "/signalk/v1/access/requests" -> json("""{"state":"PENDING","href":"/signalk/v1/requests/7"}""", 202)
                "/signalk/v1/requests/7" -> json(answer)
                else -> json("{}", 401)
            }
        }
        boat.start()
        val url = boat.url("/").toString().removeSuffix("/")
        val session = Servers(object : ServerStore {
            override fun load() = listOf(SavedServer(id = "0", self = "urn:wren", name = "Wren", addresses = listOf(url), request = request?.let { PendingRequest(url, "/signalk/v1/requests/7", "1", it) }))
            override fun save(servers: List<SavedServer>) = Unit
            override var openId: String? = "0"
        }, Clients(), scope).apply { isRunning = true }.all.value.single()
        compose.setContent { SignalKTheme(Look.LIGHT) { JoinPage(session, joining, onDone = { timesDone++ }, onBack = { timesBack++ }) } }
    }

    private fun isThere(words: String) = compose.onAllNodes(hasText(words)).fetchSemanticsNodes().isNotEmpty()
    private fun see(words: String) = compose.waitUntil(10_000) { isThere(words) }

    @Test fun aBoatAnyoneMayLookAtOffersAllThree() {
        arrive(""""authenticationRequired":true,"readOnlyAccess":true,"allowDeviceAccessRequests":true""")
        see("Request access")
        see("Connect to Wren")
        see("Sign in with a password")
        compose.onNodeWithText("Continue without signing in").performClick()
        assertEquals(1, timesDone)
    }

    @Test fun aLockedBoatOffersNoLooking() {
        arrive(""""authenticationRequired":true,"allowDeviceAccessRequests":true""")
        see("Request access")
        see("Sign in with a password")
        assertEquals(false, isThere("Continue without signing in"))
    }

    @Test fun aBoatThatTakesNoRequestsOffersNone() {
        arrive(""""authenticationRequired":true,"readOnlyAccess":true,"allowDeviceAccessRequests":false""")
        see("Continue without signing in")
        assertEquals(false, isThere("Request access"))
    }

    @Test fun aBoatWithoutAnyoneMakesTheFirstAdmin() {
        arrive(""""authenticationRequired":true,"allowDeviceAccessRequests":true,"noUsers":true,"securitySetupCodeRequired":true""")
        see("Create an admin account")
        assertEquals(false, isThere("Request access") || isThere("Sign in with a password") || isThere("Continue without signing in"))
        compose.onNodeWithText("User name").performTextInput("new")
        compose.onNodeWithText("Password").performTextInput("secret")
        compose.onNodeWithText("Enable security").assertIsNotEnabled()
        compose.onNodeWithText("Setup code").performTextInput("a1b2 ")
        compose.onNodeWithText("Enable security").performClick()
        see("Use a name other than “new”, without slashes")
        assertEquals("", admin)
        compose.onNodeWithText("User name").performTextReplacement("skipper ")
        compose.onNodeWithText("Enable security").performClick()
        // The page is for signing in from here on, and keeps what Signal K said.
        see("Sign in to Wren")
        see("Unable to save security configuration change")
        assertEquals("""{"userId":"skipper","password":"secret","setupCode":"a1b2"}""", admin)
        compose.onNodeWithContentDescription("Back").performClick()
        see("Sign in with a password")
        assertEquals(0, timesBack)
    }

    @Test fun anEarlierRequestCanStillBeTakenBackWhereNobodyHasAnAccount() {
        arrive(""""authenticationRequired":true,"readOnlyAccess":true,"noUsers":true""", Joining.CLOSED, request = "Pixel 10 31FA")
        see("Pixel 10 31FA")
        compose.onNodeWithText("Cancel request").performClick()
        see("Create an admin account")
    }

    @Test fun aBoatWithoutAnyoneThatAnyoneMayLookAtCanBeLookedAt() {
        arrive(""""authenticationRequired":true,"readOnlyAccess":true,"noUsers":true""")
        see("Create an admin account")
        compose.onNodeWithText("Continue without signing in").performClick()
        assertEquals(1, timesDone)
    }

    @Test fun aBoatWithSecurityOffAsksNothing() {
        arrive(""""authenticationRequired":false""")
        compose.waitUntil(5_000) { timesDone > 0 }
        assertEquals(false, isThere("Sign in with a password"))
    }

    @Test fun goingBackFromARequestCancelsItAndOffersTheOtherWays() {
        arrive(""""authenticationRequired":true,"allowDeviceAccessRequests":true""")
        see("Request access")
        compose.onNodeWithText("Request access").performClick()
        see("Waiting for approval")
        assertEquals(false, isThere("Continue while you wait"))
        compose.onNodeWithContentDescription("Back").performClick()
        see("Sign in with a password")
        assertEquals(0, timesBack)
        compose.onNodeWithContentDescription("Back").performClick()
        assertEquals(1, timesBack)
    }

    @Test fun someoneWhoMayLookGoesOnWhileTheRequestWaits() {
        arrive(""""authenticationRequired":true,"readOnlyAccess":true,"allowDeviceAccessRequests":true""")
        see("Request access")
        compose.onNodeWithText("Request access").performClick()
        see("Continue while you wait")
        compose.onNodeWithText("Continue while you wait").performClick()
        assertEquals(1, timesDone)
    }

    @Test fun aDeniedRequestSaysSoAndOffersAnother() {
        answer = """{"state":"COMPLETED","accessRequest":{"permission":"DENIED"}}"""
        arrive(""""authenticationRequired":true,"allowDeviceAccessRequests":true""")
        see("Request access")
        compose.onNodeWithText("Request access").performClick()
        see("An admin denied the request.")
        see("Request access")
    }
}
