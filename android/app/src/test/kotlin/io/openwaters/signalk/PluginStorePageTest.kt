package io.openwaters.signalk

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import io.openwaters.signalk.core.Catalog
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Plugins
import io.openwaters.signalk.core.StarterSet
import io.openwaters.signalk.pages.PluginDetails
import io.openwaters.signalk.pages.PluginStore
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
class PluginStorePageTest {
    @get:Rule val compose = createComposeRule()

    private val ours = StarterSet.entries.entries.first { it.value.category == 2 }
    private val installed = Plugins().withLists(
        Json.parseToJsonElement("""[{"id":"have","packageName":"signalk-have","name":"Have","version":"1.0.0","data":{"enabled":true}}]"""), Json.parseToJsonElement("[]"),
    )
    private fun entry(name: String, more: String = "") = """{"name":"$name","version":"1.2.0"${if (more.isEmpty()) "" else ",$more"}}"""
    private val store = """{"available":[
        ${entry("signalk-zz-tides", """"displayName":"Tides","description":"Shows high and low water","requires":["signalk-zz-charts"],"indicators":{"rawMetrics":{"downloadsPerWeek":900}}""")},
        ${entry("signalk-zz-charts", """"displayName":"Charts","categories":["AIS"],"indicators":{"rawMetrics":{"downloadsPerWeek":500}}""")},
        ${entry("signalk-have", """"displayName":"Have","indicators":{"rawMetrics":{"downloadsPerWeek":100}}""")},
        ${entry("signalk-old", """"displayName":"Old","deprecated":true,"deprecationMessage":"Use Tides."""")},
        ${entry(ours.key, """"appIcon":"icon.png","updated":"2026-05-01","indicators":{"checks":[{"id":"compatible","status":"ok"},{"id":"loads","status":"ok"},{"id":"activates","status":"ok"}]}""")}
    ],"installed":[],"updates":[],"installing":[]}"""
    private var plugins by mutableStateOf(installed)
    private var catalog: Catalog? by mutableStateOf(installed.catalog(Json.parseToJsonElement(store)))
    private var isOffline by mutableStateOf(false)
    /** What the server says comes along with the one that is shown. */
    private var along = emptyList<String>()
    private var asked = CompletableDeferred(Unit)
    /** The session has an install of the one that is shown under way. */
    private var isInstalling by mutableStateOf(false)
    private val did = mutableListOf<String>()
    private var answer = CompletableDeferred<Unit>()

    private fun show(screen: Screen = Screen.AddPlugin()) = compose.setContent {
        SignalKTheme(Look.LIGHT) { PluginStore(screen, catalog?.following(plugins), isOffline, {}, { did += "retry" }, { did += "back" }) { did += "$it" } }
    }

    private fun showOne(id: String, restart: Boolean = false) = compose.setContent {
        SignalKTheme(Look.LIGHT) {
            val now = catalog!!.following(plugins)
            val plugin = now.all.find { it.id == id }
            PluginDetails(
                id, plugin, false, null, {}, { did += "back" }, { did += "$it" }, isOffline = isOffline, comesAlong = { asked.await(); along }, isInstalling = isInstalling,
                restart = if (restart) ({ androidx.compose.material3.Text("Restart Signal K to finish") }) else null,
                onInstall = { did += "install $it"; answer.await() },
            ) { _, _ -> }
        }
    }

    private fun scrollTo(text: String) = compose.onNode(hasScrollToNodeAction()).performScrollToNode(hasText(text))

    @Test fun theFirstPageHasTheMostUsedTheCategoriesAndTheWayToAll() {
        show()
        compose.onNodeWithText("Install a plugin").assertIsDisplayed()
        compose.onNodeWithText("Popular").assertIsDisplayed()
        compose.onNodeWithText("Shows high and low water").assertIsDisplayed()
        // What the boat has, and what its author gave up, isn't offered as popular.
        compose.onAllNodesWithText("Have").assertCountEquals(0)
        compose.onAllNodesWithText("Old").assertCountEquals(0)
        compose.onNodeWithText("Tides").performClick()
        scrollTo(StarterSet.categories[2])
        compose.onNodeWithText(StarterSet.categories[2]).performClick()
        scrollTo("All plugins")
        compose.onNodeWithText("All plugins").performClick()
        assertEquals(listOf("Plugin(id=signalk-zz-tides)", "PluginCategory(index=2)", "AllPlugins"), did)
    }

