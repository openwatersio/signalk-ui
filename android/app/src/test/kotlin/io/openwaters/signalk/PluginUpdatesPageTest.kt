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
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Plugins
import io.openwaters.signalk.pages.PluginUpdates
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
class PluginUpdatesPageTest {
    @get:Rule val compose = createComposeRule()

    private fun plugin(id: String) = """{"id":"$id","packageName":"signalk-$id","name":"$id","version":"1.0.0","data":{"enabled":true},"schema":{}}"""
    private val lists = Plugins().withLists(Json.parseToJsonElement("[${plugin("wind")},${plugin("depth")},${plugin("tides")}]"), Json.parseToJsonElement("[]"))
    private fun store(updates: String, installing: String = "", more: String = "") = Json.parseToJsonElement("""{"available":[],"installed":[],"updates":[$updates],"installing":[$installing]$more}""")
    private val two = """{"name":"signalk-wind","version":"2.0.0"},{"name":"signalk-depth","version":"1.5.0"}"""

    private var plugins by mutableStateOf(lists.withStore(store(two)))
    private val did = mutableListOf<String>()
    /** What the server says comes along with each package. */
    private val along = mutableMapOf<String, List<String>>()
    /** The server's answer about what comes along with a package, where a test holds it back. */
    private val alongAnswers = mutableMapOf<String, CompletableDeferred<Unit>>()
    private var answer = CompletableDeferred<Unit>()
    /** The server's answer for one package, where a test gives each its own. */
    private val answers = mutableMapOf<String, CompletableDeferred<Unit>>()
    /** What goes wrong with the update of a package, where a test has one fail. */
    private val failing = mutableMapOf<String, IOException>()
    private var error by mutableStateOf<String?>(null)
    private var storeError by mutableStateOf<String?>(null)
    /** What the session has been asked to install and the store doesn't list yet. */
    private var installs by mutableStateOf(emptySet<String>())

    private fun show() = compose.setContent {
        SignalKTheme(Look.LIGHT) {
            PluginUpdates(plugins, error, storeError, installs, {}, { did += "back" }, { did += "$it" }, comesAlong = { alongAnswers[it.id]?.await(); along[it.id].orEmpty() }, onCheck = { did += if (it) "check" else "pull"; answer.await() }, onUpdate = { it, shown ->
                did += "update ${it.id} ${shown ?: "newest"}"
                failing[it.id]?.let { throw it }
                answers[it.id]?.await() ?: answer.await()
            })
        }
    }

    @Test fun listsWhatHasANewerVersionWithTheVersionsAndUpdatesOne() {
        show()
        compose.onNodeWithText("2 available").assertIsDisplayed()
        compose.onNodeWithText("1.0.0 to 2.0.0").assertIsDisplayed()
        compose.onNodeWithText("1.0.0 to 1.5.0").assertIsDisplayed()
        compose.onNodeWithText("wind").performClick()
        compose.onNodeWithContentDescription("Update wind").performClick()
        assertEquals(listOf("Plugin(id=signalk-wind)", "update signalk-wind 2.0.0"), did)
        // Nobody asks twice, and the server's news of it takes the button away.
        compose.onNodeWithContentDescription("Update wind").assertIsNotEnabled()
        answer.complete(Unit)
        plugins = lists.withStore(store(two, """{"name":"signalk-wind","version":"2.0.0","isInstalling":true}"""))
        compose.onNodeWithText("1 available").assertIsDisplayed()
        compose.onNodeWithText("Updating").assertIsDisplayed()
        compose.onNodeWithContentDescription("Update wind").assertDoesNotExist()
    }

    @Test fun updatesAllOfThemThatAreNotOnTheirWayAndSaysWhenOneIsRefused() {
        show()
        compose.onNodeWithContentDescription("Update depth").performClick()
        compose.onNodeWithText("Update all").performClick()
        assertEquals(listOf("update signalk-depth 1.5.0", "update signalk-wind newest"), did)
        compose.onAllNodesWithText("Update all").assertCountEquals(0)
    }

