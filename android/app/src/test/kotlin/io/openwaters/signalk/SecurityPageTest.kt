package io.openwaters.signalk

import android.app.Application
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import androidx.test.core.app.ApplicationProvider
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.server.Clients
import io.openwaters.signalk.server.SavedServer
import io.openwaters.signalk.server.ServerStore
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.Session
import java.util.concurrent.CopyOnWriteArrayList
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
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

/** The Security page as the app opens it, against a boat without the web UI that keeps what it is sent. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class SecurityPageTest {
    @get:Rule val compose = createComposeRule()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val boat = MockWebServer()
    private val sent = CopyOnWriteArrayList<String>()
    @Volatile private var login = ON
    @Volatile private var users = """[{"userId":"skipper","type":"admin"}]"""
    @Volatile private var config = """{"allow_readonly":true,"expiration":"1d","devices":[],"secret":"kept"}"""
    @Volatile private var hasBackup = false
    @Volatile private var backupStatus = 200
    /** What refuses a change, in the server's words. */
    @Volatile private var refusal: String? = null
    @Volatile private var refusalStatus = 401
    /** Whether the reply to enabling security gets lost on the way. */
    @Volatile private var losesReply = false
    private lateinit var servers: Servers
    private lateinit var navigator: Navigator
    private val session: Session get() = servers.all.value.single()

    @After fun close() {
        scope.cancel()
        boat.close()
    }

    private fun json(body: String, status: Int = 200) = MockResponse(status, headersOf("Content-Type", "application/json"), body)

    private fun answer(request: RecordedRequest): MockResponse {
        if (request.method != "GET") {
            refusal?.let { return json(it, refusalStatus) }
            // A request that is sent again finds it enabled.
            if (login == ENABLED) return json("Security already enabled", 403)
            sent += "${request.method} ${request.url.encodedPath} ${request.body!!.utf8()}"
            if (losesReply) {
                login = ENABLED
                return MockResponse.Builder().onResponseStart(SocketEffect.CloseSocket()).build()
            }
            if (request.url.encodedPath == "/skServer/disableSecurity") {
                users = "[]"
                hasBackup = true
            }
            return json("\"Saved\"")
        }
        return when (request.url.encodedPath) {
            "/signalk" -> json("""{"endpoints":{"v1":{}}}""")
            "/signalk/v1/stream" -> MockResponse.Builder().webSocketUpgrade(object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    webSocket.send("""{"name":"signalk-server","self":"vessels.urn:wren"}""")
                }
            }).build()
            "/skServer/loginStatus" -> json(login)
            "/skServer/security/users" -> json(users)
            "/skServer/security/config" -> json(config)
            "/skServer/security/hasBackup" -> if (backupStatus == 200) json("""{"hasBackup":$hasBackup}""") else json("Disk unreadable", backupStatus)
            else -> json("{}", 404)
        }
    }

    private fun open(start: Screen = Screen.Form("security")) {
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
        val alerts = Alerts(ApplicationProvider.getApplicationContext()) {}
        compose.setContent {
            navigator = rememberNavigator()
            SignalKTheme(Look.LIGHT) { MainScreen(servers, alerts, navigator, Appearance.LIGHT) {} }
        }
        compose.runOnIdle { navigator.go(Place.SETTINGS); navigator.open(Screen.Boat); navigator.open(start) }
    }

    private fun isThere(words: String) = compose.onAllNodes(hasText(words, substring = true)).fetchSemanticsNodes().isNotEmpty()
    private fun see(words: String) = compose.waitUntil(10_000) { isThere(words) }
    private fun field(label: String) = compose.onNode(hasSetTextAction() and hasText(label))
    private fun control(words: String): SemanticsNodeInteraction = compose.onNode(hasClickAction() and hasText(words))
    private fun waitsForARestart() = compose.waitUntil(10_000) { session.housekeeping.value.waitingForRestart == "Security" }

    private fun askToDisable() {
        see("Session expiration")
        compose.onNode(hasScrollToNodeAction()).performScrollToNode(hasText("Disable security"))
        control("Disable security").performClick()
        see("Disable security?")
    }

    @Test fun opensFromTheBoatsPageAndSavesWhatChanged() {
        open(Screen.Boat)
        see("Standard admin UI")
        control("Security").performClick()
        see("Session expiration")
        assertEquals(Screen.Form("security"), navigator.current)
        control("Allow anyone to view data").assertIsOn().performClick()
        control("Save").performClick()
        compose.waitUntil(10_000) { sent.isNotEmpty() }
        assertEquals("""PUT /skServer/security/config {"allow_readonly":false,"expiration":"1d","secret":"kept"}""", sent.single())
    }

    @Test fun aSaveIsRefusedOnceSomeoneDisabledSecurity() {
        open()
        see("Session expiration")
        users = "[]"
        hasBackup = true
        control("Allow anyone to view data").performClick()
        control("Save").performClick()
        see("Security will be disabled when Signal K restarts")
        assertEquals("The form is gone", false, isThere("Session expiration"))
        assertEquals(false, isThere("Disable security"))
        assertEquals(false, isThere("Couldn’t save"))
        assertEquals(emptyList<String>(), sent.toList())
    }

    @Test fun disablesWithAPassword() {
        refusal = "Invalid username or password"
        open()
        askToDisable()
        control("Disable").assertIsNotEnabled()
        field("Password").performTextInput("wrong")
        control("Disable").performClick()
        see("That password isn’t right.")
        refusal = null
        field("Password").performTextReplacement("right")
        control("Disable").performClick()
        see("Security will be disabled when Signal K restarts")
        assertEquals("""POST /skServer/disableSecurity {"username":"skipper","password":"right"}""", sent.single())
        waitsForARestart()
        assertEquals("Nothing is left to save", false, isThere("Session expiration"))
    }

    @Test fun aSaveThatFailsOtherwiseKeepsTheForm() {
        refusal = "Changed by another admin"
        refusalStatus = 409
        open()
        see("Session expiration")
        control("Allow anyone to view data").performClick()
        control("Save").performClick()
        see("Couldn’t save")
        see("Changed by another admin")
        control("OK").performClick()
        see("Session expiration")
    }

    @Test fun theQuestionGoesOnceSomeoneElseDisabledSecurity() {
        open()
        askToDisable()
        users = "[]"
        hasBackup = true
        field("Password").performTextInput("right")
        control("Disable").performClick()
        see("Security will be disabled when Signal K restarts")
        assertEquals(emptyList<String>(), sent.toList())
    }

    /** Only the check before it says that security is off already. */
    @Test fun theServersOwnConflictIsShown() {
        refusal = "Changed by another admin"
        refusalStatus = 409
        open()
        askToDisable()
        field("Password").performTextInput("right")
        control("Disable").performClick()
        see("Changed by another admin")
        assertEquals(false, isThere("Security will be disabled"))
    }

    @Test fun cancelingDisablesNothing() {
        open()
        askToDisable()
        control("Cancel").performClick()
        compose.waitUntil(5_000) { !isThere("Disable security?") }
        assertEquals(emptyList<String>(), sent.toList())
    }

    @Test fun whoeverHasNoPasswordCantDisableIt() {
        users = """[{"userId":"skipper","type":"admin","isOIDC":true}]"""
        open()
        see("Session expiration")
        compose.onNode(hasScrollToNodeAction()).performScrollToNode(hasText("Allowed websites"))
        assertEquals(false, isThere("Disable security"))
    }

    @Test fun saysThatTheSettingsAreFixed() {
        config = """{"immutableConfig":true}"""
        open()
        see("These settings are fixed")
        see("Signal K was started with its admin set from outside, so security can’t be changed here.")
        assertEquals(false, isThere("Session expiration"))
    }

    @Test fun saysThatSecurityIsBeingDisabled() {
        users = "[]"
        hasBackup = true
        open()
        see("Security will be disabled when Signal K restarts")
        assertEquals(false, isThere("Session expiration"))
    }

    @Test fun saysThatSecurityWasEnabled() {
        login = ENABLED
        open()
        see("Security will be enabled when Signal K restarts")
        see("Signal K can’t restart itself until security is enabled, so restart it the way you normally do. Then sign in.")
    }

    @Test fun theFirstAdminEnablesIt() {
        login = OFF
        open()
        see("You’ll be the first admin.")
        assertEquals("There is nobody to go back to", false, isThere("Use an earlier admin"))
        control("Enable security").performScrollTo().performClick()
        see("Enter a username")
        see("Enter a password")
        field("Username").performTextInput("new")
        control("Enable security").performScrollTo().performClick()
        see("Use a name other than “new”, without slashes")
        field("Username").performTextReplacement("anna ")
        field("Password").performTextInput("secret")
        control("Allow anyone to view data").performScrollTo().assertIsOn().performClick()
        assertEquals(emptyList<String>(), sent.toList())
        refusal = "Disk full"
        control("Enable security").performScrollTo().performClick()
        see("Couldn’t enable security. Disk full")
        refusal = null
        control("Enable security").performScrollTo().performClick()
        see("Then sign in as anna.")
        assertEquals("""POST /skServer/enableSecurity {"userId":"anna","password":"secret","allow_readonly":false}""", sent.single())
        waitsForARestart()
    }

    @Test fun anEarlierAdminEnablesIt() {
        login = OFF
        hasBackup = true
        refusal = "Invalid username or password"
        open()
        see("Security is disabled")
        control("Start over with a new admin").performClick()
        see("You’ll be the first admin.")
        control("Use an earlier admin").performScrollTo().performClick()
        compose.waitUntil(5_000) { !isThere("You’ll be the first admin.") }
        control("Enable security").assertIsNotEnabled()
        field("Username").performTextInput("skipper")
        field("Password").performTextInput("secret")
        control("Enable security").assertIsEnabled().performClick()
        see("Invalid username or password")
        refusal = null
        control("Enable security").performClick()
        see("Then sign in as skipper.")
        assertEquals("""POST /skServer/enableSecurity {"restore":true,"username":"skipper","password":"secret"}""", sent.single())
        waitsForARestart()
    }

    private fun isEnabledAllTheSame() {
        see("Security will be enabled when Signal K restarts")
        assertEquals(false, isThere("Couldn’t enable security"))
        assertEquals(false, isThere("already enabled"))
        assertEquals(1, sent.size)
        waitsForARestart()
    }

    @Test fun theFirstAdminsLostReplyIsNoFailure() {
        login = OFF
        losesReply = true
        open()
        see("You’ll be the first admin.")
        field("Username").performTextInput("anna")
        field("Password").performTextInput("secret")
        control("Enable security").performScrollTo().performClick()
        isEnabledAllTheSame()
    }

    @Test fun anEarlierAdminsLostReplyIsNoFailure() {
        login = OFF
        hasBackup = true
        losesReply = true
        open()
        see("Security is disabled")
        field("Username").performTextInput("skipper")
        field("Password").performTextInput("secret")
        control("Enable security").performClick()
        isEnabledAllTheSame()
    }

    @Test fun triesAgainWhenTheServerCouldNotSay() {
        login = OFF
        backupStatus = 500
        open()
        see("Couldn’t load the security settings")
        see("Disk unreadable")
        backupStatus = 200
        control("Try again").performClick()
        see("You’ll be the first admin.")
    }

    @Test fun theUsersPageLeadsHereWhileSecurityIsOff() {
        login = OFF
        open(Screen.Users)
        see("Security is disabled")
        control("Enable security").performClick()
        see("You’ll be the first admin.")
        assertEquals(Screen.Form("security"), navigator.current)
    }

    private companion object {
        const val ON = """{"status":"loggedIn","authenticationRequired":true,"userLevel":"admin","username":"skipper"}"""
        const val ENABLED = """{"status":"notLoggedIn","authenticationRequired":false,"securityWasEnabled":true}"""
        const val OFF = """{"status":"notLoggedIn","authenticationRequired":false}"""
    }
}
