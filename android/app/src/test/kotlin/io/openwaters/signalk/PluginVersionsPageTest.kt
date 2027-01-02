package io.openwaters.signalk

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasText
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Plugin
import io.openwaters.signalk.core.PluginVersions
import io.openwaters.signalk.core.Plugins
import io.openwaters.signalk.pages.PluginVersionList
import io.openwaters.signalk.server.ServerError
import java.io.IOException
import kotlinx.coroutines.CompletableDeferred
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class PluginVersionsPageTest {
    @get:Rule val compose = createComposeRule()

    private fun plugins(store: String = """{"available":[],"installed":[{"name":"signalk-wind","version":"1.5.0","installedVersion":"1.4.0"}],"updates":[],"installing":[]}""") = Plugins()
        .withLists(Json.parseToJsonElement("""[{"id":"wind","packageName":"signalk-wind","name":"Wind","version":"1.4.0","data":{"enabled":true},"schema":{}}]"""), Json.parseToJsonElement("[]"))
        .withStore(Json.parseToJsonElement(store))
    private val npm = PluginVersions.from(
        Json.parseToJsonElement(
            """{"versions":{${listOf("1.0.0", "1.1.0", "1.2.0", "1.3.0", "1.4.0", "1.5.0", "2.0.0-beta.1").joinToString(",") { """"$it":{}""" }}},"dist-tags":{"latest":"1.5.0","beta":"2.0.0-beta.1"}}""",
        ),
    )

    private var plugin by mutableStateOf<Plugin?>(plugins().all.single())
    private var versions by mutableStateOf<Result<PluginVersions>?>(Result.success(npm))
    private var isInstalling by mutableStateOf(false)
    private var isPending by mutableStateOf(false)
    private var storeError by mutableStateOf<String?>(null)
    private var along = CompletableDeferred<List<String>>().apply { complete(emptyList()) }
    private var answer = CompletableDeferred<Unit>()
    private val did = mutableListOf<String>()

    private fun show() = compose.setContent {
        SignalKTheme(Look.LIGHT) {
            PluginVersionList(plugin, isPending, storeError, versions, isInstalling, { did += "back" }, { did += "retry" }, comesAlong = { along.await() }, onInstall = { did += "install $it"; answer.await() })
        }
    }

    @Test fun listsTheRecentVersionsWithTheirNamesAndTheRestOnRequest() {
        show()
        compose.onNodeWithText("2.0.0-beta.1").assertIsDisplayed()
        compose.onNodeWithText("beta").assertIsDisplayed()
        compose.onNodeWithText("Newest").assertIsDisplayed()
        compose.onNodeWithText("Installed").assertIsDisplayed()
        compose.onAllNodesWithText("1.0.0").assertCountEquals(0)
        compose.onNode(hasScrollAction()).performScrollToNode(hasText("Show all 7 versions"))
        compose.onNodeWithText("Wind 1.4.0 is installed. The newest version is usually the one to use.").assertExists()
        compose.onNodeWithText("Show all 7 versions").performClick()
        compose.onNode(hasScrollAction()).performScrollToNode(hasText("1.0.0"))
        compose.onNodeWithText("Show recent versions").assertExists()
    }

    @Test fun installsAVersionOnceItIsConfirmedAndSaysWhenItIsOlder() {
        show()
        compose.onNodeWithContentDescription("Install 1.5.0").performClick()
        compose.onNodeWithText("Install Wind 1.5.0?").assertIsDisplayed()
        compose.onNodeWithText("Signal K needs a restart afterwards.").assertIsDisplayed()
        compose.onNodeWithText("Cancel").performClick()
        assertEquals(emptyList<String>(), did)
        compose.onNodeWithContentDescription("Install 1.3.0").performClick()
        compose.onNodeWithText("This version is older than the one installed, and may not work with settings the newer one saved. Signal K needs a restart afterwards.").assertIsDisplayed()
        compose.onAllNodesWithText("Install")[compose.onAllNodesWithText("Install").fetchSemanticsNodes().size - 1].performClick()
        assertEquals(listOf("install 1.3.0"), did)
        // Nothing else starts while the server is asked.
        compose.onNodeWithContentDescription("Install 1.5.0").assertIsNotEnabled()
        answer.completeExceptionally(ServerError(400, "No such version"))
        compose.onNodeWithText("Couldn’t install Wind").assertIsDisplayed()
        compose.onNodeWithText("No such version").assertIsDisplayed()
        assertEquals(listOf("install 1.3.0"), did)
    }

    @Test fun aVersionThatWaitsForARestartIsTheOneThatIsInstalled() {
        // 1.5.0 is installed and 1.4.0 still runs until Signal K restarts.
        plugin = plugins("""{"available":[],"installed":[{"name":"signalk-wind","version":"1.5.0","installedVersion":"1.4.0"}],"updates":[],"installing":[{"name":"signalk-wind","version":"1.5.0","pendingVersion":"1.5.0","isInstalling":false}]}""").all.single()
        show()
        compose.onNode(hasScrollAction()).performScrollToNode(hasText("Show all 7 versions"))
        compose.onNodeWithText("Wind 1.5.0 is installed. The newest version is usually the one to use.").assertExists()
        compose.onNodeWithContentDescription("Install 1.5.0").assertDoesNotExist()
        // The way back to the one that still runs is there. Its settings are its own, so nothing says that it is older.
        compose.onNode(hasScrollAction()).performScrollToNode(hasContentDescription("Install 1.4.0"))
        compose.onNodeWithContentDescription("Install 1.4.0").performClick()
        compose.onNodeWithText("Signal K needs a restart afterwards.").assertIsDisplayed()
        compose.onNodeWithText("Cancel").performClick()
        // One older than the version that runs is older.
        compose.onNode(hasScrollAction()).performScrollToNode(hasContentDescription("Install 1.3.0"))
        compose.onNodeWithContentDescription("Install 1.3.0").performClick()
        compose.onNodeWithText(OLDER).assertIsDisplayed()
    }

    @Test fun aChoiceBetweenAnOlderVersionThatWaitsAndTheNewerOneThatRunsIsOlder() {
        // 1.5.0 runs and saved the settings, and 1.2.0 waits for the restart.
        plugin = Plugins()
            .withLists(Json.parseToJsonElement("""[{"id":"wind","packageName":"signalk-wind","name":"Wind","version":"1.5.0","data":{"enabled":true},"schema":{}}]"""), Json.parseToJsonElement("[]"))
            .withStore(Json.parseToJsonElement("""{"available":[],"installed":[{"name":"signalk-wind","version":"1.5.0","installedVersion":"1.5.0"}],"updates":[],"installing":[{"name":"signalk-wind","version":"1.5.0","pendingVersion":"1.2.0","isInstalling":false}]}"""))
            .all.single()
        show()
        compose.onNode(hasScrollAction()).performScrollToNode(hasContentDescription("Install 1.4.0"))
        compose.onNodeWithContentDescription("Install 1.4.0").performClick()
        compose.onNodeWithText(OLDER).assertIsDisplayed()
    }

    private val OLDER = "This version is older than the one installed, and may not work with settings the newer one saved. Signal K needs a restart afterwards."

    @Test fun goesBackToThePluginOnceTheServerHasTheInstall() {
        answer.complete(Unit)
        show()
        compose.onNodeWithContentDescription("Install 1.5.0").performClick()
        compose.onAllNodesWithText("Install")[compose.onAllNodesWithText("Install").fetchSemanticsNodes().size - 1].performClick()
        compose.waitForIdle()
        assertEquals(listOf("install 1.5.0", "back"), did)
    }

    @Test fun aQuestionFromBeforeThePluginChangedIsNotLeftToAnswer() {
        val busy = plugins("""{"available":[],"installed":[{"name":"signalk-wind","version":"1.5.0","installedVersion":"1.4.0"}],"updates":[],"installing":[{"name":"signalk-wind","version":"1.5.0","isInstalling":true}]}""").all.single()
        show()
        // Someone else begins on it while the question is open.
        compose.onNodeWithContentDescription("Install 1.3.0").performClick()
        compose.onNodeWithText("Install Wind 1.3.0?").assertIsDisplayed()
        // What the plugin says of how it is doing is no reason to take the question away.
        plugin = plugin!!.copy(installed = plugin!!.installed!!.copy(status = Plugin.Status("Wrote 5012 points", false, null, null)))
        compose.onNodeWithText("Install Wind 1.3.0?").assertIsDisplayed()
        plugin = busy
        compose.onAllNodesWithText("Install Wind 1.3.0?").assertCountEquals(0)
        // And while the server is asked what comes along.
        plugin = plugins().all.single()
        along = CompletableDeferred()
        compose.onNodeWithContentDescription("Install 1.3.0").performClick()
        plugin = busy
        along.complete(emptyList())
        compose.waitForIdle()
        compose.onAllNodesWithText("Install Wind 1.3.0?").assertCountEquals(0)
        assertEquals(emptyList<String>(), did)
        // And when another page of the app begins on it, before the server says anything of it.
        plugin = plugins().all.single()
        along = CompletableDeferred(emptyList())
        compose.onNodeWithContentDescription("Install 1.3.0").performClick()
        compose.onNodeWithText("Install Wind 1.3.0?").assertIsDisplayed()
        isInstalling = true
        compose.onAllNodesWithText("Install Wind 1.3.0?").assertCountEquals(0)
        assertEquals(emptyList<String>(), did)
    }

    @Test fun offersTheVersionsOfAPluginTheBoatDoesNotHave() {
        val offer = """{"available":[{"name":"signalk-tides","version":"1.5.0","description":"Tides"}],"installed":[],"updates":[],"installing":[]}"""
        plugin = plugins().catalog(Json.parseToJsonElement(offer)).all.single { it.id == "signalk-tides" }
        show()
        compose.onNode(hasScrollAction()).performScrollToNode(hasText("Show all 7 versions"))
        compose.onNodeWithText("${plugin!!.name} isn’t installed. The newest version is usually the one to use.").assertExists()
        compose.onAllNodesWithText("Installed").assertCountEquals(0)
        compose.onNodeWithContentDescription("Install 1.4.0").assertExists()
    }

    @Test fun waitsForTheStoreAndOffersNothingForAPluginItDoesNotList() {
        isPending = true
        versions = null
        show()
        compose.onAllNodesWithText("Couldn’t load the versions").assertCountEquals(0)
        storeError = "Signal K answered with an error (502)."
        compose.onNodeWithText("Couldn’t load the versions").assertIsDisplayed()
        compose.onNodeWithText("Signal K answered with an error (502).").assertIsDisplayed()
        compose.onNodeWithText("Try again").performClick()
        assertEquals(listOf("retry"), did)
        isPending = false
        versions = Result.success(npm)
        plugin = plugins("""{"available":[],"installed":[],"updates":[],"installing":[]}""").all.single()
        compose.onNodeWithText("Not found").assertIsDisplayed()
        compose.onAllNodesWithText("Install").assertCountEquals(0)
    }

    @Test fun saysWhatComesAlongAndAsksNothingWhileThePluginIsBusy() {
        along = CompletableDeferred<List<String>>().apply { complete(listOf("signalk-charts")) }
        show()
        compose.onNodeWithContentDescription("Install 1.5.0").performClick()
        compose.onNodeWithText("It needs signalk-charts, which is installed with it.", substring = true).assertIsDisplayed()
        compose.onNodeWithText("Cancel").performClick()
        isInstalling = true
        compose.onNodeWithContentDescription("Install 1.5.0").assertIsNotEnabled()
        isInstalling = false
        plugin = plugins("""{"available":[],"installed":[{"name":"signalk-wind","version":"1.5.0","installedVersion":"1.4.0"}],"updates":[],"installing":[{"name":"signalk-wind","version":"1.5.0","isInstalling":true}]}""").all.single()
        compose.onNodeWithContentDescription("Install 1.5.0").assertIsNotEnabled()
    }

    @Test fun doesNotInstallWhenWhatComesAlongCannotBeRead() {
        along = CompletableDeferred<List<String>>().apply { completeExceptionally(IOException("Can’t reach Signal K.")) }
        show()
        compose.onNodeWithContentDescription("Install 1.5.0").performClick()
        compose.onNodeWithText("Couldn’t install Wind").assertIsDisplayed()
        assertEquals(emptyList<String>(), did)
    }

    @Test fun saysWhenNpmCannotBeReachedHasNoVersionsOrUpdatesAreDisabled() {
        versions = Result.failure(IOException())
        show()
        compose.onNodeWithText("Couldn’t load the versions").assertIsDisplayed()
        compose.onNodeWithText("This needs the internet.").assertIsDisplayed()
        compose.onNodeWithText("Try again").performClick()
        assertEquals(listOf("retry"), did)
        versions = Result.success(PluginVersions.from(null))
        compose.onNodeWithText("No versions to choose from").assertIsDisplayed()
        compose.onNodeWithText("The author of Wind doesn’t offer any.").assertIsDisplayed()
        versions = Result.success(npm)
        plugin = plugins("""{"available":[],"installed":[{"name":"signalk-wind","version":"1.5.0","installedVersion":"1.4.0"}],"updates":[{"name":"signalk-wind","version":"1.5.0","updateDisabled":true}],"installing":[]}""").all.single()
        compose.onNodeWithText("Updates are disabled").assertIsDisplayed()
        compose.onNodeWithText("This server keeps Wind at the version it has.").assertIsDisplayed()
        plugin = null
        compose.onNodeWithText("Not found").assertIsDisplayed()
    }
}
