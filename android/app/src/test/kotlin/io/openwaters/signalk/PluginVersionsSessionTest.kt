package io.openwaters.signalk

import android.app.Application
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import io.openwaters.signalk.core.PluginVersions
import io.openwaters.signalk.pages.PluginVersionsPage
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
import kotlinx.serialization.json.Json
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
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/** The page of a plugin's versions against a boat that answers for Signal K. npm is stood in for, and nothing is installed. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class PluginVersionsSessionTest {
    @get:Rule val compose = createComposeRule()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val boat = MockWebServer()
    private val installs = CopyOnWriteArrayList<String>()
    /** Holds the server's answer to an install back. */
    private val taken = CountDownLatch(1)
    @Volatile private var updates = ""
    private val asksOfNpm = AtomicInteger()
    private val left = AtomicInteger()
    private lateinit var servers: Servers
    private val session: Session get() = servers.all.value.single()
    private val npm = PluginVersions.from(Json.parseToJsonElement("""{"versions":{"1.3.0":{},"1.4.0":{},"1.5.0":{}},"dist-tags":{"latest":"1.5.0"}}"""))

    @After fun close() {
        taken.countDown()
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
        "/skServer/plugins" -> json("""[{"id":"wind","packageName":"signalk-wind","name":"Wind","version":"1.4.0","data":{"enabled":true},"schema":{}}]""")
        "/skServer/webapps" -> json("[]")
        "/skServer/appstore/available/" -> json(
            """{"available":[{"name":"signalk-wind","version":"1.5.0"}],"installed":[{"name":"signalk-wind","version":"1.5.0","installedVersion":"1.4.0"}],"updates":[$updates],"installing":[]}""",
        )
        "/skServer/appstore/plugin/signalk-wind" -> json("""{"name":"signalk-wind","requires":[]}""")
        "/skServer/appstore/install-with-deps" -> {
            installs += request.body!!.utf8()
            taken.await(20, TimeUnit.SECONDS)
            json("""{"queued":["signalk-wind"]}""")
        }
        // What Signal K says when npm has no log for a package.
        "/skServer/appstore/installLog/signalk-wind" -> json("""{"error":"No install log for signalk-wind"}""", 404)
        else -> json("{}", 404)
    }

    private fun arrive() {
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
            SignalKTheme(Look.LIGHT) {
                PluginVersionsPage(session, "signalk-wind", { left.incrementAndGet() }) {
                    asksOfNpm.incrementAndGet()
                    npm
                }
            }
        }
    }

    private fun see(words: String) = compose.waitUntil(20_000) { compose.onAllNodes(hasText(words)).fetchSemanticsNodes().isNotEmpty() }

    @Test fun asksTheServerForTheVersionThatWasChosenAndNothingElseMeanwhile() {
        arrive()
        see("1.5.0")
        compose.onNodeWithContentDescription("Install 1.5.0").performClick()
        see("Install Wind 1.5.0?")
        // The question's own button is the last one.
        compose.onAllNodesWithText("Install").onLast().performClick()
        compose.waitUntil(20_000) { installs.isNotEmpty() }
        assertEquals("""{"name":"signalk-wind","version":"1.5.0"}""", installs.single())
        // The session knows of the install before the server has answered, and the page takes no other.
        compose.waitUntil(20_000) { "signalk-wind" in session.installs.value }
        compose.onNodeWithContentDescription("Install 1.3.0").assertIsNotEnabled()
        assertEquals(0, left.get())
        taken.countDown()
        compose.waitUntil(20_000) { left.get() == 1 }
        assertEquals(1, installs.size)
    }

    @Test fun npmIsNotAskedAboutAPluginTheServerKeepsAtItsVersion() {
        updates = """{"name":"signalk-wind","version":"1.5.0","updateDisabled":true}"""
        arrive()
        see("Updates are disabled")
        compose.waitForIdle()
        assertEquals(0, asksOfNpm.get())
        assertEquals(emptyList<Any>(), compose.onAllNodes(hasContentDescription("Install 1.5.0")).fetchSemanticsNodes())
    }
}