    @Test fun everyRefusalOfUpdateAllIsSaidOneAfterAnother() {
        answers["signalk-depth"] = CompletableDeferred()
        answers["signalk-wind"] = CompletableDeferred()
        show()
        compose.onNodeWithText("Update all").performClick()
        answers["signalk-depth"]!!.completeExceptionally(ServerError(500, "npm is busy."))
        answers["signalk-wind"]!!.completeExceptionally(ServerError(404, "No such plugin."))
        compose.onNodeWithText("Couldn’t update depth").assertIsDisplayed()
        compose.onNodeWithText("npm is busy.").assertIsDisplayed()
        compose.onNodeWithText("Close").performClick()
        compose.onNodeWithText("Couldn’t update wind").assertIsDisplayed()
        compose.onNodeWithText("No such plugin.").assertIsDisplayed()
        compose.onNodeWithText("Close").performClick()
        // Both can be tried again.
        compose.onNodeWithText("Update all").assertIsDisplayed()
    }

    @Test fun oneTheSessionIsAlreadyUpdatingCannotBeAskedForAgainFromAPageOpenedLater() {
        installs = setOf("signalk-wind")
        show()
        compose.onNodeWithContentDescription("Update wind").assertIsNotEnabled()
        compose.onNodeWithText("Update all").performClick()
        assertEquals(listOf("update signalk-depth newest"), did)
    }

    @Test fun waitsForTheStoreAndSaysWhenThePluginsCannotBeRead() {
        plugins = lists
        show()
        compose.onAllNodesWithText("Couldn’t check for updates").assertCountEquals(0)
        compose.onAllNodesWithText("Everything is up to date").assertCountEquals(0)
        // News of a change before the store has answered doesn't say whether it could be asked.
        plugins = lists.hear(Json.parseToJsonElement("""{"type":"APP_STORE_CHANGED","data":{"installing":[],"installed":[],"updates":[]}}"""))
        compose.onAllNodesWithText("Everything is up to date").assertCountEquals(0)
        // A store that doesn't answer is said, with the way to try again.
        storeError = "Signal K answered with an error (500)."
        compose.onNodeWithText("Couldn’t check for updates").assertIsDisplayed()
        compose.onNodeWithText("Try again").assertIsDisplayed()
        plugins = Plugins()
        error = "Can’t reach Signal K."
        compose.onNodeWithText("Couldn’t load your plugins").assertIsDisplayed()
    }

    @Test fun oneThatFailedCanBeTriedAgainAndOnesThatAreDoneSaySo() {
        plugins = lists.withStore(store(
            """{"name":"signalk-wind","version":"2.0.0"}""",
            """{"name":"signalk-wind","version":"2.0.0","isInstalling":false,"installFailed":true},{"name":"signalk-depth","version":"1.5.0","isInstalling":false}""",
        ))
        show()
        compose.onNodeWithText("1 available").assertIsDisplayed()
        compose.onNodeWithText("Update failed").assertIsDisplayed()
        compose.onNodeWithText("Needs restart").assertIsDisplayed()
        compose.onNodeWithText("Try again").performClick()
        // A failed one opens the web UI's page, which has npm's log.
        compose.onNodeWithText("wind").performClick()
        assertEquals(listOf("update signalk-wind 2.0.0", "Web(page=/plugins/signalk-wind)"), did)
        plugins = lists.withStore(store("", """{"name":"signalk-depth","version":"1.5.0","isInstalling":false}"""))
        compose.onNodeWithText("Updated").assertIsDisplayed()
        compose.onAllNodesWithText("Update all").assertCountEquals(0)
    }

    @Test fun saysWhenNothingIsNewAndWhenTheServerCouldNotAsk() {
        plugins = lists.withStore(store(""))
        show()
        compose.onNodeWithText("Everything is up to date").assertIsDisplayed()
        plugins = lists.withStore(store("", more = ""","storeAvailable":false"""))
        compose.onNodeWithText("Couldn’t check for updates").assertIsDisplayed()
        compose.onNodeWithText("This needs the internet.").assertIsDisplayed()
        compose.onNodeWithText("Try again").performClick()
        assertEquals(listOf("check"), did)
        answer.completeExceptionally(ServerError(502, "The store didn’t answer."))
        compose.onNodeWithText("The store didn’t answer.").assertIsDisplayed()
    }

