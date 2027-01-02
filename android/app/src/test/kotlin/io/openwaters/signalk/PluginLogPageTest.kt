package io.openwaters.signalk

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import io.openwaters.signalk.core.LogLine
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Plugins
import io.openwaters.signalk.core.ServerLog
import io.openwaters.signalk.pages.PluginLog
import io.openwaters.signalk.server.ServerError
import kotlinx.coroutines.CompletableDeferred
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class PluginLogPageTest {
    @get:Rule val compose = createComposeRule()

    private fun plugins(data: String) = Plugins().withLists(
        Json.parseToJsonElement("""[{"id":"tides","packageName":"signalk-tides","name":"Tides","version":"1.0.0","data":$data}]"""),
        Json.parseToJsonElement("""[{"name":"chart","version":"2.1.0"}]"""),
    )
    private var log by mutableStateOf(listOf(LogLine("10:00", "signalk-tides started", id = 0), LogLine("10:01", "wind started", id = 1), LogLine("10:02", "tides failed", isError = true, id = 2)))
    private var isLive by mutableStateOf(true)
    private val did = mutableListOf<String>()
    private var answer = CompletableDeferred<Unit>()
    private var error: String? = null

    private fun show(id: String = "signalk-tides", data: String = """{"enabled":true,"enableDebug":true}""", keepsLogs: Boolean? = true, plugins: Plugins = plugins(data)) = compose.setContent {
        SignalKTheme(Look.LIGHT) {
            PluginLog(plugins.all.find { it.id == id }, plugins.isPending, error, ServerLog(log, isLive), keepsLogs, {}) { pluginId, recording, isOn ->
                did += "$pluginId $recording $isOn"
                answer.await()
            }
        }
    }

    private fun top(words: String) = compose.onNodeWithText(words, substring = true).getBoundsInRoot().top

    @Test fun showsThePluginsLinesWithTheNewestFirstAndTheWholeLogWhenAsked() {
        show()
        compose.onNodeWithText("Tides log").assertIsDisplayed()
        assertTrue(top("tides failed") < top("signalk-tides started"))
        compose.onNodeWithText("wind started", substring = true).assertDoesNotExist()
        compose.onNodeWithContentDescription("Show the whole server log").performClick()
        compose.onNodeWithText("wind started", substring = true).assertIsDisplayed()
        log = log + LogLine("10:03", "tides recovered", id = 3)
        assertTrue(top("tides recovered") < top("tides failed"))
    }

    @Test fun saysWhenNothingWasLoggedAndWhenItIsNotInstalled() {
        log = emptyList()
        show()
        compose.onNodeWithText("Nothing logged lately").assertIsDisplayed()
        compose.onNodeWithText("New messages appear here as they happen.").assertIsDisplayed()
    }

    @Test fun oneThatIsNotInstalledSaysSo() {
        show("signalk-gone")
        compose.onNodeWithText("Not installed").assertIsDisplayed()
    }

    @Test fun turnsItsLogsOnAndOffAndSaysWhenThatFails() {
        show()
        compose.onNodeWithContentDescription("Debug logging").assertIsOn().performClick()
        compose.onNodeWithContentDescription("Debug logging").assertIsOff().assertIsNotEnabled()
        // A save replaces all of the plugin's options, so the other switch waits for it.
        compose.onNodeWithContentDescription("Keep a data log").assertIsNotEnabled()
        answer.complete(Unit)
        compose.waitForIdle()
        answer = CompletableDeferred()
        compose.onNodeWithContentDescription("Keep a data log").assertIsOff().performClick()
        answer.completeExceptionally(ServerError(500, "The disk is full."))
        compose.onNodeWithText("Couldn’t save").assertIsDisplayed()
        compose.onNodeWithText("The disk is full.").assertIsDisplayed()
        assertEquals(listOf("tides DEBUG false", "tides DATA_LOG true"), did)
    }

    @Test fun aDataLogTheServerKeepsNoneOfIsOffAndSaysWhere() {
        show(data = """{"enabled":true,"enableLogging":true}""", keepsLogs = false)
        compose.onNodeWithText("Disabled in Settings › Data logs").assertIsDisplayed()
        compose.onNodeWithContentDescription("Keep a data log").assertIsOff().assertIsNotEnabled()
    }

    @Test fun aWebAppHasOnlyTheLog() {
        show("chart")
        compose.onNodeWithText("Show the whole server log").assertIsDisplayed()
        compose.onNodeWithText("Debug logging").assertDoesNotExist()
    }

    @Test fun theDataLogWaitsUntilTheServerSaysWhetherItKeepsAny() {
        show(keepsLogs = null)
        compose.onNodeWithText("Hourly files that can fill the disk").assertIsDisplayed()
        compose.onNodeWithContentDescription("Keep a data log").assertIsNotEnabled()
        compose.onNodeWithContentDescription("Debug logging").assertIsEnabled()
    }

    @Test fun oneThatCantRunHereHasOnlyTheLog() {
        show(plugins = Plugins().withLists(
            Json.parseToJsonElement("""[{"id":"tides","packageName":"signalk-tides","name":"Tides","version":"1.0.0","type":"wasm","state":"disabled","data":{}}]"""),
            Json.parseToJsonElement("[]"),
        ))
        compose.onNodeWithText("Show the whole server log").assertIsDisplayed()
        compose.onNodeWithText("Debug logging").assertDoesNotExist()
    }

    @Test fun noLinesSayNothingUntilTheLogIsRead() {
        log = emptyList()
        isLive = false
        show()
        compose.onNodeWithText("Nothing logged lately").assertDoesNotExist()
        isLive = true
        compose.onNodeWithText("Nothing logged lately").assertIsDisplayed()
    }

    @Test fun saysWhyThePluginsCouldNotBeRead() {
        error = "Signal K can’t be reached."
        show(plugins = Plugins())
        compose.onNodeWithText("Couldn’t load your plugins").assertIsDisplayed()
        compose.onNodeWithText("Signal K can’t be reached.").assertIsDisplayed()
    }

    @Test fun newLinesLeaveTheOnesSomeoneReadsWhereTheyAre() {
        log = (0L until 200L).map { LogLine("10:00", "tides line $it", id = it) }
        show()
        compose.onNode(hasScrollAction()).performScrollToNode(hasText("tides line 100", substring = true))
        val before = top("tides line 100")
        log = log + LogLine("10:03", "tides recovered", id = 200)
        compose.waitForIdle()
        assertEquals(before, top("tides line 100"))
    }

    @Test fun aWebAssemblyPluginThatRunsHasDebugLoggingAndNoDataLog() {
        show(plugins = Plugins().withLists(
            Json.parseToJsonElement("""[{"id":"tides","packageName":"signalk-tides","name":"Tides","version":"1.0.0","type":"wasm","state":"running","data":{"enabled":true}}]"""),
            Json.parseToJsonElement("[]"),
        ))
        compose.onNodeWithText("Debug logging").assertIsDisplayed()
        compose.onNodeWithText("Keep a data log").assertDoesNotExist()
    }
}
