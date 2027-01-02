package io.openwaters.signalk

import android.app.Application
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import androidx.test.core.app.ApplicationProvider
import coil3.ImageLoader
import androidx.compose.ui.test.junit4.v2.createComposeRule
import io.openwaters.signalk.pages.PluginAboutPage
import io.openwaters.signalk.core.Look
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
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The page about a plugin against a boat that answers for Signal K. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class PluginAboutSessionTest {
    @get:Rule val compose = createComposeRule()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val boat = MockWebServer()
    @Volatile private var hasStore = false
    private lateinit var servers: Servers
    private val session: Session get() = servers.all.value.single()

    @After fun close() {
        scope.cancel()
        boat.close()
    }

    private fun json(body: String, status: Int = 200) = MockResponse(status, headersOf("Content-Type", "application/json"), body)

    private fun answer(request: RecordedRequest): MockResponse = when (request.url.encodedPath) {
        "/signalk" -> json("""{"endpoints":{"v1":{}}}""")
        "/signalk/v1/stream" -> MockResponse.Builder().webSocketUpgrade(object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                webSocket.send("""{"name":"signalk-server","self":"vessels.urn:wren"}""")
            }
        }).build()
        "/skServer/loginStatus" -> json("""{"status":"loggedIn","authenticationRequired":true,"userLevel":"admin","username":"skipper"}""")
        "/skServer/plugins" -> json("[]")
        "/skServer/webapps" -> json("[]")
        "/skServer/appstore/available/" ->
            if (hasStore) json("""{"available":[{"name":"signalk-tides","version":"1.0.0","description":"Tide tables"}],"installed":[],"updates":[],"installing":[]}""")
            else json("""{"message":"npm is away"}""", 503)
        "/skServer/appstore/plugin/signalk-tides" -> json("""{"name":"signalk-tides"}""")
        else -> json("{}", 404)
    }

    private fun see(words: String) = compose.waitUntil(20_000) { compose.onAllNodes(hasText(words)).fetchSemanticsNodes().isNotEmpty() }

    @Test fun pullingDownAsksTheStoreAgainAboutAPluginTheBoatDoesNotHave() {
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
            // The app's frame watches what Signal K needs an admin for on every page, which is what reads the boat's plugins.
            session.housekeeping.collectAsState()
            SignalKTheme(Look.LIGHT) { PluginAboutPage(session, "signalk-tides", ImageLoader(ApplicationProvider.getApplicationContext()), {}, {}) }
        }
        // The store couldn't be read, so nothing is known of it.
        see("Not found")
        hasStore = true
        compose.onNodeWithText("Not found").performTouchInput { swipeDown(endY = centerY + 1500f) }
        see("Tide tables")
    }
}
