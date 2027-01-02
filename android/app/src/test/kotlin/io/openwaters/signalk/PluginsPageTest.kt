package io.openwaters.signalk

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithContentDescription
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Plugins
import io.openwaters.signalk.pages.PluginDetails
import io.openwaters.signalk.pages.PluginList
import io.openwaters.signalk.server.NeedsSettings
import io.openwaters.signalk.server.STORE_OFFLINE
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
class PluginsPageTest {
    @get:Rule val compose = createComposeRule()

    private val settings = """"schema":{"type":"object","properties":{"port":{"type":"string"}}}"""
    private fun plugin(id: String, data: String = """{"enabled":true}""", more: String = """"schema":{}""") =
        """{"id":"$id","packageName":"signalk-$id","name":"$id","version":"1.0.0","description":"Does $id things","data":$data,$more}"""

    private val listed = Plugins().withLists(
        Json.parseToJsonElement("[${plugin("wind")},${plugin("depth", """{"enabled":false,"configuration":{}}""", settings)},${plugin("fresh", "null", settings)},${plugin("old")}]"),
        Json.parseToJsonElement("""[{"name":"chart","version":"2.1.0"}]"""),
    ).withStore(Json.parseToJsonElement("""{"available":[],"installed":[{"name":"signalk-old","version":"1.0.0","deprecated":true,"deprecationMessage":"Use wind."}],
        "updates":[{"name":"signalk-wind","version":"2.0.0"}],"installing":[{"name":"signalk-coming","version":"1.0.0","isInstalling":true}]}"""))
        .hear(Json.parseToJsonElement("""{"type":"PROVIDERSTATUS","data":[{"id":"wind","statusType":"plugin","type":"error","message":"No wind","lastError":"Lost the masthead","lastErrorTimeStamp":"2026-06-01T10:00:00Z"}]}"""))

    private val did = mutableListOf<String>()
    private var answer = CompletableDeferred<Unit>()

    private fun showList(plugins: Plugins = listed, error: String? = null) = compose.setContent {
        SignalKTheme(Look.LIGHT) { PluginList(plugins, error, {}, onCheck = { isAsked -> did += if (isAsked) "check" else "refresh"; answer.await() }) { did += "$it" } }
    }

    private fun showOne(id: String, plugins: Plugins = listed, isPending: Boolean = false, error: String? = null) = compose.setContent {
        SignalKTheme(Look.LIGHT) {
            PluginDetails(id, plugins.all.find { it.id == id }, isPending, error, {}, { did += "back" }, { did += "$it" }) { pluginId, isEnabled ->
                did += "$pluginId $isEnabled"
                answer.await()
            }
        }
    }

    @Test fun listsThePluginsUnderWhatEachNeedsWithHowItIsDoing() {
        showList()
        for (heading in listOf("New", "Needs setup", "Installed")) compose.onNodeWithText(heading).assertIsDisplayed()
        compose.onNodeWithText("Installing").assertIsDisplayed()
        // One that is off says so, and one with a problem says what it is in place of what it does.
        compose.onNodeWithText("Disabled").assertIsDisplayed()
        compose.onNodeWithText("No wind").assertIsDisplayed()
        compose.onNodeWithText("Does depth things").assertIsDisplayed()
        // An error, and one its author gave up on.
        compose.onAllNodesWithContentDescription("Has a problem").assertCountEquals(2)
        compose.onNodeWithText("Chart").performClick()
        compose.onNodeWithContentDescription("Install a plugin").performClick()
        compose.onNodeWithContentDescription("1 update available").performClick()
        assertEquals(listOf("Plugin(id=chart)", "AddPlugin(query=)", "PluginUpdates"), did)
    }

    @Test fun aSearchNarrowsTheListAndOffersTheWholeStoreWhenNothingMatches() {
        showList()
        compose.onNode(hasSetTextAction()).performTextInput("depth")
        compose.onNodeWithText("Does depth things").assertIsDisplayed()
        compose.onNodeWithText("Chart").assertDoesNotExist()
        compose.onNodeWithText("Needs setup").assertDoesNotExist()
        compose.onNode(hasSetTextAction()).performTextInput(" sounder ")
        compose.onNodeWithText("Nothing installed matches “depth sounder”").assertIsDisplayed()
        compose.onNodeWithText("Search all plugins").performClick()
        assertEquals(listOf("AddPlugin(query=depth sounder)"), did)
        compose.onNodeWithContentDescription("Clear").performClick()
        compose.onNodeWithText("Chart").assertIsDisplayed()
    }

    @Test fun aFilterShowsUnderTheSearchAndSaysWhenItLeavesNothing() {
        showList()
        compose.onNodeWithContentDescription("Filter").performClick()
        compose.onNodeWithText("With problems").performClick()
        compose.onNodeWithText("wind").assertIsDisplayed()
        compose.onNodeWithText("Chart").assertDoesNotExist()
        // The chip says which are shown, and takes the filter away.
        compose.onNodeWithText("With problems").assertIsDisplayed()
        compose.onNode(hasSetTextAction()).performTextInput("chart")
        compose.onNodeWithText("Nothing here matches “chart”").assertIsDisplayed()
        compose.onNodeWithText("Show all").performClick()
        compose.onNodeWithText("Chart").assertIsDisplayed()
        compose.onNodeWithText("With problems").assertDoesNotExist()
    }

    @Test fun aFilterWithNothingUnderItSaysSo() {
        showList(Plugins().withLists(Json.parseToJsonElement("[${plugin("wind")}]"), Json.parseToJsonElement("[]")))
        compose.onNodeWithContentDescription("Filter").performClick()
        compose.onNodeWithText("Disabled").performClick()
        compose.onNodeWithText("Nothing is disabled").assertIsDisplayed()
        compose.onNodeWithContentDescription("Show all").performClick()
        compose.onNodeWithText("wind").assertIsDisplayed()
    }

    @Test fun saysWhenThereAreNoPluginsAndWhenTheyCannotBeRead() {
        var plugins by mutableStateOf(Plugins())
        var error by mutableStateOf<String?>("Disk full")
        compose.setContent { SignalKTheme(Look.LIGHT) { PluginList(plugins, error, {}, onCheck = {}) { did += "$it" } } }
        compose.onNodeWithText("Couldn’t load your plugins").assertIsDisplayed()
        compose.onNodeWithText("Disk full").assertIsDisplayed()
        plugins = Plugins().withLists(Json.parseToJsonElement("[]"), Json.parseToJsonElement("[]"))
        error = null
        compose.onNodeWithText("No plugins yet").assertIsDisplayed()
        compose.onNodeWithText("Install a plugin").performClick()
        assertEquals(listOf("AddPlugin(query=)"), did)
    }

    @Test fun checkingForUpdatesSaysOnlyWhenItFails() {
        showList()
        compose.onNodeWithContentDescription("More").performClick()
        compose.onNodeWithText("Check for updates").performClick()
        answer.completeExceptionally(ServerError(500, "The store is away."))
        compose.onNodeWithText("Couldn’t check for updates").assertIsDisplayed()
        compose.onNodeWithText("The store is away.").assertIsDisplayed()
        assertEquals(listOf("check"), did)
        // A server that couldn't reach the store is said in the web's words.
        compose.onNodeWithText("Close").performClick()
        answer = CompletableDeferred<Unit>().apply { completeExceptionally(ServerError(503, STORE_OFFLINE)) }
        compose.onNodeWithContentDescription("More").performClick()
        compose.onNodeWithText("Check for updates").performClick()
        compose.onNodeWithText("This needs the internet.").assertIsDisplayed()
    }

    @Test fun aPluginsPageHasItsSwitchHowItIsDoingAndTheWaysOn() {
        showOne("signalk-wind")
        compose.onNodeWithText("Does wind things").assertIsDisplayed()
        compose.onNodeWithText("No wind").assertIsDisplayed()
        compose.onNodeWithText("Last problem", substring = true).assertIsDisplayed()
        compose.onNodeWithText("Lost the masthead", substring = true).assertIsDisplayed()
        compose.onNodeWithText("1.0.0").assertIsDisplayed()
        compose.onNodeWithContentDescription("wind enabled").assertIsOn().performClick()
        compose.onNodeWithContentDescription("wind enabled").assertIsOff().assertIsNotEnabled()
        answer.complete(Unit)
        for (row in listOf("Data", "Log", "About")) compose.onNodeWithText(row).performClick()
        assertEquals(listOf("wind false", "Web(page=/data?source=wind)", "PluginLog(id=signalk-wind)", "Web(page=/plugins/signalk-wind/about)"), did)
        // It has no settings.
        compose.onAllNodesWithText("Settings").assertCountEquals(0)
    }

    @Test fun aPluginsMenuOpensItsVersionsWhenTheStoreListsItAndItsChecks() {
        val store = """{"available":[],"installed":[{"name":"signalk-wind","version":"1.0.0","installedVersion":"1.0.0"}],"updates":[],"installing":[]}"""
        showOne("signalk-wind", listed.withStore(Json.parseToJsonElement(store)))
        compose.onNodeWithContentDescription("More").performClick()
        compose.onNodeWithText("Versions").performClick()
        compose.onNodeWithContentDescription("More").performClick()
        compose.onNodeWithText("Checks").performClick()
        assertTrue(did.toString(), did.size == 2 && did[0].startsWith("PluginVersions(id=") && did[1].startsWith("PluginChecks(id="))
    }

    @Test fun aPluginTheStoreDoesNotListHasNoVersionsToChoose() {
        // Nor checks: the registry's are of the package by that name, which may be another.
        showOne("signalk-wind")
        compose.onAllNodesWithContentDescription("More").assertCountEquals(0)
    }

    @Test fun aPluginThatNeedsSettingsSaysSoAndStaysOff() {
        showOne("signalk-fresh")
        compose.onNodeWithContentDescription("fresh enabled").assertIsOff().performClick()
        answer.completeExceptionally(NeedsSettings())
        compose.onNodeWithText("Fill in the settings first").assertIsDisplayed()
        compose.onNodeWithText("This plugin needs a few details before it can start.").assertIsDisplayed()
        compose.onNodeWithContentDescription("fresh enabled").assertIsOff()
    }

    @Test fun aSwitchThatIsNotSavedSaysWhy() {
        showOne("signalk-depth")
        compose.onNodeWithContentDescription("depth enabled").performClick()
        answer.completeExceptionally(ServerError(500, "The disk is full."))
        compose.onNodeWithText("Couldn’t save").assertIsDisplayed()
        compose.onNodeWithText("The disk is full.").assertIsDisplayed()
    }

    @Test fun saysWhatAChangeNeedsAndThatAPluginIsGivenUpOn() {
        showOne("signalk-old")
        compose.onNodeWithText("No longer maintained. Use wind.").assertIsDisplayed()
    }

    @Test fun aWebAppHasNothingToEnable() {
        showOne("chart")
        compose.onNodeWithText("About").assertIsDisplayed()
        compose.onAllNodesWithText("Enabled").assertCountEquals(0)
        compose.onAllNodesWithText("Settings").assertCountEquals(0)
    }

    @Test fun oneOnItsWayOpensItsPageWhichSaysSo() {
        showList()
        compose.onNodeWithText("Coming").performClick()
        assertEquals(listOf("Plugin(id=signalk-coming)"), did)
    }

    @Test fun oneThatCannotRunHasNoSwitch() {
        val plugins = Plugins().withLists(
            Json.parseToJsonElement("""[{"id":"wasm","packageName":"signalk-wasm","name":"wasm","version":"1.0.0","type":"wasm","state":"disabled"}]"""), Json.parseToJsonElement("[]"),
        )
        showOne("signalk-wasm", plugins)
        compose.onNodeWithText("Open Server features").assertIsDisplayed()
        compose.onAllNodesWithText("Enabled").assertCountEquals(0)
    }

    @Test fun aPluginsPageSaysWhyNothingCouldBeRead() {
        showOne("signalk-wind", Plugins(), isPending = true, error = "Disk full")
        compose.onNodeWithText("Couldn’t load your plugins").assertIsDisplayed()
        compose.onNodeWithText("Disk full").assertIsDisplayed()
    }

    @Test fun pullingTheListDownChecksForUpdates() {
        showList()
        compose.onNodeWithText("Installed").performTouchInput { swipeDown(endY = centerY + 1500f) }
        // Which isn't asking for the check: a boat with no internet couldn't answer, and that is nothing to say to someone who refreshed.
        compose.waitUntil(5_000) { did == listOf("refresh") }
        answer.completeExceptionally(ServerError(500, "The store is away."))
        compose.onNodeWithText("Couldn’t check for updates").assertIsDisplayed()
    }

    @Test fun settingsTheAppDrawsOpenItsFormAndTheRestTheWebUIsPage() {
        showOne("signalk-depth")
        compose.onNodeWithText("Settings").performClick()
        assertEquals(listOf("PluginSettings(id=signalk-depth)"), did)
    }

    @Test fun settingsTheAppCannotDrawOpenTheWebUIsPage() {
        val lists = """"schema":{"type":"object","properties":{"paths":{"type":"array","minItems":1,"items":{"type":"string"}}}}"""
        showOne("signalk-lists", Plugins().withLists(Json.parseToJsonElement("[${plugin("lists", more = lists)}]"), Json.parseToJsonElement("[]")))
        compose.onNodeWithText("Settings").performClick()
        assertEquals(listOf("Web(page=/plugins/signalk-lists)"), did)
    }

    @Test fun aPluginThatIsGoneSaysSo() {
        showOne("signalk-gone")
        compose.onNodeWithText("Not found").assertIsDisplayed()
        compose.onNodeWithText("There’s nothing called signalk-gone.").assertIsDisplayed()
    }
}
