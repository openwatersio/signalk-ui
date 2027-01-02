package io.openwaters.signalk

import android.app.Application
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.test.SemanticsMatcher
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
import androidx.compose.ui.unit.dp
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Plugin
import io.openwaters.signalk.core.PluginAbout
import io.openwaters.signalk.core.Plugins
import io.openwaters.signalk.pages.PluginAboutList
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
class PluginAboutPageTest {
    @get:Rule val compose = createComposeRule()

    private fun json(text: String) = Json.parseToJsonElement(text)
    private val wind = """{"name":"signalk-wind","version":"1.5.0","displayName":"Wind","description":"Shows the wind.","author":"Ada","isPlugin":true,
        "npmUrl":"https://www.npmjs.com/package/signalk-wind","githubUrl":"https://github.com/ada/wind","requires":["signalk-depth","signalk-gone"],"recommends":["signalk-tides"],
        "screenshots":["/one.png","/broken.png"],"indicators":{"checks":[{"id":"compatible","status":"ok"},{"id":"loads","status":"ok"},{"id":"activates","status":"ok"}]}}"""
    private val known = Plugins()
        .withLists(json("""[{"id":"wind","packageName":"signalk-wind","name":"Wind","version":"1.4.0","data":{"enabled":true}},{"id":"depth","packageName":"signalk-depth","name":"Depth","version":"1.0.0","data":{"enabled":true}}]"""), json("[]"))
        .withStore(json("""{"available":[],"installed":[$wind,{"name":"signalk-depth","version":"1.0.0","description":"Shows the depth."}],"updates":[],"installing":[]}""")).all
    private var plugin by mutableStateOf(known.find { it.id == "signalk-wind" })
    private var isPending by mutableStateOf(false)
    private var error by mutableStateOf<String?>(null)
    private var detail by mutableStateOf<Result<PluginAbout>?>(null)
    private val did = mutableListOf<String>()
    private fun found(text: String) = Result.success(PluginAbout(json(text)))

