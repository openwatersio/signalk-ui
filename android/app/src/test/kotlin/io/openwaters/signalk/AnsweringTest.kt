package io.openwaters.signalk

import android.content.res.Configuration
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.hasAnyDescendant
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.swipeUp
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.test.DeviceConfigurationOverride
import androidx.compose.ui.test.WindowSize
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.swipe
import androidx.compose.ui.unit.Dp
import android.app.Application
import android.os.Looper
import android.view.View
import android.webkit.ValueCallback
import androidx.activity.OnBackPressedDispatcher
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.TouchInjectionScope
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotDisplayed
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onLast
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.height
import androidx.compose.ui.unit.width
import androidx.test.core.app.ApplicationProvider
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.pages.FullScreen
import io.openwaters.signalk.pages.Leaving
import io.openwaters.signalk.server.Clients
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.SavedServer
import io.openwaters.signalk.server.ServerStore
import io.openwaters.signalk.server.Servers
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import mockwebserver3.Dispatcher
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import mockwebserver3.RecordedRequest
import okhttp3.Headers.Companion.headersOf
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
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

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
    @Volatile private var plugins: String? = null
    @Volatile private var installing = "[]"
    @Volatile private var dismissed = "{}"
    @Volatile private var dismissing = 200
    @Volatile private var hasAlarm = true
    @Volatile private var canClear = false
    @Volatile private var clearing = 200
    /** Whether the boat still has it as acknowledged when asked, whatever it sent before. */
    @Volatile private var isStillAcknowledged = true
    @Volatile private var id = "7"
    @Volatile private var acknowledgedAt = "2026-06-01T10:01:00Z"
    /** Signal K keeps the time of the last acknowledgement on one that got worse. */
    @Volatile private var keepsTheTime = false
    /** What the boat says when asked about it, where that isn't what it last sent. */
    @Volatile private var asked: String? = null
    /** Happens when the boat is asked about it, before its answer gets here. */
    @Volatile private var onAsked: (() -> Unit)? = null
    private val asks = AtomicInteger()
    @Volatile private var hasWebUI = true
    @Volatile private var webapps = 200
    @Volatile private var installed = "[]"
    @Volatile private var canRestart = true
    /** What the web saved of Home for whoever is signed in. */
    @Volatile private var home = "{}"
    /** And for everyone. */
    @Volatile private var everyones = "{}"
    /** What the boat reports, apart from notifications. */
    @Volatile private var reports = "{}"
    @Volatile private var saving = 200
    /** What saving the dashboards of whoever is signed in answers, where it isn't the same. */
    @Volatile private var savingOwn: Int? = null
    private val full = FullScreen()
    private val leaving = Leaving()
    /** The last question about the page that got an answer. */
    private var answered: ValueCallback<String>? = null
    private lateinit var back: OnBackPressedDispatcher
    private var size by mutableStateOf(DpSize(411.dp, 891.dp))
    private lateinit var navigator: Navigator
    private lateinit var servers: Servers
    private val sockets = CopyOnWriteArrayList<WebSocket>()

    @After fun close() {
        scope.cancel()
        boat.close()
    }

    private fun json(body: String, status: Int = 200) = MockResponse(status, headersOf("Content-Type", "application/json"), body)

    private fun mob() = """{"context":"vessels.urn:wren","updates":[{"${'$'}source":"gps","timestamp":"2026-06-01T10:00:00Z","values":[{"path":"notifications.mob",
        "value":{"state":"$level","id":"$id","method":["sound"],"message":"","status":${status()}}}]}]}"""

    private fun status(isAcknowledged: Boolean = this.isAcknowledged) =
        """{"canAcknowledge":true,"canSilence":true,"canClear":$canClear,"silenced":$isSilenced,"acknowledged":$isAcknowledged${if (isAcknowledged || keepsTheTime) ""","acknowledgedAt":"$acknowledgedAt"""" else ""}}"""

    private fun answer(request: RecordedRequest, login: String): MockResponse {
        val path = request.url.encodedPath
        if (request.method != "GET") answers += "$path ${request.body?.utf8().orEmpty()}".trim()
        return when {
            path == "/signalk" -> json("""{"endpoints":{"v1":{}}}""")
            path == "/signalk/v1/stream" -> MockResponse.Builder().webSocketUpgrade(object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: okhttp3.Response) {
                    webSocket.send("""{"name":"signalk-server","self":"vessels.urn:wren"}""")
                    if (request.url.queryParameter("serverevents") == "all") webSocket.send("""{"type":"PROVIDERSTATUS","data":[]}""")
                }
                override fun onMessage(webSocket: WebSocket, text: String) {
                    if ("requestId" !in text) return
                    sockets += webSocket
                    if (hasAlarm) webSocket.send(mob())
                    webSocket.send("""{"requestId":"all-notified","state":"COMPLETED","statusCode":404}""")
                }
            }).build()
            path == "/skServer/plugins" && plugins != null -> json(plugins!!)
            path == "/skServer/webapps" -> json(installed, webapps)
            path == "/signalk/v1/applicationData/user/signalk-ui/1.0.0" -> json(home)
            path == "/signalk/v1/applicationData/global/signalk-ui/1.0.0" -> json(everyones)
            path.endsWith("/signalk-ui/1.0.0/home/pages") -> {
                val status = savingOwn?.takeIf { "/user/" in path } ?: saving
                if (status != 200) return json("""{"message":"Disk full"}""", status)
                val kept = """{"home":{"pages":${request.body?.utf8()}}}"""
                if ("/user/" in path) home = kept else everyones = kept
                json("\"ApplicationData saved\"")
            }
            path == "/ui/" && hasWebUI -> json("<!doctype html>")
            path == "/skServer/appstore/available/" -> json("""{"available":[],"installed":[],"updates":[],"installing":$installing,"storeAvailable":true}""")
            path == "/signalk/v1/applicationData/global/signalk-ui-failing-addons/1.0.0" -> {
                if (request.method != "GET" && dismissing != 200) return json("""{"message":"Disk full"}""", dismissing)
                if (request.method != "GET") dismissed = """{"cantRun wasm":{"at":"2026-06-01T10:00:00Z"}}"""
                json(dismissed)
            }
            path == "/skServer/restart" && !canRestart -> json("""{"message":"Disk full"}""", 500).newBuilder().headersDelay(2, TimeUnit.SECONDS).build()
            path == "/skServer/restart" -> json("\"Restarting...\"")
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
            path == "/signalk/v2/api/notifications/7" && request.method == "GET" -> {
                asks.incrementAndGet()
                val answer = asked ?: """{"value":{"state":"$level","id":"7","status":${status(isAcknowledged && isStillAcknowledged)}}}"""
                val then = onAsked
                then?.invoke()
                when {
                    !hasAlarm -> json("{}", 404)
                    then != null -> json(answer).newBuilder().headersDelay(500, TimeUnit.MILLISECONDS).build()
                    else -> json(answer)
                }
            }
            path == "/signalk/v2/api/notifications/7" -> {
                if (clearing == 200) {
                    hasAlarm = false
                    sockets.forEach { it.send(mob().replace(""""state":"$level"""", """"state":"normal"""")) }
                }
                json("{}", clearing)
            }
            path == "/skServer/security/access/requests" -> json(requests)
            path.startsWith("/skServer/security/access/requests/") -> json("\"Request updated\"").also { requests = "[]" }
            path == "/signalk/v1/api/vessels/self" -> json(reports)
            else -> json("{}", 404)
        }
    }

    private fun arrive(login: String = """{"status":"loggedIn","authenticationRequired":true,"userLevel":"admin","username":"skipper"}""", first: String = "Man overboard", turns: Boolean = false) {
        boat.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest) = answer(request, login)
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
            back = LocalOnBackPressedDispatcherOwner.current!!.onBackPressedDispatcher
            navigator = rememberNavigator()
            val app = @Composable { SignalKTheme(Look.LIGHT) { MainScreen(servers, alerts, navigator, Appearance.LIGHT, full = full, leaving = leaving) {} } }
            if (turns) DeviceConfigurationOverride(DeviceConfigurationOverride.WindowSize(size), app) else app()
        }
        // A dashboard that arrives moves the places in the menu, and a touch would miss the one it was for. A locked boat has none.
        compose.waitUntil(10_000) { servers.open.value!!.run { !home.value.isLoading || state.value.connection == Connection.LOCKED } }
        go("Notifications")
        see(first)
    }

    private val isPhone get() = RuntimeEnvironment.getApplication().resources.configuration.orientation == Configuration.ORIENTATION_PORTRAIT

    /** Touches a place in the menu at the side. On a phone that is the bell in the corner, or the menu under a dashboard. */
    private fun go(place: String) {
        // A dashboard can have the same name, and comes before it.
        if (!isPhone) return compose.onAllNodes(hasText(place) and hasClickAction()).onLast().performClick().let { }
        if (place == "Notifications") return compose.onNodeWithContentDescription(place).performClick().let { }
        while (navigator.current.let { it != Screen.Home && it !is Screen.Dashboard }) {
            compose.runOnIdle { navigator.back() }
            compose.waitForIdle()
        }
        compose.onNodeWithContentDescription("Menu").performClick()
        button(place).performClick()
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

    private val clears = listOf("/signalk/v2/api/notifications/7")
    private fun arriveAcknowledged() {
        level = "alarm"
        canClear = true
        isAcknowledged = true
        requests = "[]"
        arrive()
    }
    /** Not far enough to do anything but show what is behind the row. */
    private fun swipeALittle() = compose.onNodeWithText("Man overboard").performTouchInput { swipeLeft(centerX + 80.dp.toPx(), centerX - 60.dp.toPx()) }

    @Test fun aShortSwipeShowsClearAndATouchClears() {
        arriveAcknowledged()
        swipeALittle()
        see("Clear")
        compose.waitForIdle()
        assertEquals(emptyList<String>(), answers.toList())
        compose.onNode(hasText("Clear") and hasClickAction()).performClick()
        compose.waitUntil(10_000) { !isThere("Man overboard") }
        assertEquals(clears, answers.toList())
    }

    @Test fun aLongSwipeClears() {
        arriveAcknowledged()
        compose.onNodeWithText("Man overboard").performTouchInput { swipeLeft() }
        compose.waitUntil(10_000) { !isThere("Man overboard") }
        assertEquals(clears, answers.toList())
    }

    @Test fun aLongSwipeOnlyShowsTheAnswersToOneThatWaits() {
        level = "alarm"
        canClear = true
        arrive()
        compose.onNodeWithText("Man overboard").performTouchInput { swipeLeft() }
        see("Acknowledge")
        compose.waitForIdle()
        assertEquals(false, isThere("Clear"))
        assertEquals(emptyList<String>(), answers.toList())
    }

    @Test fun oneTheBoatDoesNotLetAnyoneClearHasNoClear() {
        level = "alarm"
        isAcknowledged = true
        arrive()
        compose.onNodeWithText("Man overboard").performTouchInput { swipeLeft() }
        compose.waitForIdle()
        assertEquals(false, isThere("Clear"))
        compose.onAllNodes(hasContentDescription("More")).assertCountEquals(0)
        assertEquals(emptyList<String>(), answers.toList())
    }

    @Test fun oneThatGotWorseIsNotCleared() {
        arriveAcknowledged()
        isStillAcknowledged = false
        compose.onNodeWithText("Man overboard").performTouchInput { swipeLeft() }
        see("Couldn’t clear it. It may have ended, or been answered somewhere else.")
        assertEquals(emptyList<String>(), answers.toList())
        see("Man overboard")
    }

    private fun clearAll() {
        compose.onNodeWithContentDescription("More").performClick()
        // It is off until the boat has answered the last one.
        compose.waitUntil(10_000) { compose.onAllNodes(hasText("Clear all") and isEnabled()).fetchSemanticsNodes().isNotEmpty() }
        compose.onNodeWithText("Clear all").performClick()
    }

    @Test fun oneThatGotWorseWhileTheBoatWasAskedIsNotCleared() {
        arriveAcknowledged()
        // The answer was on its way when it got worse, and Signal K keeps the time on it.
        onAsked = {
            isAcknowledged = false
            keepsTheTime = true
            level = "emergency"
            sockets.forEach { it.send(mob()) }
        }
        asked = """{"value":{"state":"alarm","id":"7","status":${status()}}}"""
        clearAll()
        see("Couldn’t clear it. It may have ended, or been answered somewhere else.")
        assertEquals(emptyList<String>(), answers.toList())
        see("Emergency")
    }

    @Test fun oneIsNotClearedWhenTheBoatWentAwayWhileItWasAsked() {
        arriveAcknowledged()
        // What was heard last stays on screen, and may no longer be so.
        onAsked = { sockets.forEach { it.close(1001, null) } }
        clearAll()
        see("Couldn’t clear it. Can’t reach Signal K.")
        assertEquals(emptyList<String>(), answers.toList())
    }

    @Test fun oneAcknowledgedAgainSinceIsNotCleared() {
        arriveAcknowledged()
        asked = """{"value":{"state":"alarm","id":"7","status":${status().replace(acknowledgedAt, "2026-06-01T10:05:00Z")}}}"""
        clearAll()
        see("Couldn’t clear it. It may have ended, or been answered somewhere else.")
        assertEquals(emptyList<String>(), answers.toList())
    }

    @Test fun oneThatHasEndedNeedsNoClear() {
        arriveAcknowledged()
        asked = """{"value":{"state":"normal","id":"7","status":${status()}}}"""
        clearAll()
        compose.waitUntil(10_000) { asks.get() == 1 }
        hasAlarm = false
        clearAll()
        compose.waitUntil(10_000) { asks.get() == 2 }
        compose.waitForIdle()
        assertEquals(false, isThere("Couldn’t clear"))
        assertEquals(emptyList<String>(), answers.toList())
    }

    /** As far as [part] of the row, with a finger that goes slowly and lifts. */
    private fun swipe(part: Float, lifts: Boolean = true, then: TouchInjectionScope.() -> Unit = {}) =
        compose.onNodeWithText("Man overboard").performTouchInput {
            down(Offset(right - 8.dp.toPx(), centerY))
            // The first of it only tells a swipe from a touch.
            moveBy(Offset(-viewConfiguration.touchSlop, 0f))
            repeat(10) { moveBy(Offset(-width * part / 10, 0f), 50) }
            then()
            if (lifts) up()
        }

    @Test fun aSwipeShortOfHalfTheRowOnlyShowsClear() {
        arriveAcknowledged()
        swipe(0.45f)
        see("Clear")
        compose.waitForIdle()
        assertEquals(emptyList<String>(), answers.toList())
        assertEquals(0, asks.get())
    }

    @Test fun aSwipePastHalfTheRowClears() {
        arriveAcknowledged()
        swipe(0.55f)
        compose.waitUntil(10_000) { !isThere("Man overboard") }
        assertEquals(clears, answers.toList())
    }

    @Test fun aSwipeTheSystemTookAwayDoesNotClear() {
        arriveAcknowledged()
        swipe(0.8f, lifts = false) { cancel() }
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(2_000)
        assertEquals(0, asks.get())
        assertEquals(emptyList<String>(), answers.toList())
        see("Man overboard")
    }

    @Test fun aSwipeASecondFingerJoinedDoesNotClear() {
        arriveAcknowledged()
        swipe(0.8f, lifts = false) {
            // On what is left of the row, since Clear is under the middle by now.
            down(1, Offset(left + 8.dp.toPx(), centerY))
            up(1)
            up(0)
        }
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(2_000)
        assertEquals(0, asks.get())
        assertEquals(emptyList<String>(), answers.toList())
    }

    @Test fun aSwipeIsForTheOneItBeganOn() {
        arriveAcknowledged()
        swipeALittle()
        see("Clear")
        // Another was raised at the same path.
        id = "8"
        sockets.forEach { it.send(mob()) }
        compose.waitUntil(10_000) { !isThere("Clear") }
        swipeALittle()
        see("Clear")
        // It got worse, so the same touch would acknowledge it.
        isAcknowledged = false
        keepsTheTime = true
        sockets.forEach { it.send(mob()) }
        compose.waitUntil(10_000) { !isThere("Clear") }
        compose.waitForIdle()
        assertEquals(false, isThere("Acknowledge"))
        assertEquals(emptyList<String>(), answers.toList())
    }

    @Test fun anOpenSwipeClosesWhenItGetsWorse() {
        level = "alarm"
        arrive()
        compose.onNodeWithText("Man overboard").performTouchInput { swipeLeft() }
        see("Acknowledge")
        level = "emergency"
        sockets.forEach { it.send(mob()) }
        see("Emergency")
        compose.waitUntil(10_000) { !isThere("Acknowledge") }
        assertEquals(emptyList<String>(), answers.toList())
    }

    @Test fun clearAllIsInTheMenuAndSaysWhatItCouldNot() {
        arriveAcknowledged()
        clearing = 500
        clearAll()
        see("Couldn’t clear it")
        clearing = 200
        clearAll()
        compose.waitUntil(10_000) { !isThere("Man overboard") }
        assertEquals(clears + clears, answers.toList())
        compose.onAllNodes(hasContentDescription("More")).assertCountEquals(0)
    }

    @Test fun anAcknowledgedAlarmsPageHasClearInWords() {
        arriveAcknowledged()
        compose.onNodeWithText("Man overboard").performClick()
        see("Clear")
        // It takes no press at first, where Acknowledge was a moment ago.
        button("Clear").performClick()
        compose.waitForIdle()
        assertEquals(emptyList<String>(), answers.toList())
        compose.mainClock.advanceTimeBy(1_100)
        button("Clear").performClick()
        see("This has ended")
        assertEquals(clears, answers.toList())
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

    @Config(qualifiers = "w320dp-h640dp-port")
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    @Test fun aSmallScreenWithLargeTextPutsBothAnswersUnderTheTitle() {
        RuntimeEnvironment.setFontScale(1.5f)
        level = "alarm"
        arrive()
        see("Galley tablet wants access")
        val before = compose.onNode(hasText("Man overboard"), useUnmergedTree = true).getBoundsInRoot()
        compose.onNodeWithText("Man overboard").performTouchInput { swipeLeft() }
        see("Silence")
        compose.waitForIdle()
        val title = compose.onNode(hasText("Man overboard"), useUnmergedTree = true).getBoundsInRoot()
        val (silence, acknowledge) = listOf("Silence", "Acknowledge").map { compose.onNode(hasText(it) and hasClickAction()).getBoundsInRoot() }
        assertEquals(before, title)
        assertTrue("$silence under $title", title.bottom <= silence.top && silence.right <= acknowledge.left)
        assertTrue("$silence, $acknowledge", listOf(silence, acknowledge).all { it.height >= 47.dp && it.width > 100.dp })
    }

    @Test fun aFailedDismissalSaysWhy() {
        needMuch()
        dismissing = 500
        hasAlarm = false
        requests = "[]"
        arrive(first = "$longName can’t run")
        seeAll(2)
        compose.onNodeWithText("$longName can’t run").performTouchInput { swipeLeft() }
        see("Dismiss")
        compose.onNode(hasText("Dismiss") and hasClickAction()).performClick()
        see("Couldn’t dismiss it. Disk full")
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

    private val longName = "Weather Forecast Plus"
    private fun needMuch() {
        plugins = """[{"id":"wasm","packageName":"wasm","name":"$longName","version":"1.0.0","type":"wasm","state":"disabled","data":{}}]"""
        installing = """[{"name":"wind","displayName":"Wind"}]"""
    }

    /** Each row comes from an answer of its own, and moves those below it. A touch meanwhile would miss the one it was for. */
    private fun seeAll(count: Int) =
        listOf("Man overboard", "Galley tablet wants access", "Restart Signal K to finish", "can’t run").takeLast(count).forEach(::see)

    @Test fun whatSignalKNeedsComesAfterTheBoatAndRequests() {
        needMuch()
        arrive()
        seeAll(4)
        val tops = listOf("Man overboard", "Galley tablet wants access", "Restart Signal K to finish", "$longName can’t run")
            .map { compose.onNodeWithText(it).getBoundsInRoot().top }
        assertEquals(tops.sorted(), tops)
    }

    @Test fun theKindsHaveNoHeadings() {
        needMuch()
        arrive()
        seeAll(4)
        listOf("Boat", "Access requests", "Signal K").forEach { compose.onAllNodes(hasText(it)).assertCountEquals(0) }
    }

    // Only this mode knows how wide words are.
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    @Test fun aSwipedTitleStaysWholeBesideDismiss() {
        needMuch()
        hasAlarm = false
        requests = "[]"
        arrive(first = "$longName can’t run")
        seeAll(2)
        val title = compose.onNode(hasText("$longName can’t run"), useUnmergedTree = true)
        val before = title.getBoundsInRoot()
        compose.onNodeWithText("$longName can’t run").performTouchInput { swipeLeft() }
        see("Dismiss")
        compose.waitForIdle()
        val after = title.getBoundsInRoot()
        assertEquals(before.left, after.left)
        assertTrue("$before to $after", after.height > before.height)
        assertTrue(after.right <= compose.onNode(hasText("Dismiss") and hasClickAction()).getBoundsInRoot().left)
        assertEquals(emptyList<String>(), answers.toList())
        compose.onNode(hasText("Dismiss") and hasClickAction()).performClick()
        compose.waitUntil(5_000) { !isThere("can’t run") }
        // The row goes before the boat is asked.
        compose.waitUntil(5_000) { answers.isNotEmpty() }
        assertTrue(answers.single().startsWith("/signalk/v1/applicationData/global/signalk-ui-failing-addons/1.0.0"))
    }

    @Test fun aNoticesPageDismissesWithoutASwipe() {
        needMuch()
        dismissing = 500
        arrive()
        seeAll(4)
        compose.onNodeWithText("$longName can’t run").performClick()
        see("WebAssembly is disabled")
        // It is there once the app knows the boat has the page it leads to.
        compose.waitUntil(10_000) { compose.onAllNodes(hasText("Plugins") and hasClickAction()).fetchSemanticsNodes().isNotEmpty() }
        compose.onNode(hasText("Dismiss") and hasClickAction()).performClick()
        see("Couldn’t dismiss it. Disk full")
        dismissing = 200
        compose.onNode(hasText("Dismiss") and hasClickAction()).performClick()
        compose.waitUntil(10_000) { navigator.current == Screen.Notifications && !isThere("can’t run") }
        see("Man overboard")
    }

    @Test fun aRestartAsksFirst() {
        needMuch()
        arrive()
        seeAll(4)
        compose.onNodeWithText("Restart Signal K to finish").performClick()
        see("Restart Signal K?")
        assertEquals(emptyList<String>(), answers.toList())
        compose.onNode(hasText("Restart") and hasClickAction()).performClick()
        see("Restarting Signal K…")
        assertEquals("/skServer/restart", answers.single())
    }

    private fun openBoat() {
        go("Settings")
        compose.onNode(hasText("Wren") and hasClickAction()).performClick()
    }

    /** Waits for it too. What is below the screen isn't drawn, so [see] can't. */
    private fun scrollTo(words: String) {
        val list = compose.onNode(hasScrollToNodeAction()).assertExists()
        compose.waitUntil("$words is in the list", 10_000) {
            try {
                list.performScrollToNode(hasText(words))
                true
            } catch (_: AssertionError) {
                false
            }
        }
    }

    @Test fun anAdminHasTheBoatsSettingsAndCanRestartIt() {
        arrive()
        openBoat()
        see("GPS antennas")
        scrollTo("Up to date")
        scrollTo("Restart Signal K")
        compose.onNodeWithText("Restart Signal K").performClick()
        see("Restart Signal K?")
        compose.onNode(hasText("Restart") and hasClickAction()).performClick()
        see("Restarting Signal K…")
        assertEquals("/skServer/restart", answers.single())
    }

    @Test fun aRestartThatFailsSaysSoOnAnyPage() {
        canRestart = false
        arrive()
        openBoat()
        scrollTo("Restart Signal K")
        compose.onNodeWithText("Restart Signal K").performClick()
        compose.onNode(hasText("Restart") and hasClickAction()).performClick()
        go("Data")
        see("Couldn’t restart Signal K")
    }

    @Test fun withSecurityDisabledNobodySignsInAndSignalKCantRestartItself() {
        arrive("""{"status":"notLoggedIn","authenticationRequired":false}""")
        openBoat()
        see("Security is disabled, so nobody signs in")
        see("GPS antennas")
        scrollTo("Server features")
        for (words in listOf("Users", "Restart Signal K", "Sign in")) assertEquals(false, isThere(words))
    }

    @Test fun withoutTheWebUITheSettingsAreInTheStandardOne() {
        hasWebUI = false
        arrive()
        openBoat()
        see("Standard admin UI")
        assertEquals(false, isThere("GPS antennas"))
    }

    @Test fun someoneWhoIsNoAdminHasNoneOfTheBoatsSettings() {
        arrive("""{"status":"loggedIn","authenticationRequired":true,"userLevel":"readwrite","username":"crew"}""")
        openBoat()
        compose.waitForIdle()
        for (words in listOf("GPS antennas", "Standard admin UI")) assertEquals(false, isThere(words))
    }

    @Test fun nothingRestartsWhileAnotherInstalls() {
        needMuch()
        installing = """[{"name":"wind","displayName":"Wind"},{"name":"moon","displayName":"Moon","isInstalling":true}]"""
        arrive()
        see("can’t run")
        assertEquals(false, isThere("Restart Signal K"))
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

    private fun dashboards(vararg names: String) {
        home = """{"home":{"pages":[{"items":[]},${names.joinToString(",") { """{"name":"$it","items":[]}""" }}]}}"""
    }

    /** A dashboard takes the place in the menu that this one had, under a finger that is already down. */
    private fun touchWhileADashboardArrives(place: String, vararg names: String) {
        assertFalse(isThere("Passage"))
        button(place).performTouchInput { down(center) }
        dashboards(*names)
        runBlocking { servers.open.value!!.reloadHome() }
        see("Passage")
        button(place).performTouchInput { up() }
        compose.waitForIdle()
    }

    @Test @Config(qualifiers = "w900dp-h411dp-land")
    fun aTouchOnTheRailStaysWithItsPlace() {
        arrive()
        touchWhileADashboardArrives("Data", "Passage")
        assertEquals(Place.DATA, navigator.place)
    }

    @Test fun aTouchInTheListOfDashboardsStaysWithItsOwn() {
        home = """{"home":{"pages":[{"items":[]},{"id":"tanks","name":"Tanks","items":[]}]}}"""
        arrive()
        compose.runOnIdle { back.onBackPressed() }
        shows("Home")
        button("Home").performClick()
        see("Tanks")
        compose.waitUntil(10_000) { !servers.open.value!!.home.value.isLoading }
        button("Tanks").performTouchInput { down(center) }
        home = """{"home":{"pages":[{"items":[]},{"id":"passage","name":"Passage","items":[]},{"id":"tanks","name":"Tanks","items":[]}]}}"""
        runBlocking { servers.open.value!!.reloadHome() }
        see("Passage")
        button("Tanks").performTouchInput { up() }
        compose.waitForIdle()
        assertEquals(Screen.Dashboard("tanks"), navigator.current)
    }

    @Test @Config(qualifiers = "w900dp-h411dp-land")
    fun aTouchInAnAppsMenuStaysWithItsPlace() {
        arrive()
        compose.runOnIdle { navigator.go(Place.SETTINGS); navigator.open(Screen.Help) }
        see("Wren: Man overboard")
        compose.onNodeWithContentDescription("More").performClick()
        see("Reload")
        touchWhileADashboardArrives("Data", "Passage")
        assertEquals(Place.DATA, navigator.place)
    }

    /** Until the boat's dashboards have come, there is one called Home that lists nothing. */
    private fun shows(name: String) = compose.waitUntil(10_000) {
        !servers.open.value!!.home.value.isLoading && compose.onAllNodes(hasText(name) and hasClickAction()).fetchSemanticsNodes().size == 1 && isThere("Wren")
    }
    private fun swipe(name: String, way: Dp) = button(name).performTouchInput { swipe(center, center.copy(x = center.x + way.toPx()), 200) }

    @Test fun aPhoneHasTheDashboardUnderItWithTheRestInAMenu() {
        dashboards("Sailing", "Tanks")
        arrive()
        compose.runOnIdle { back.onBackPressed() }
        shows("Home")
        // Every dashboard is headed by the boat's name.
        for (place in listOf("Sailing", "Data", "Settings")) assertEquals(place, false, isThere(place))
        compose.onNodeWithContentDescription("Menu").performClick()
        val inMenu = listOf("Data", "Plugins", "Settings")
        assertEquals("From the top down in the menu's order", inMenu, inMenu.sortedBy { button(it).getBoundsInRoot().top })
        button("Plugins").performClick()
        compose.waitUntil(10_000) { navigator.current == Screen.Plugins }
        compose.onNodeWithContentDescription("Back").performClick()
        shows("Home")
        swipe("Home", (-90).dp)
        shows("Sailing")
        assertEquals(Screen.Dashboard("page-2"), navigator.current)
        swipe("Sailing", 30.dp)
        compose.waitForIdle()
        assertEquals("Too short to mean it", Screen.Dashboard("page-2"), navigator.current)
        swipe("Sailing", (-90).dp)
        shows("Tanks")
        swipe("Tanks", (-90).dp)
        compose.waitForIdle()
        assertEquals("It stops at the end", Screen.Dashboard("page-3"), navigator.current)
        go("Data")
        compose.waitUntil(10_000) { navigator.current == Screen.Data("") }
        compose.onAllNodes(hasContentDescription("Menu")).assertCountEquals(0)
        go("Notifications")
        // Back leads through what was open to the dashboard it began on.
        for (page in listOf(Screen.Data(""), Screen.Dashboard("page-3"))) {
            compose.onNodeWithContentDescription("Back").performClick()
            compose.waitForIdle()
            assertEquals(page, navigator.current)
        }
        shows("Tanks")
    }

    /** A value can be opened from a dashboard, and again from an alarm about it. */
    @Test fun theSamePageCanBeOpenTwice() {
        arrive()
        compose.runOnIdle { back.onBackPressed(); navigator.open(Screen.Data("navigation")) }
        compose.waitForIdle()
        val values = (10..40).joinToString(",") { """{"path":"navigation.more$it","value":$it}""" }
        sockets.forEach { it.send("""{"context":"vessels.urn:wren","updates":[{"${'$'}source":"gps","timestamp":"2026-06-01T10:00:00Z","values":[$values]}]}""") }
        fun scroll() = compose.onNode(hasScrollAction()).fetchSemanticsNode().config[SemanticsProperties.VerticalScrollAxisRange]
        fun scrolled() = scroll().value()
        // Two of them are there while one page makes way for the other.
        compose.waitUntil(10_000) { compose.onAllNodes(hasScrollAction()).fetchSemanticsNodes().size == 1 && scroll().maxValue() > 0 }
        compose.onNode(hasScrollAction()).performTouchInput { swipeUp() }
        compose.waitForIdle()
        assertTrue(scrolled() > 0)
        go("Notifications")
        compose.runOnIdle { navigator.open(Screen.Data("navigation")) }
        compose.waitForIdle()
        assertEquals("The second is where the first was", 0f, scrolled())
        for (page in listOf(Screen.Notifications, Screen.Data("navigation"), Screen.Home)) {
            compose.runOnIdle { back.onBackPressed() }
            compose.waitForIdle()
            assertEquals(page, navigator.current)
        }
        shows("Home")
    }

    @Test fun touchingTheDashboardListsThemAll() {
        dashboards("Sailing", "Electrical")
        arrive()
        compose.runOnIdle { back.onBackPressed() }
        shows("Home")
        button("Home").performClick()
        see("Electrical")
        button("Electrical").performClick()
        compose.waitUntil(10_000) { navigator.current == Screen.Dashboard("page-3") }
        shows("Electrical")
        // An alarm someone touches in the system's shade opens with nothing over it.
        button("Electrical").performClick()
        see("Sailing")
        compose.runOnIdle { navigator.showNotifications("wren", "notifications.mob gps.1 2") }
        compose.waitUntil(10_000) { !isThere("Sailing") }
    }

    private fun choose(choice: String) {
        compose.onNodeWithContentDescription("More").performClick()
        button(choice).performClick()
    }

    /** The dashboard's name in the row under it. The field at the top has it too. */
    private fun switcher(name: String) = compose.onNode(hasText(name) and hasClickAction() and !hasSetTextAction())

    private fun listed(name: String) = compose.onNode(hasText(name) and hasClickAction() and SemanticsMatcher.keyIsDefined(SemanticsActions.CustomActions))

    private val name get() = compose.onNodeWithContentDescription("Dashboard name")
    private fun named(words: String) = compose.waitUntil(10_000) {
        compose.onAllNodes(hasContentDescription("Dashboard name") and hasText(words)).fetchSemanticsNodes().isNotEmpty()
    }

    /** The names saved, in order, with - for one that has none. */
    private fun names(kept: String) = (Json.parseToJsonElement(kept)["home"]["pages"] as? JsonArray)?.map { it["name"].string ?: "-" }

    private fun startEditing() {
        everyones = """{"home":{"pages":[{"items":[]},{"name":"Sailing","icon":"sailboat","later":1,"items":[{"type":"widget","id":"sog","widget":"number","size":"1x1","paths":{"value":{"path":"navigation.speedOverGround"}}}]}]}}"""
        hasAlarm = false
        arrive(first = "Galley tablet")
        compose.runOnIdle { navigator.go(Place.HOME) }
        compose.waitUntil(10_000) { isThere("Nothing on this dashboard") }
        compose.onNodeWithContentDescription("More").performClick()
        assertFalse("Nothing is their own yet", isThere("Undo my changes"))
        button("Edit").performClick()
    }

    private fun editDashboards() {
        val before = everyones
        name.performTextInput("Helm")
        compose.onNodeWithContentDescription("Icon").performClick()
        compose.onNodeWithContentDescription("Compass").performClick()
        if (isPhone) {
            compose.onNodeWithContentDescription("Menu").assertIsNotEnabled()
            compose.onNodeWithContentDescription("Search").assertIsNotEnabled()
            assertFalse(isThere("Wren"))
            switcher("Helm").performClick()
            button("Add a dashboard").performClick()
        } else choose("Add a dashboard")
        // Its name is there to be typed over.
        named("Dashboard 3")
        name.performTextInput("Anchor watch ")
        named("Anchor watch ")
        name.performImeAction()
        choose("Move earlier")
        choose("Move earlier")
        compose.onNodeWithContentDescription("More").performClick()
        button("Move earlier").assertIsNotEnabled()
        compose.runOnIdle { back.onBackPressed() }
        if (isPhone) { switcher("Anchor watch").performClick(); listed("Sailing").performClick() } else button("Sailing").performClick()
        named("Sailing")
        choose("Remove dashboard")
        see("Remove Sailing?")
        button("Remove").performClick()
        named("Helm")
        assertEquals("It was saved before Done", "{}", home)
        saving = 500
        button("Done").performClick()
        button("Save for me").performClick()
        see("Couldn’t save Home")
        see("Disk full")
        button("Close").performClick()
        named("Helm")
        saving = 200
        button("Done").performClick()
        button("Save for me").performClick()
        compose.waitUntil(10_000) { names(home) == listOf("Anchor watch", "Helm") }
        compose.waitUntil(10_000) { compose.onAllNodes(hasContentDescription("Dashboard name")).fetchSemanticsNodes().isEmpty() }
        val helm = (Json.parseToJsonElement(home)["home"]["pages"] as JsonArray).last()
        assertEquals(listOf("home", "compass"), listOf(helm["id"].string, helm["icon"].string))
        assertEquals(before, everyones)
        assertEquals("It stays on the one that was showing", Screen.Dashboard("home"), navigator.current)

        // Cancel leaves them as they were, and Back asks first.
        choose("Edit")
        name.performTextInput(" two")
        compose.runOnIdle { back.onBackPressed() }
        see("Leave without saving?")
        button("Keep editing").performClick()
        named("Helm two")
        choose("Cancel")
        compose.waitUntil(10_000) { compose.onAllNodes(hasContentDescription("Dashboard name")).fetchSemanticsNodes().isEmpty() }
        assertEquals(listOf("Anchor watch", "Helm"), names(home))

        // For everyone, their own go.
        choose("Edit")
        choose("Move earlier")
        button("Done").performClick()
        button("Save for everyone").performClick()
        compose.waitUntil(10_000) { names(everyones) == listOf("Helm", "Anchor watch") && names(home) == null }
        compose.onNodeWithContentDescription("More").performClick()
        compose.waitUntil(10_000) { !isThere("Undo my changes") }
    }

    /** Everyone has them then, but their own still show, and what opens has to be one of those. */
    @Test fun dashboardsOfTheirOwnThatCannotBeTakenAwayStay() {
        startEditing()
        name.performTextInput("Mine")
        button("Done").performClick()
        button("Save for me").performClick()
        compose.waitUntil(10_000) { names(home) != null }
        val own = home
        choose("Edit")
        choose("Move later")
        savingOwn = 500
        button("Done").performClick()
        button("Save for everyone").performClick()
        see("Disk full")
        button("Close").performClick()
        assertEquals(own, home)
        assertEquals(names(own)!!.reversed(), names(everyones))
        compose.waitUntil(10_000) { compose.onAllNodes(hasContentDescription("Dashboard name")).fetchSemanticsNodes().isEmpty() }
        assertEquals("The first of their own shows", Screen.Home, navigator.current)
    }

    @Test fun dashboardsAreEditedOnAPhone() { startEditing(); editDashboards() }

    @Test @Config(qualifiers = "w1280dp-h800dp-land")
    fun dashboardsAreEditedOnATablet() { startEditing(); editDashboards() }

    @Test fun whatTheAppDoesNotKnowOfADashboardStays() {
        startEditing()
        choose("Move later")
        button("Done").performClick()
        button("Save for everyone").performClick()
        compose.waitUntil(10_000) { names(everyones) == listOf("Sailing", "Home") }
        assertTrue(everyones, """"later":1""" in everyones)
    }

    @Test @Config(qualifiers = "w1280dp-h800dp-land")
    fun theMenuAsksBeforeItLeavesChangesBehind() {
        startEditing()
        name.performTextInput("Helm")
        go("Data")
        see("Your changes to the dashboards will be lost.")
        button("Leave").performClick()
        compose.waitUntil(10_000) { navigator.current == Screen.Data("") }
        assertEquals("{}", home)
        go("Home")
        compose.onNodeWithContentDescription("More").assertExists()
    }

    @Test fun aDashboardIsDraggedByItsHandle() {
        startEditing()
        switcher("Home").performClick()
        see("Add a dashboard")
        listed("Home").performTouchInput {
            val handle = centerRight.copy(x = right - 36.dp.toPx())
            swipe(handle, handle.copy(y = handle.y + 60.dp.toPx()), 300)
        }
        compose.onNodeWithContentDescription("More").performClick()
        button("Move later").assertIsNotEnabled()
        button("Move earlier").assertIsEnabled()
    }

    @Test fun aPhoneSearchesDashboardsAndApps() {
        dashboards("Sailing", "Electrical")
        arrive()
        compose.runOnIdle { back.onBackPressed() }
        shows("Home")
        compose.onNodeWithContentDescription("Search").performClick()
        compose.onNode(hasSetTextAction()).performTextInput("elec")
        see("Electrical")
        assertEquals(false, isThere("Sailing"))
        button("Electrical").performClick()
        compose.waitUntil(10_000) { navigator.current == Screen.Dashboard("page-3") }
        // Enter opens the only one found.
        shows("Electrical")
        compose.onNodeWithContentDescription("Search").performClick()
        compose.onNode(hasSetTextAction()).performTextInput("sail")
        see("Sailing")
        compose.onNode(hasSetTextAction()).performImeAction()
        compose.waitUntil(10_000) { navigator.current == Screen.Dashboard("page-2") }
    }

    @Test fun aPhoneHasTheAlarmUnderEveryPageButNotifications() {
        arrive()
        assertEquals(false, isThere("Wren: Man overboard"))
        compose.runOnIdle { back.onBackPressed() }
        see("Wren: Man overboard")
        assertTrue("It covers the menu", compose.onNodeWithText("Wren: Man overboard").getBoundsInRoot().bottom <= compose.onNodeWithContentDescription("Menu").getBoundsInRoot().top)
        go("Data")
        see("Wren: Man overboard")
        compose.onNodeWithText("Wren: Man overboard").performClick()
        see("Acknowledge")
        assertFalse("The page is about that one", isThere("Wren: Man overboard"))
        compose.onNodeWithContentDescription("Back").performClick()
        compose.waitUntil(10_000) { navigator.current == Screen.Notifications }
        assertFalse("The list has it", isThere("Wren: Man overboard"))
        // A page about something else has none of it.
        see("Galley tablet wants access")
        compose.onNodeWithText("Galley tablet wants access").performClick()
        compose.waitUntil(10_000) { navigator.current is Screen.Request }
        see("Wren: Man overboard")
    }

    @Test fun anAppThatFillsAPhoneLeavesTheAlarmAlone() {
        arrive()
        compose.runOnIdle { navigator.open(Screen.Help) }
        see("Wren: Man overboard")
        compose.runOnIdle { full.show(View(ApplicationProvider.getApplicationContext())) {} }
        compose.waitForIdle()
        // Above what fills the screen, which would cover the foot of the page.
        assertTrue(compose.onNodeWithText("Wren: Man overboard").getBoundsInRoot().bottom < 200.dp)
        compose.onNodeWithText("Wren: Man overboard").performClick()
        see("Acknowledge")
    }

    @Test fun turningAPhoneKeepsWhatWasTyped() {
        arrive(turns = true)
        compose.runOnIdle { navigator.go(Place.SETTINGS); navigator.open(Screen.SignIn) }
        compose.onNode(hasText("User name") and hasSetTextAction()).performTextInput("deckhand")
        see("deckhand")
        compose.onAllNodes(hasText("Data")).assertCountEquals(0)
        compose.runOnIdle { size = DpSize(900.dp, 411.dp) }
        compose.waitUntil(10_000) { !navigator.opensOver }
        see("deckhand")
    }

    @Test fun aLostBoatIsSaidOnEveryPageAtOnce() {
        hasAlarm = false
        arrive(first = "Galley tablet")
        compose.runOnIdle { back.onBackPressed() }
        boat.close()
        val lost = "Can’t reach Signal K. Trying again…"
        see(lost)
        compose.runOnUiThread { navigator.go(Place.SETTINGS) }
        // This goes a frame at a time, and the line would take three seconds to come back.
        see("Appearance")
        compose.waitUntil(10_000) { compose.onAllNodes(hasContentDescription("Menu")).fetchSemanticsNodes().isEmpty() }
        assertTrue(isThere(lost))
    }

    @Test fun aPlaceOnALockedBoatHasBack() {
        arrive(login = """{"status":"notLoggedIn","authenticationRequired":true,"readOnlyAccess":false}""", first = "Sign in")
        compose.onNodeWithContentDescription("Back").performClick()
        compose.waitUntil(10_000) { navigator.current == Screen.Home }
    }

    private fun wholeDashboard() {
        fun number(id: String, path: String, place: String) =
            """{"type":"widget","id":"$id","widget":"number","options":{"label":"$id"},"paths":{"value":{"path":"$path"}},"places":{"8x6":$place}}"""
        home = """{"home":{"pages":[{"spacing":"none","items":[${number("One", "a.b", "[0,0,4,3]")},${number("Two", "a.c", "[4,0,4,2]")},
            {"type":"frame","id":"x","app":"signalk-gone","places":{"8x6":[4,2,4,4]}}]}]}}"""
        arrive()
        compose.runOnIdle { back.onBackPressed() }
        compose.waitUntil(10_000) { compose.onAllNodes(hasContentDescription("One", substring = true)).fetchSemanticsNodes().isNotEmpty() }
    }

    private fun tile(name: String) = compose.onNode(hasContentDescription(name, substring = true)).fetchSemanticsNode().boundsInRoot

    @Test @Config(qualifiers = "w1280dp-h800dp-land")
    fun aTabletHasEverythingWhereItWasPut() {
        wholeDashboard()
        see("Gone isn’t here")
        val (one, two) = tile("One") to tile("Two")
        assertEquals("They touch", one.right, two.left, 1f)
        assertEquals(one.width, two.width, 2f)
        assertEquals(1.5f, one.height / two.height, 0.02f)
    }

    @Test @Config(qualifiers = "w1280dp-h800dp-land-xxxhdpi")
    fun aWidgetCanBeSavedTallerThanAnythingCanBeMeasured() {
        home = """{"home":{"pages":[{"items":[{"type":"widget","id":"One","widget":"number","options":{"label":"One"},"paths":{"value":{"path":"a.b"}},"places":{"8x6":[0,0,1,1000]}}]}]}}"""
        arrive()
        compose.runOnIdle { back.onBackPressed() }
        compose.waitUntil(10_000) { compose.onAllNodes(hasContentDescription("One", substring = true)).fetchSemanticsNodes().isNotEmpty() }
    }

    /** A chart fits a screen 480 dp tall, as on the web, and what is beside it is still named. */
    @Test @Config(qualifiers = "w960dp-h600dp-land")
    @GraphicsMode(GraphicsMode.Mode.NATIVE)
    fun appsAreNamedOnAShortScreen() {
        fun app(id: String, name: String) = """{"name":"$id","keywords":["signalk-webapp"],"signalk":{"displayName":"$name"}}"""
        installed = "[${app("a", "Anemone")},${app("b", "Barnacle Data Browser")}]"
        home = """{"home":{"pages":[{"items":[{"type":"frame","id":"x","app":"a","places":{"8x6":[0,0,2,2]}},{"type":"app","id":"b","places":{"8x6":[6,0,1,1]}}]}]}}"""
        arrive()
        compose.runOnIdle { back.onBackPressed() }
        for (name in listOf("Anemone", "Barnacle Data Browser")) {
            see(name)
            val text = compose.onNodeWithText(name, useUnmergedTree = true).fetchSemanticsNode()
            val whole = mutableListOf<TextLayoutResult>()
            text.config[SemanticsActions.GetTextLayoutResult].action!!(whole)
            assertFalse("$name is cut short", whole.single().run { didOverflowHeight || isLineEllipsized(lineCount - 1) })
        }
        val page = compose.onNode(hasAnyDescendant(hasText("Barnacle Data Browser")) and hasScrollAction()).fetchSemanticsNode()
        assertEquals("It scrolls", 0f, page.config[SemanticsProperties.VerticalScrollAxisRange].maxValue())
    }

    @Test @Config(qualifiers = "w1280dp-h800dp-land", fontScale = 1.5f)
    fun aTabletHasAListOfThemAtLargeText() {
        wholeDashboard()
        assertFalse(isThere("Gone isn’t here"))
        assertEquals(tile("One").height, tile("Two").height, 1f)
    }

    @Test fun aPhoneHasAListOfThem() {
        wholeDashboard()
        assertFalse(isThere("Gone isn’t here"))
        assertEquals(tile("One").height, tile("Two").height, 1f)
    }

    @Test fun aDashboardThatIsGoneShowsTheFirstAndBackLeaves() {
        dashboards("Sailing")
        arrive()
        compose.runOnIdle { back.onBackPressed() }
        shows("Home")
        button("Home").performClick()
        see("Sailing")
        compose.runOnIdle { navigator.goToDashboard("gone") }
        // Waiting for the navigator alone doesn't draw the change, which is what makes the app leave.
        compose.waitForIdle()
        compose.waitUntil(10_000) { navigator.dashboard == null }
        assertEquals(listOf<Screen>(Screen.Home), navigator.behind)
    }

    @Test fun whatTheBoatHasIsADashboardFromAnyPage() {
        reports = """{"propulsion":{"port":{"revolutions":{"value":30}}}}"""
        arrive()
        // Nothing on this page reads the boat's data. A dashboard that was open is there again once the boat has said what it has.
        compose.runOnIdle { navigator.goToDashboard("engines"); navigator.go(Place.SETTINGS) }
        compose.waitUntil(10_000) { servers.open.value!!.home.value.dashboards.any { it.id == "engines" } }
        compose.runOnIdle { back.onBackPressed() }
        // A widget only says its name.
        compose.waitUntil(10_000) { compose.onAllNodes(hasContentDescription("Port engine", substring = true)).fetchSemanticsNodes().isNotEmpty() }
        assertEquals("engines", navigator.dashboard)
    }

    @Test @Config(qualifiers = "w891dp-h411dp-land")
    fun notificationsStaysInSightBesideAPhoneOnItsSide() {
        dashboards("Sailing", "Electrical", "Tanks", "Engines", "Anchor", "Passage")
        arrive()
        see("Sailing")
        assertEquals(false, isThere("More"))
        for (place in listOf("Notifications", "Settings")) button(place).assertIsDisplayed()
        button("Data").assertIsNotDisplayed()
        button("Data").performScrollTo().assertIsDisplayed()
        for (place in listOf("Notifications", "Settings")) button(place).assertIsDisplayed()
    }

    @Test fun aPageOfTheBoatHasAMenuOfItsOwn() {
        arrive()
        go("Settings")
        see("Wren")
        compose.onNode(hasText("Wren") and hasClickAction()).performClick()
        see("GPS antennas")
        button("GPS antennas").performClick()
        compose.onNodeWithContentDescription("More").performClick()
        for (words in listOf("Reload", "Help", "Standard admin UI")) button(words).assertExists()
        button("Standard admin UI").performClick()
        sayWhetherUnsaved(false)
        // It is no page of the web UI, and leads nowhere else.
        compose.onNodeWithText("Standard admin UI").assertExists()
        compose.onNodeWithContentDescription("More").performClick()
        button("Reload").performClick()
        assertFalse(isThere("Help"))
        see("Wren: Man overboard")
        compose.onNodeWithContentDescription("Back").performClick()
        compose.waitUntil(5_000) { leaving.page != null }
        compose.onNodeWithContentDescription("Back").performClick()
        sayWhetherUnsaved(false)
        see("GPS antennas")
    }

    /** A dashboard can be called anything. */
    @Test @Config(qualifiers = "w900dp-h411dp-land")
    fun onlyNotificationsHasTheCountInAnAppsMenu() {
        dashboards("Notifications")
        arrive()
        go("Settings")
        see("Wren")
        compose.onNode(hasText("Wren") and hasClickAction()).performClick()
        see("GPS antennas")
        button("GPS antennas").performClick()
        compose.onNodeWithContentDescription("More").performClick()
        button("Standard admin UI").performClick()
        sayWhetherUnsaved(false)
        see("Wren: Man overboard")
        compose.onNodeWithContentDescription("More").performClick()
        see("Reload")
        // The dashboard by that name comes with the boat's answer.
        compose.waitUntil(10_000) { compose.onAllNodes(hasText("Notifications") and hasClickAction()).fetchSemanticsNodes().size == 2 }
        compose.onNode(hasText("Notifications") and hasContentDescription("attention", substring = true)).assertExists()
    }

    private fun assertAnAppHasTheScreen() {
        arrive()
        go("Settings")
        see("Wren")
        compose.onNode(hasText("Wren") and hasClickAction()).performClick()
        see("GPS antennas")
        button("GPS antennas").performClick()
        compose.onNodeWithContentDescription("More").performClick()
        button("Standard admin UI").performClick()
        sayWhetherUnsaved(false)
        see("Wren: Man overboard")
        assertFalse(isThere("Data"))
        // Its menu has the places the main menu had, but for the one it was opened from. A phone has Notifications beside it.
        compose.onNodeWithContentDescription("More").performClick()
        for (words in if (isPhone) listOf("Data", "Reload") else listOf("Home", "Data", "Notifications", "Reload")) button(words).assertExists()
        for (words in if (isPhone) listOf("Home", "Notifications", "Settings") else listOf("Settings")) assertFalse(words, isThere(words))
        compose.onNode((if (isPhone) hasContentDescription("Notifications") else hasText("Notifications")) and hasContentDescription("attention", substring = true)).assertExists()
        button("Data").performClick()
        compose.waitUntil(5_000) { !isThere("Standard admin UI") }
        // Coming back finds it open.
        if (isPhone) compose.runOnIdle { back.onBackPressed() } else go("Settings")
        see("Standard admin UI")
        assertFalse(isThere("Data"))
    }

    @Test fun anAppHasTheScreenAndTheOtherPlacesInItsMenu() = assertAnAppHasTheScreen()

    @Test @Config(qualifiers = "w900dp-h411dp-land")
    fun anAppHasTheScreenOnAPhoneOnItsSide() = assertAnAppHasTheScreen()

    /** The page's answer. There is no browser here to run its scripts. */
    private fun sayWhetherUnsaved(isUnsaved: Boolean) {
        val asked = { leaving.page?.let { shadowOf(it).lastEvaluatedJavascriptCallback } }
        compose.waitUntil(5_000) { asked().let { it != null && it != answered } }
        compose.runOnIdle { asked()!!.also { answered = it }.onReceiveValue("$isUnsaved") }
    }

    @Test fun everyWayOutOfAPageOfTheBoatAsksFirstWhileItIsUnsaved() {
        arrive()
        go("Settings")
        see("Wren")
        compose.onNode(hasText("Wren") and hasClickAction()).performClick()
        see("GPS antennas")
        button("GPS antennas").performClick()
        compose.waitUntil(5_000) { leaving.page != null }
        val page = leaving.page
        val ways = listOf<() -> Unit>(
            { compose.onNodeWithContentDescription("Back").performClick() },
            { compose.runOnIdle { back.onBackPressed() } },
            { go("Notifications") },
            { compose.onNodeWithContentDescription("More").performClick(); button("Help").performClick() },
            { compose.onNodeWithContentDescription("More").performClick(); button("Reload").performClick() },
        )
        for (leave in ways) {
            leave()
            sayWhetherUnsaved(true)
            see("Leave without saving?")
            button("Keep editing").performClick()
            compose.waitUntil(5_000) { !isThere("Leave without saving?") }
            assertEquals(page, leaving.page)
        }
        // Someone who went on to an alarm meanwhile stays there.
        compose.onNodeWithContentDescription("Back").performClick()
        val late = shadowOf(page!!).lastEvaluatedJavascriptCallback
        compose.runOnIdle { leaving.forget(); late.onReceiveValue("false"); late.onReceiveValue("true") }
        compose.waitForIdle()
        assertEquals(page, leaving.page)
        assertFalse(isThere("Leave without saving?"))
        // A page that hangs says nothing, and one that was only busy says it too late.
        go("Notifications")
        compose.runOnIdle { shadowOf(Looper.getMainLooper()).idleFor(2, TimeUnit.SECONDS) }
        see("Leave without saving?")
        sayWhetherUnsaved(false)
        assertEquals(page, leaving.page)
        button("Leave").performClick()
        compose.waitUntil(5_000) { leaving.page == null }
        assertFalse(isThere("Leave without saving?"))
    }

    @Test fun aLateAnswerLeavesTheAlarmSomeoneOpened() {
        arrive()
        go("Settings")
        see("Wren")
        compose.onNode(hasText("Wren") and hasClickAction()).performClick()
        see("GPS antennas")
        button("GPS antennas").performClick()
        compose.waitUntil(5_000) { leaving.page != null }
        see("Wren: Man overboard")
        val page = shadowOf(leaving.page!!)
        compose.onNodeWithContentDescription("Back").performClick()
        val late = page.lastEvaluatedJavascriptCallback
        // The answer comes before anything is drawn again.
        compose.mainClock.autoAdvance = false
        compose.onNodeWithText("Wren: Man overboard").performClick()
        compose.runOnUiThread { late.onReceiveValue("false") }
        compose.mainClock.autoAdvance = true
        see("Acknowledge")
    }

    @Test fun anAppWhoseBoatDoesNotSayWhatItHasCanBeAskedForAgain() {
        webapps = 500
        arrive()
        compose.runOnIdle { navigator.go(Place.HOME); navigator.open(Screen.App("kip")) }
        compose.onNodeWithContentDescription("More").performClick()
        webapps = 200
        button("Reload").performClick()
        see("This app isn’t here")
        compose.onNodeWithContentDescription("More").performClick()
        button("Data").assertExists()
        assertFalse(isThere("Reload"))
    }

    @Test @Config(qualifiers = "w900dp-h411dp-land")
    fun anAppThatFillsTheScreenHidesTheMainMenu() {
        arrive()
        compose.runOnIdle { full.show(View(ApplicationProvider.getApplicationContext())) {} }
        compose.waitUntil(5_000) { !isThere("Data") }
        compose.runOnIdle { full.hide() }
        see("Data")
    }
}
