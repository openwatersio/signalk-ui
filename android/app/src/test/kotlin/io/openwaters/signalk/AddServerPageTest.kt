package io.openwaters.signalk

import android.app.Application
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.pages.AddServerPage
import io.openwaters.signalk.pages.anotherBoat
import io.openwaters.signalk.server.Clients
import io.openwaters.signalk.server.SavedServer
import io.openwaters.signalk.server.ServerStore
import io.openwaters.signalk.server.Servers
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.flowOf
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

/** A boat found on the network is the one that said it is there, and no other at its address. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class AddServerPageTest {
    @get:Rule val compose = createComposeRule()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val wren = MockWebServer()
    private val added = java.util.concurrent.CopyOnWriteArrayList<String>()
    private lateinit var servers: Servers

    @After fun close() {
        scope.cancel()
        wren.close()
    }

    /** Shows the page with one boat found, whose address Wren answers at. */
    private fun find(self: String?) {
        wren.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = when (request.url.encodedPath) {
                "/signalk" -> MockResponse(200, headersOf("Content-Type", "application/json"), """{"endpoints":{"v1":{}}}""")
                "/signalk/v1/stream" -> MockResponse.Builder().webSocketUpgrade(object : WebSocketListener() {
                    override fun onOpen(webSocket: WebSocket, response: Response) {
                        webSocket.send("""{"name":"signalk-server","self":"vessels.urn:wren"}""")
                    }
                }).build()
                else -> MockResponse(401, headersOf("Content-Type", "application/json"), "{}")
            }
        }
        wren.start()
        servers = Servers(object : ServerStore {
            private var saved = emptyList<SavedServer>()
            override fun load() = saved
            override fun save(servers: List<SavedServer>) { saved = servers }
            override var openId: String? = null
        }, Clients(), scope)
        val found = Nearby(listOf(NearbyBoat("Aurora", self, listOf(wren.url("/").toString().removeSuffix("/")))))
        compose.setContent {
            SignalKTheme(Look.LIGHT) { AddServerPage(servers, onBack = {}, nearby = { flowOf(found) }) { boat, _, _ -> added += boat } }
        }
        compose.waitUntil(10_000) { isThere("Aurora") }
        compose.onNodeWithText("Aurora").performClick()
    }

    private fun isThere(words: String) = compose.onAllNodes(hasText(words)).fetchSemanticsNodes().isNotEmpty()

    @Test fun refusesAnotherBoatAtTheAddress() {
        find("urn:aurora")
        compose.waitUntil(10_000) { isThere(anotherBoat("Aurora")) }
        assertEquals("This isn’t Aurora. Another boat answered at this address.", anotherBoat("Aurora"))
        assertEquals(emptyList<String>(), added.toList())
        assertEquals(emptyList<SavedServer>(), servers.all.value.map { it.saved.value })
    }

    @Test fun addsTheBoatThatSaidItIsThere() {
        find("urn:wren")
        compose.waitUntil(10_000) { added.isNotEmpty() }
        assertEquals("urn:wren", servers.all.value.single().saved.value.self)
    }

    @Test fun addsWhoeverAnswersForABoatThatNamedNoVessel() {
        find(null)
        compose.waitUntil(10_000) { added.isNotEmpty() }
        assertEquals("urn:wren", servers.all.value.single().saved.value.self)
    }
}