    private var hasBrowser = true
    private val browser = object : UriHandler {
        override fun openUri(uri: String) { if (hasBrowser) did += uri else throw IllegalArgumentException("No browser") }
    }
    private fun show() = compose.setContent {
        CompositionLocalProvider(LocalUriHandler provides browser) {
            SignalKTheme(Look.LIGHT) {
                PluginAboutList(plugin, isPending, error, detail, known, {}, picture = { address, description, modifier, _, onBroken ->
                    if (address == "/broken.png") onBroken() else Box(modifier.width(100.dp).semantics { contentDescription = description })
                }, { did += "back" }, { did += "retry" }) { did += "$it" }
            }
        }
    }
    // The pictures scroll sideways inside the page.
    private val page = hasScrollAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange)
    private fun see(text: String) { compose.onNode(page).performScrollToNode(hasText(text)); compose.onNodeWithText(text).assertIsDisplayed() }

    @Test fun saysWhatThePluginIsFromTheListAloneAndMoreOnceTheStoreAnswers() {
        show()
        compose.onNodeWithText("Shows the wind.").assertIsDisplayed()
        for (text in listOf("Details", "Author", "Ada", "Version", "1.4.0", "Type", "Plugin", "Package", "signalk-wind", "Website", "github.com")) see(text)
        // The list's word on the tests waits for the store, which may have more to say.
        compose.onAllNodesWithText("Checks").assertCountEquals(0)
        detail = Result.failure(ServerError(500, "The store is away."))
        see("Checks")
        see("Installs and starts")
        detail = found("""{"readme":"# Wind","changelog":"## 1.5.0","changelogFormat":"markdown","indicators":{"checks":[{"id":"installs","status":"ok","title":"Installs"}]}}""")
        see("What’s new")
        compose.onNodeWithText("What’s new").performClick()
        compose.onNodeWithText("Checks").performClick()
        compose.onNode(page).performScrollToNode(hasText("Shows the wind."))
        compose.onNodeWithText("Shows the wind.").performClick()
        assertEquals(listOf("Web(page=/plugins/signalk-wind/changes)", "PluginChecks(id=signalk-wind)", "Web(page=/plugins/signalk-wind/about)"), did)
    }

    @Test fun opensThePackageAndTheWebsiteInTheBrowserAndCopesWithoutOne() {
        show()
        see("Website")
        compose.onNodeWithText("Website").performClick()
        compose.onNodeWithText("Package").performClick()
        hasBrowser = false
        compose.onNodeWithText("Website").performClick()
        assertEquals(listOf("https://github.com/ada/wind", "https://www.npmjs.com/package/signalk-wind"), did)
    }

    @Test fun listsThePluginsItNamesAndOpensTheOnesItKnows() {
        show()
        see("Required plugins")
        see("Installed along with it.")
        see("Depth")
        see("Shows the depth.")
        see("Installed")
        // One that neither the boat nor the store knows is only a name, and so is one the store hasn't told of yet.
        see("signalk-gone")
        see("Recommended plugins")
        see("signalk-tides")
        // What the store's answer about the plugin names counts too, once.
        detail = found("""{"requires":[{"name":"signalk-charts","installed":false},{"name":"signalk-depth"}],"recommends":["signalk-tides","signalk-log"]}""")
        see("signalk-charts")
        see("signalk-log")
        compose.onAllNodesWithText("Depth").assertCountEquals(1)
        compose.onNode(page).performScrollToNode(hasText("signalk-gone"))
        compose.onNodeWithText("signalk-gone").performClick()
        compose.onNodeWithText("Depth").performClick()
        assertEquals(listOf("Plugin(id=signalk-depth)"), did)
    }

    @Test fun showsItsPicturesWithoutTheBrokenOnesAndOneOfThemLarge() {
        show()
        compose.onNodeWithContentDescription("Screenshot 1 of Wind").assertIsDisplayed()
        compose.onAllNodesWithContentDescription("Screenshot 2 of Wind").assertCountEquals(0)
        compose.onNodeWithContentDescription("Screenshot 1 of Wind").performClick()
        compose.onNodeWithContentDescription("Close").assertIsDisplayed()
        compose.onAllNodesWithContentDescription("Screenshot 1 of Wind").assertCountEquals(2)
        compose.onNodeWithContentDescription("Close").performClick()
        compose.onAllNodesWithContentDescription("Close").assertCountEquals(0)
        // The store's own list of pictures comes first, and none is no strip.
        detail = found("""{"screenshots":[]}""")
        compose.onAllNodesWithContentDescription("Screenshot 1 of Wind").assertCountEquals(0)
    }

    @Test fun saysWhenTheDetailsWereSavedAndWhenThereIsNoPlugin() {
        detail = found("""{"fromCache":true,"storeAvailable":false,"fetchedAt":1780308000000}""")
        show()
        compose.onNodeWithText("The plugin store can’t be reached. These details were saved on June 1, 2026 and may be out of date.").assertIsDisplayed()
        plugin = known.find { it.id == "signalk-depth" }!!.copy(about = "")
        compose.onNodeWithText("No description").assertIsDisplayed()
        plugin = null
        isPending = true
        compose.onAllNodesWithText("Not found").assertCountEquals(0)
        // Plugins that couldn't be read are said, where waiting would never end.
        error = "Signal K answered with an error (500)."
        compose.onNodeWithText("Couldn’t load your plugins").assertIsDisplayed()
        compose.onNodeWithText("Signal K answered with an error (500).").assertIsDisplayed()
        isPending = false
        compose.onNodeWithText("Not found").assertIsDisplayed()
    }

    @Test fun marksAPluginItNamesThatHasAProblemAndShowsOnlyThePicturesTheBoatServes() {
        val old = known.find { it.id == "signalk-depth" }!!.copy(deprecated = "Use another.")
        compose.setContent {
            SignalKTheme(Look.LIGHT) {
                PluginAboutList(plugin!!.copy(screenshots = listOf("https://unpkg.com/a.png", "/one.png", "/one.png", "//cdn.example.com/b.png")), false, null, null, known.map { if (it.id == old.id) old else it }, {}, picture = { _, description, modifier, _, _ ->
                    Box(modifier.width(100.dp).semantics { contentDescription = description })
                }, {}, {}) {}
            }
        }
        // The app asks nobody but the boat for pictures, and one listed twice is one picture.
        compose.onAllNodesWithContentDescription("Screenshot 1 of Wind").assertCountEquals(1)
        compose.onAllNodesWithContentDescription("Screenshot 2 of Wind").assertCountEquals(0)
        compose.onNode(page).performScrollToNode(hasText("Depth"))
        compose.onNodeWithContentDescription("Has a problem").assertIsDisplayed()
    }
}