    @Test fun oneUpdateAsksAboutWhatComesAlongAndUpdateAllDoesNot() {
        along["signalk-wind"] = listOf("signalk-charts")
        show()
        compose.onNodeWithContentDescription("Update wind").performClick()
        compose.onNodeWithText("Install wind?").assertIsDisplayed()
        compose.onNodeWithText("It needs signalk-charts, which is installed with it.").assertIsDisplayed()
        compose.onNodeWithText("Cancel").performClick()
        assertEquals(emptyList<String>(), did)
        compose.onNodeWithContentDescription("Update wind").performClick()
        compose.onNodeWithText("Install").performClick()
        assertEquals(listOf("update signalk-wind 2.0.0"), did)
        // One with nothing coming along isn't asked about.
        compose.onNodeWithContentDescription("Update depth").performClick()
        assertEquals(listOf("update signalk-wind 2.0.0", "update signalk-depth 1.5.0"), did)
        compose.onAllNodesWithText("Install depth?").assertCountEquals(0)
    }

    @Test fun anUpdateThatWasOvertakenSaysSoInSignalKsWords() {
        // What the session says when the store's answers kept being overtaken.
        failing["signalk-wind"] = ServerError(503, "It didn’t answer.")
        show()
        compose.onNodeWithContentDescription("Update wind").performClick()
        compose.onNodeWithText("Couldn’t update wind").assertIsDisplayed()
        compose.onNodeWithText("It didn’t answer.").assertIsDisplayed()
    }

    @Test fun twoThatBringOthersAreAskedAboutOneAfterTheOtherAndEachAnswerIsForItsOwn() {
        along["signalk-wind"] = listOf("signalk-charts")
        along["signalk-depth"] = listOf("signalk-sounder")
        alongAnswers["signalk-wind"] = CompletableDeferred()
        alongAnswers["signalk-depth"] = CompletableDeferred()
        show()
        // The server takes its time to say what comes along, and meanwhile someone asks for the other one too.
        compose.onNodeWithContentDescription("Update wind").performClick()
        compose.onNodeWithContentDescription("Update depth").performClick()
        alongAnswers.getValue("signalk-wind").complete(Unit)
        alongAnswers.getValue("signalk-depth").complete(Unit)
        compose.onNodeWithText("Install wind?").assertIsDisplayed()
        compose.onNodeWithText("It needs signalk-charts, which is installed with it.").assertIsDisplayed()
        compose.onAllNodesWithText("Install depth?").assertCountEquals(0)
        compose.onNodeWithText("Install").performClick()
        assertEquals(listOf("update signalk-wind 2.0.0"), did)
        compose.onNodeWithText("Install depth?").assertIsDisplayed()
        compose.onNodeWithText("It needs signalk-sounder, which is installed with it.").assertIsDisplayed()
        compose.onNodeWithText("Cancel").performClick()
        assertEquals(listOf("update signalk-wind 2.0.0"), did)
        compose.onAllNodesWithText("Install depth?").assertCountEquals(0)
        compose.onAllNodesWithText("Install wind?").assertCountEquals(0)
    }

