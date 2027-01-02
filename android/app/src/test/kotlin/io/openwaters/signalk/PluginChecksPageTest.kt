package io.openwaters.signalk

import android.app.Application
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.PluginChecks
import io.openwaters.signalk.pages.PluginCheckList
import io.openwaters.signalk.server.ServerError
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class PluginChecksPageTest {
    @get:Rule val compose = createComposeRule()

    private fun found(text: String) = Result.success(PluginChecks(Json.parseToJsonElement(text)))
    private var checks by mutableStateOf<Result<PluginChecks>?>(null)
    private val did = mutableListOf<String>()

    private var hasBrowser = true
    private val browser = object : UriHandler {
        override fun openUri(uri: String) { if (hasBrowser) did += uri else throw IllegalArgumentException("No browser") }
    }
    private fun show() = compose.setContent {
        CompositionLocalProvider(LocalUriHandler provides browser) { SignalKTheme(Look.LIGHT) { PluginCheckList("Wind", checks, { did += "back" }, { did += "retry" }) } }
    }
    private fun see(text: String) { compose.onNode(hasScrollAction()).performScrollToNode(hasText(text)); compose.onNodeWithText(text).assertIsDisplayed() }

    @Test fun saysWhatTheRegistryFoundTheAuthorsTestsAndHowMuchItIsUsed() {
        checks = found(
            """{"indicators":{"checks":[{"id":"compatible","status":"ok","title":"Compatible","subtitle":"x"},{"id":"activates","status":"fail","title":"Activates","subtitle":"y"}],
            "rawMetrics":{"stars":12,"downloadsPerWeek":3400}},
            "pluginCi":{"status":"ok","workflow_run_url":"https://example.com/run","commit_url":"https://example.com/commit","tested_at":"2026-03-04T10:00:00Z",
            "jobs":[{"platform":"linux-x64","node":24,"conclusion":"success"},{"platform":"macos","node":24,"conclusion":"timed_out"}]}}""",
        )
        show()
        see("Installs")
        see("npm installed it without errors")
        compose.onAllNodesWithContentDescription("passed")[0].assertIsDisplayed()
        see("It didn’t start with its default settings")
        compose.onNodeWithContentDescription("failed").assertIsDisplayed()
        see("What the Signal K plugin registry found when it tried Wind: whether it works, not whether it suits your boat.")
        see("The author’s tests")
        see("Linux")
        see("Node 24, timed out")
        see("Run on March 4, 2026.")
        see("This code")
        see("Weekly downloads")
        see("3,400")
        see("How much it’s used says little about how good it is.")
    }

    @Test fun opensTheRunTheCodeAndAJobsLogAndCopesWithoutABrowserOrJobs() {
        checks = found(
            """{"pluginCi":{"status":"ok","workflow_run_url":"https://example.com/run","commit_url":"https://example.com/commit","tested_at":"2026-03-04T10:00:00Z",
            "jobs":[{"platform":"linux-x64","node":24,"conclusion":"failure","job_url":"https://example.com/job"}]}}""",
        )
        show()
        compose.onNodeWithText("Node 24").performClick()
        compose.onNodeWithText("Run").performClick()
        compose.onNodeWithText("This code").performClick()
        hasBrowser = false
        compose.onNodeWithText("Signal K plugin registry").performClick()
        assertEquals(listOf("https://example.com/job", "https://example.com/run", "https://example.com/commit"), did)
        checks = found("""{"pluginCi":{"status":"ok","workflow_run_url":"https://example.com/run","tested_at":"2026-03-04T10:00:00Z","jobs":[]}}""")
        see("The tests ran, but none of them reported a result.")
        see("Run on March 4, 2026.")
        see("Run")
    }

    @Test fun saysWhenTheRegistryHasNotTriedItAndWhenTheAuthorHasNoResults() {
        checks = found("""{"indicators":{"checks":[{"id":"documentation","status":"warn","title":"Documentation","subtitle":"Short readme"}]},"pluginCi":null}""")
        show()
        see("Short readme")
        see("The Signal K plugin registry hasn’t tried Wind yet. This is what Signal K can tell from its package alone, which says little about whether it works.")
        checks = found("""{"pluginCi":{"status":"no-plugin-ci"}}""")
        see("There are no results for this version from tests on different kinds of computer.")
        see("How authors add them")
        checks = found("""{"pluginCi":{"status":"in-progress","workflow_run_url":"https://example.com/run"}}""")
        see("The tests of this version are still running.")
    }

    @Test fun saysWhenThereIsNothingAndWhenTheDetailsCannotBeRead() {
        checks = found("{}")
        show()
        compose.onNodeWithText("No checks").assertIsDisplayed()
        compose.onNodeWithText("Nothing has tested Wind automatically.").assertIsDisplayed()
        checks = Result.failure(ServerError(500, "It broke"))
        compose.onNodeWithText("Couldn’t load the details").assertIsDisplayed()
        compose.onNodeWithText("It broke").assertIsDisplayed()
        compose.onNodeWithText("Try again").performClick()
        assertEquals(listOf("retry"), did)
    }

    @Test fun saysWhenTheServerCouldOnlyGiveWhatItHadSaved() {
        val found = """"indicators":{"checks":[{"id":"compatible","status":"ok","title":"Compatible","subtitle":"x"}]}"""
        checks = found("""{"fromCache":true,"storeAvailable":false,"fetchedAt":"2026-06-01T10:00:00Z",$found}""")
        show()
        compose.onNodeWithText("The plugin store can’t be reached. These details were saved on June 1, 2026 and may be out of date.", substring = true).assertExists()
        checks = found("""{"fromCache":true,"storeAvailable":false,$found}""")
        compose.onNodeWithText("These details were saved earlier and may be out of date.", substring = true).assertExists()
        checks = found("""{$found}""")
        compose.onAllNodesWithText("The plugin store can’t be reached.", substring = true).assertCountEquals(0)
    }
}
