package io.openwaters.signalk

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import io.openwaters.signalk.core.BoatSettings
import io.openwaters.signalk.core.HistoryChoice
import io.openwaters.signalk.core.HistoryProviders
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Plugins
import io.openwaters.signalk.pages.HistoryList
import io.openwaters.signalk.pages.settingsScreen
import io.openwaters.signalk.server.ServerError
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
class HistoryPageTest {
    @get:Rule val compose = createComposeRule()

    private val installed = Plugins().withLists(
        Json.parseToJsonElement("""[
            {"id":"influx","packageName":"@signalk/influx","name":"InfluxDB","version":"1.0.0","data":{"enabled":false,"configuration":{}}},
            {"id":"parquet","packageName":"signalk-parquet","name":"Parquet","version":"1.0.0","data":{"enabled":true}}]"""),
        Json.parseToJsonElement("[]"),
    ).installed
    private var choice by mutableStateOf<HistoryChoice?>(null)
    private var events = 0
    private val opened = mutableListOf<Screen>()
    private val sent = mutableListOf<String>()
    private var answer = CompletableDeferred<Unit>()

    private fun say(ids: List<String>, inUse: String? = ids.firstOrNull(), chosen: String? = inUse, isAvailable: Boolean = true) {
        choice = HistoryChoice(HistoryProviders(ids, inUse, chosen, isAvailable, events = ++events), installed, isListKnown = true)
    }

    private fun show(canChoose: Boolean = true) = compose.setContent {
        SignalKTheme(Look.LIGHT) { HistoryList(choice, canChoose, {}, opened::add) { sent += it; answer.await() } }
    }

    private fun row(name: String) = compose.onNodeWithText(name)

    @Test fun aServerTooOldToChooseSaysSo() {
        show(canChoose = false)
        row("Which plugin to use for trends and past trips.").assertIsDisplayed()
        row("Needs a newer Signal K").assertIsDisplayed()
        row("Update Signal K to choose which plugin to use.").assertIsDisplayed()
    }

    @Test fun waitsForTheServerAndForOneThatIsStarting() {
        show()
        row("Nothing is keeping history").assertDoesNotExist()
        say(emptyList(), chosen = "influx")
        row("InfluxDB isn’t running").assertDoesNotExist()
        row("Find a plugin").assertDoesNotExist()
        say(emptyList(), chosen = "influx", isAvailable = false)
        row("InfluxDB isn’t running").assertIsDisplayed()
    }

    @Test fun withNothingKeepingHistoryItLeadsToTheChosenPluginOrToFindingOne() {
        say(emptyList(), chosen = "influx", isAvailable = false)
        show()
        row("InfluxDB").performClick()
        say(emptyList())
        row("Nothing is keeping history").assertIsDisplayed()
        row("Find a plugin").performClick()
        assertEquals(listOf(Screen.Plugin("@signalk/influx"), Screen.Web("/plugins/add?q=history")), opened)
    }

    @Test fun choosingOneShowsItAtOnceAndWaitsForTheServer() {
        say(listOf("influx", "parquet"))
        show()
        row("InfluxDB").assertIsSelected().performClick()
        assertEquals("It is in use already", emptyList<String>(), sent)
        row("Parquet").assertIsNotSelected().performClick()
        row("Parquet").assertIsSelected().assertIsNotEnabled()
        row("InfluxDB").assertIsNotSelected().assertIsNotEnabled()
        answer.complete(Unit)
        row("Parquet").assertIsSelected().assertIsEnabled()
        say(listOf("influx", "parquet"), inUse = "parquet")
        row("Parquet").assertIsSelected()
        // Another admin chooses the first again.
        say(listOf("influx", "parquet"), inUse = "influx")
        row("InfluxDB").assertIsSelected()
        assertEquals(listOf("parquet"), sent)
    }

    @Test fun oneThatStopsAfterTheAnswerLeavesTheOneInUse() {
        say(listOf("influx", "parquet"))
        show()
        row("Parquet").performClick()
        answer.complete(Unit)
        row("Parquet").assertIsSelected()
        say(listOf("influx"), chosen = "parquet")
        row("Parquet").assertDoesNotExist()
        row("InfluxDB").assertIsSelected()
        // It is back, and the server uses it again only once it says so.
        say(listOf("influx", "parquet"), chosen = "parquet")
        row("InfluxDB").assertIsSelected()
    }

    @Test fun oneThatStopsBeforeTheAnswerLeavesTheOneInUse() {
        say(listOf("influx", "parquet"))
        show()
        row("Parquet").performClick()
        say(listOf("influx"), chosen = "parquet")
        row("InfluxDB").assertIsSelected()
        answer.complete(Unit)
        say(listOf("influx", "parquet"), chosen = "parquet")
        row("InfluxDB").assertIsSelected()
    }

    @Test fun anEventDuringTheSaveLeavesTheChoiceUntilTheAnswer() {
        say(listOf("influx", "parquet"))
        show()
        row("Parquet").performClick()
        say(listOf("influx", "parquet", "kip"))
        row("Parquet").assertIsSelected()
        answer.complete(Unit)
        // From then on the page goes by what the server said last.
        row("InfluxDB").assertIsSelected()
        say(listOf("influx", "parquet", "kip"), inUse = "parquet")
        row("Parquet").assertIsSelected()
    }

    /** The page only draws the last of them, which is the same as what it showed before. */
    @Test fun anotherAdminsChoiceRightAfterThisOneShows() {
        say(listOf("influx", "parquet"))
        show()
        row("Parquet").performClick()
        row("Parquet").assertIsSelected()
        compose.runOnUiThread {
            say(listOf("influx", "parquet"), inUse = "parquet")
            say(listOf("influx", "parquet"), inUse = "influx")
        }
        answer.complete(Unit)
        row("InfluxDB").assertIsSelected()
        row("Parquet").assertIsNotSelected()
    }

    @Test fun aChoiceGoesBackWhenItIsNotSaved() {
        say(listOf("influx", "parquet"))
        show()
        row("Parquet").performClick()
        answer.completeExceptionally(ServerError(500, "Failed to save settings: disk full"))
        row("Couldn’t save").assertIsDisplayed()
        row("Failed to save settings: disk full").assertIsDisplayed()
        row("Close").performClick()
        row("InfluxDB").assertIsSelected().assertIsEnabled()
    }

    @Test fun theOnlyOneCanBeChosenOnlyWhileItStandsIn() {
        say(listOf("parquet"))
        show()
        row("Parquet").assertIsSelected().assertIsNotEnabled()
        say(listOf("parquet"), chosen = "influx", isAvailable = false)
        row("InfluxDB isn’t running, so Parquet is in use for now. InfluxDB takes over when it’s enabled.").performClick()
        assertEquals(listOf<Screen>(Screen.Plugin("@signalk/influx")), opened)
        row("Parquet").assertIsSelected().assertIsEnabled().performClick()
        assertEquals(listOf("parquet"), sent)
    }

    @Test fun itsAddressOpensIt() {
        assertEquals(Screen.History, settingsScreen(BoatSettings.HISTORY_PAGE))
        assertEquals("/settings/history", BoatSettings.HISTORY_PAGE)
        assertEquals(Screen.History, Screen.at(Screen.History.address))
    }
}