    @Test fun searchingFindsAmongAllOfThemAndSaysWhenNothingIsFound() {
        show(Screen.AddPlugin("tide"))
        compose.onNodeWithText("Tides").assertIsDisplayed()
        compose.onAllNodesWithText("Popular").assertCountEquals(0)
        compose.onNode(hasSetTextAction()).performTextReplacement("zzzz")
        compose.onNodeWithText("Nothing found for “zzzz”").assertIsDisplayed()
        compose.onNodeWithText("Try fewer words, or look through the categories.").assertIsDisplayed()
        compose.onNodeWithText("Show categories").performClick()
        compose.onNodeWithText("Popular").assertIsDisplayed()
    }

    @Test fun aCategoryHasItsPluginsAndSendsASearchForMoreToAllOfThem() {
        show(Screen.PluginCategory(2))
        compose.onNodeWithText(StarterSet.categories[2]).assertIsDisplayed()
        compose.onNodeWithText("Search ${StarterSet.categories[2]}").assertIsDisplayed()
        compose.onNodeWithText("Charts").assertIsDisplayed()
        compose.onAllNodesWithText("Tides").assertCountEquals(0)
        compose.onNode(hasSetTextAction()).performTextInput("tides")
        compose.onNodeWithText("Nothing in ${StarterSet.categories[2]} matches “tides”").assertIsDisplayed()
        compose.onNodeWithText("Search all plugins").performClick()
        assertEquals(listOf("AddPlugin(query=tides)"), did)
    }

    @Test fun allOfThemSayWhichTheBoatHasAndWhichAreOnTheirWay() {
        plugins = installed.hear(Json.parseToJsonElement("""{"type":"APP_STORE_CHANGED","data":{"installing":[{"name":"signalk-zz-charts","isInstalling":true}],"installed":[],"updates":[]}}"""))
        show(Screen.AllPlugins)
        compose.onNodeWithText("All plugins").assertIsDisplayed()
        compose.onNodeWithText("Installed").assertIsDisplayed()
        compose.onNodeWithText("Installing").assertIsDisplayed()
        compose.onNode(hasSetTextAction()).performTextInput("zzzz")
        compose.onNodeWithText("Try fewer words.").assertIsDisplayed()
    }

    @Test fun saysWhenTheStoreCantBeLoadedAndTriesAgain() {
        catalog = null
        isOffline = true
        show()
        compose.onNodeWithText("Couldn’t load the plugin store").assertIsDisplayed()
        compose.onNodeWithText("Signal K needs the internet to find new plugins. The ones you have still work.").assertIsDisplayed()
        compose.onNodeWithText("Try again").performClick()
        assertEquals(listOf("retry"), did)
    }

    @Test fun installsOneAfterSayingWhatComesAlong() {
        along = listOf("Charts")
        showOne("signalk-zz-tides")
        compose.onNodeWithText("Shows high and low water").assertIsDisplayed()
        compose.onNodeWithText("1.2.0").assertIsDisplayed()
        compose.onNodeWithText("Install").performClick()
        compose.onNodeWithText("Install Tides?").assertIsDisplayed()
        compose.onNodeWithText("It needs Charts, which is installed with it.").assertIsDisplayed()
        compose.onAllNodesWithText("Install")[1].performClick()
        assertEquals(listOf("install 1.2.0"), did)
        // Nobody asks twice while it is being asked for. Then the server's news of it takes the button's place.
        compose.onNodeWithText("Install").assertIsNotEnabled()
        answer.complete(Unit)
        plugins = installed.hear(Json.parseToJsonElement("""{"type":"APP_STORE_CHANGED","data":{"installing":[{"name":"signalk-zz-tides","isInstalling":true}],"installed":[],"updates":[]}}"""))
        compose.onNodeWithText("Installing…").assertIsNotEnabled()
    }

    @Test fun oneThatWasAskedForAndTheStoreLeavesOutSaysThatItIsBeingInstalled() {
        // A server that can't reach npm's search sends no news of a first install, and lists it nowhere.
        plugins = installed.holding("signalk-zz-tides", catalog!!.all.single { it.id == "signalk-zz-tides" })
        isInstalling = true
        showOne("signalk-zz-tides")
        compose.onNodeWithText("Installing…").assertIsNotEnabled()
        compose.onAllNodesWithText("Install").assertCountEquals(0)
        // Once npm's log has a result, or the app has connected again, it is as the store says.
        plugins = plugins.letGo("signalk-zz-tides")
        isInstalling = false
        compose.onNodeWithText("Install").assertIsEnabled()
    }