    @Test fun aQuestionAboutOneThatHasBegunSinceOrIsNoLongerOfferedCloses() {
        along["signalk-wind"] = listOf("signalk-charts")
        show()
        compose.onNodeWithContentDescription("Update wind").performClick()
        compose.onNodeWithText("Install wind?").assertIsDisplayed()
        // Someone else started it from another page.
        installs = setOf("signalk-wind")
        compose.onAllNodesWithText("Install wind?").assertCountEquals(0)
        // It is not asked again when that is over: nobody here asked since.
        installs = emptySet()
        compose.onAllNodesWithText("Install wind?").assertCountEquals(0)
        compose.onNodeWithContentDescription("Update wind").performClick()
        compose.onNodeWithText("Install wind?").assertIsDisplayed()
        plugins = lists.withStore(store("""{"name":"signalk-depth","version":"1.5.0"}"""))
        compose.onAllNodesWithText("Install wind?").assertCountEquals(0)
        plugins = lists.withStore(store(two))
        compose.onAllNodesWithText("Install wind?").assertCountEquals(0)
        // The store has another version by the time someone answers, which can bring other plugins along than the question named.
        compose.onNodeWithContentDescription("Update wind").performClick()
        compose.onNodeWithText("Install wind?").assertIsDisplayed()
        plugins = lists.withStore(store("""{"name":"signalk-wind","version":"3.0.0"},{"name":"signalk-depth","version":"1.5.0"}"""))
        compose.onAllNodesWithText("Install wind?").assertCountEquals(0)
        assertEquals(emptyList<String>(), did)
        // Asking again asks about that one.
        along["signalk-wind"] = listOf("signalk-charts", "signalk-weather")
        compose.onNodeWithContentDescription("Update wind").performClick()
        compose.onNodeWithText("It needs signalk-charts and signalk-weather, which are installed with it.").assertIsDisplayed()
        compose.onNodeWithText("Install").performClick()
        assertEquals(listOf("update signalk-wind 3.0.0"), did)
    }

    @Test fun anUpdateThatFailedWithoutTheInternetCanBeTriedAgainAndIsNotUpdated() {
        // What Signal K 2.39.0 says when it can't reach npm: nothing on offer, and what failed is still among what is changing.
        plugins = lists.withStore(store("", """{"name":"signalk-wind","version":"2.0.0","installFailed":true}""", ""","storeAvailable":false"""))
        show()
        compose.onNodeWithText("1 available").assertIsDisplayed()
        compose.onNodeWithText("Update failed").assertIsDisplayed()
        compose.onNodeWithText("1.0.0 to 2.0.0").assertIsDisplayed()
        compose.onAllNodesWithText("Updated").assertCountEquals(0)
        compose.onNodeWithText("Update all").assertIsDisplayed()
        compose.onNodeWithText("Try again").performClick()
        assertEquals(listOf("update signalk-wind 2.0.0"), did)
        // One that failed with nothing to try again is not updated either.
        plugins = lists.withStore(store("", """{"name":"signalk-wind","version":"1.0.0","installFailed":true},{"name":"signalk-depth","version":"1.5.0","isInstalling":false}"""))
        compose.onNodeWithText("Update failed").assertIsDisplayed()
        compose.onNodeWithText("Needs restart").assertIsDisplayed()
        compose.onAllNodesWithText("Updated").assertCountEquals(0)
        compose.onAllNodesWithText("Try again").assertCountEquals(0)
    }

    @Test fun pullingThePageDownChecksWithoutSayingThatTheServerHasNoInternet() {
        show()
        compose.onNodeWithText("2 available").performTouchInput { swipeDown(endY = centerY + 1500f) }
        assertEquals(listOf("pull"), did)
        answer.complete(Unit)
        // The menu's is asked for, and says so.
        compose.onNodeWithContentDescription("More").performClick()
        compose.onNodeWithText("Check for updates").performClick()
        assertEquals(listOf("pull", "check"), did)
    }

    @Test fun updateAllDoesNotAskAndAnUpdateThatFailedOnTheServerCanBeTriedAgain() {
        along["signalk-wind"] = listOf("signalk-charts")
        show()
        compose.onNodeWithText("Update all").performClick()
        assertEquals(listOf("update signalk-depth newest", "update signalk-wind newest"), did)
        compose.onAllNodesWithText("Install wind?").assertCountEquals(0)
        answer.complete(Unit)
        // What Signal K 2.39.0 says after a failure: the package is in `installing` and `available` only.
        plugins = lists.withStore(
            Json.parseToJsonElement(
                """{"available":[{"name":"signalk-wind","version":"2.0.0","installedVersion":"1.0.0"}],"installed":[],"updates":[],"installing":[{"name":"signalk-wind","version":"2.0.0","installFailed":true}]}""",
            ),
        )
        compose.onNodeWithText("1 available").assertIsDisplayed()
        compose.onNodeWithText("1.0.0 to 2.0.0").assertIsDisplayed()
        compose.onNodeWithText("Try again").assertIsDisplayed()
    }
}