    @Test fun installsOneThatNeedsNothingElseAtOnceAndSaysWhenTheServerRefuses() {
        showOne("signalk-zz-charts")
        compose.onNodeWithText("Install").performClick()
        assertEquals(listOf("install 1.2.0"), did)
        compose.onNodeWithText("Install").assertIsNotEnabled()
        answer.completeExceptionally(ServerError(500, "npm is busy."))
        compose.onNodeWithText("Couldn’t install Charts").assertIsDisplayed()
        compose.onNodeWithText("npm is busy.").assertIsDisplayed()
    }

    @Test fun onceInstalledItOffersTheRestartThatFinishesIt() {
        plugins = installed.hear(Json.parseToJsonElement("""{"type":"APP_STORE_CHANGED","data":{"installing":[{"name":"signalk-zz-charts"}],"installed":[],"updates":[]}}"""))
        showOne("signalk-zz-charts", restart = true)
        compose.onNodeWithText("Installed. Restart Signal K to start using it.").assertIsDisplayed()
        compose.onNodeWithText("Restart Signal K to finish").assertIsDisplayed()
        compose.onAllNodesWithText("Install").assertCountEquals(0)
    }

    @Test fun oneItsAuthorGaveUpSaysSo() {
        showOne("signalk-old")
        compose.onNodeWithText("No longer maintained. Use Tides.").assertIsDisplayed()
    }

    @Test fun withoutTheStoreOneThatIsNotInstalledIsNotFound() {
        isOffline = true
        showOne("signalk-gone")
        compose.onNodeWithText("Not found").assertIsDisplayed()
        compose.onNodeWithText("It isn’t installed, and the plugin store can’t be loaded without the internet.").assertIsDisplayed()
    }

    @Test fun oneThatFailedBeforeCanBeTriedAgainAndIsAskedForOnce() {
        along = listOf("Charts")
        plugins = installed.hear(Json.parseToJsonElement(
            """{"type":"APP_STORE_CHANGED","data":{"installing":[{"name":"signalk-zz-tides","version":"1.2.0","isInstalling":false,"installFailed":true}],"installed":[],"updates":[]}}""",
        ))
        showOne("signalk-zz-tides")
        compose.onNodeWithText("Install failed.").assertIsDisplayed()
        compose.onNodeWithText("Install").performClick()
        compose.onNodeWithText("Install Tides?").assertIsDisplayed()
        compose.onAllNodesWithText("Install")[1].performClick()
        compose.waitForIdle()
        assertEquals(listOf("install 1.2.0"), did)
        compose.onNodeWithText("Install").assertIsNotEnabled()
        // One that gives up can be tried again at once, and is off again while that is asked.
        answer.completeExceptionally(ServerError(500, "npm is busy."))
        compose.onNodeWithText("npm is busy.").assertIsDisplayed()
        compose.onNodeWithText("Close").performClick()
        answer = CompletableDeferred()
        along = emptyList()
        compose.onNodeWithText("Install").performClick()
        assertEquals(listOf("install 1.2.0", "install 1.2.0"), did)
        compose.onNodeWithText("Install").assertIsNotEnabled()
    }

    @Test fun oneThatSomeoneElseBeganMeanwhileIsNotAskedForAgain() {
        along = listOf("Charts")
        asked = CompletableDeferred()
        showOne("signalk-zz-tides")
        compose.onNodeWithText("Install").performClick()
        plugins = installed.hear(Json.parseToJsonElement("""{"type":"APP_STORE_CHANGED","data":{"installing":[{"name":"signalk-zz-tides","isInstalling":true}],"installed":[],"updates":[]}}"""))
        compose.onNodeWithText("Installing…").assertIsDisplayed()
        asked.complete(Unit)
        compose.onAllNodesWithText("Install Tides?").assertCountEquals(0)
        assertEquals(emptyList<String>(), did)
    }

    @Test fun withoutAnAnswerAboutWhatComesAlongNothingIsInstalled() {
        asked = CompletableDeferred()
        showOne("signalk-zz-tides")
        compose.onNodeWithText("Install").performClick()
        compose.onNodeWithText("Install").assertIsNotEnabled()
        asked.completeExceptionally(java.io.IOException("Can’t reach Signal K."))
        compose.onNodeWithText("Couldn’t install Tides").assertIsDisplayed()
        compose.onNodeWithText("Can’t reach Signal K.").assertIsDisplayed()
        assertEquals(emptyList<String>(), did)
    }

    @Test fun oneThePageBeganBeforeItWasLeftCannotBeAskedForAgain() {
        isInstalling = true
        showOne("signalk-zz-charts")
        compose.onNodeWithText("Install").assertIsNotEnabled()
        isInstalling = false
        compose.onNodeWithText("Install").performClick()
        assertEquals(listOf("install 1.2.0"), did)
    }
}
