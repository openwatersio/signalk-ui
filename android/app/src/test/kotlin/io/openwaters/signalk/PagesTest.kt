package io.openwaters.signalk

import android.app.Application
import androidx.activity.compose.LocalActivityResultRegistryOwner
import androidx.activity.result.ActivityResultRegistry
import androidx.activity.result.ActivityResultRegistryOwner
import androidx.activity.result.contract.ActivityResultContract
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.platform.UriHandler
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.width
import androidx.core.app.ActivityOptionsCompat
import androidx.test.core.app.ApplicationProvider
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import androidx.lifecycle.compose.LocalLifecycleOwner
import io.openwaters.signalk.alerts.Alerts
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Side
import io.openwaters.signalk.core.ValuePart
import io.openwaters.signalk.pages.AddServerPage
import io.openwaters.signalk.pages.AlertsPage
import io.openwaters.signalk.pages.JoinPage
import io.openwaters.signalk.pages.Joining
import io.openwaters.signalk.pages.ServersPage
import io.openwaters.signalk.pages.SettingsPage
import io.openwaters.signalk.pages.SignInPage
import io.openwaters.signalk.pages.signedInAs
import io.openwaters.signalk.server.Clients
import io.openwaters.signalk.server.SavedServer
import io.openwaters.signalk.server.ServerStore
import io.openwaters.signalk.server.Servers
import java.net.ServerSocket
import kotlin.math.absoluteValue
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.emptyFlow
import kotlinx.coroutines.flow.flowOf
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import androidx.compose.ui.test.junit4.StateRestorationTester
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

private const val PHONE = "w411dp-h891dp-port"
private const val PHONE_ON_ITS_SIDE = "w891dp-h411dp-land"
private const val TABLET = "w1280dp-h800dp-land"

/** What a page looks like on each kind of screen, and at the largest text. The boats here never answer. */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE) // Without it, every letter is a dot wide.
@Config(application = Application::class, sdk = [36], qualifiers = PHONE)
class PagesTest {
    @get:Rule val compose = createComposeRule()
    private val context = ApplicationProvider.getApplicationContext<Application>()
    private val alerts = Alerts(context) {}

    private fun boats(count: Int) = Servers(object : ServerStore {
        override fun load() = List(count) { SavedServer(id = "$it", self = "urn:$it", name = "Boat $it", addresses = listOf("http://boat$it.local:3000")) }
        override fun save(servers: List<SavedServer>) = Unit
        override var openId: String? = "0"
    }, Clients(), CoroutineScope(Dispatchers.Unconfined))

    private fun show(textSize: Float = 1f, page: @Composable () -> Unit) = compose.setContent {
        SignalKTheme(Look.LIGHT) {
            CompositionLocalProvider(LocalDensity provides Density(LocalDensity.current.density, textSize), page)
        }
    }

    private fun showApp(textSize: Float = 1f) = show(textSize) {
        var appearance by remember { mutableStateOf(Appearance.NIGHT) }
        MainScreen(remember { boats(2) }, alerts, rememberNavigator(), appearance) { appearance = it }
    }

    @Test fun thePrivacyPolicyOpensInTheBrowser() {
        val opened = mutableListOf<String>()
        val browser = object : UriHandler { override fun openUri(uri: String) { opened += uri } }
        val servers = boats(1)
        val session = servers.all.value.first()
        show { CompositionLocalProvider(LocalUriHandler provides browser) { SettingsPage(session, alerts, Appearance.NIGHT) {} } }
        compose.onNode(hasScrollToNodeAction()).performScrollToNode(hasText("Privacy policy"))
        text("Privacy policy").performClick()
        assertEquals(listOf("https://github.com/openwatersio/signalk-ui/blob/main/PRIVACY.md"), opened)
    }

    private fun text(words: String) = compose.onNodeWithText(words, useUnmergedTree = true)
    private val SemanticsNodeInteraction.box get() = getBoundsInRoot()

    private fun assertWhole(words: String) {
        val layouts = mutableListOf<TextLayoutResult>()
        text(words).fetchSemanticsNode().config[SemanticsActions.GetTextLayoutResult].action!!(layouts)
        val (needs, has) = layouts.single().run { multiParagraph.intrinsics.maxIntrinsicWidth to layoutInput.constraints.maxWidth }
        assertTrue("“$words” needs $needs and has $has", needs <= has)
    }

    @Test fun noLineOfAHeadingHoldsOneWord() {
        val title = "Weather Forecast has a problem"
        show { CenteredPage(title) {} }
        val layouts = mutableListOf<TextLayoutResult>()
        text(title).fetchSemanticsNode().config[SemanticsActions.GetTextLayoutResult].action!!(layouts)
        val lines = layouts.single().run { (0 until lineCount).map { title.substring(getLineStart(it), getLineEnd(it)).trim() } }
        assertEquals(listOf("Weather Forecast", "has a problem"), lines)
    }

    @Test fun theColorChosenIsMarkedAtOnce() {
        showApp()
        text("Settings").performClick()
        text("Appearance").performClick()
        compose.onNodeWithText("Dark").performClick()
        compose.onNodeWithText("Dark").assertIsSelected()
    }

    @Test fun notificationsHasItsTabOnAPhone() {
        showApp()
        for (label in listOf("Home", "Data", "Notifications", "Settings")) text(label).assertIsDisplayed()
    }

    @Test fun everyMenuLabelIsWholeAtTheLargestText() {
        showApp(textSize = 2f)
        for (place in Place.entries - Place.PLUGINS) assertWhole(place.label)
    }

    @Test @Config(qualifiers = "w320dp-h640dp-port")
    fun everyMenuLabelIsWholeOnASmallPhone() {
        showApp(textSize = 2f)
        for (place in Place.entries - Place.PLUGINS) assertWhole(place.label)
    }

    @Test @Config(qualifiers = "w800dp-h1280dp-port")
    fun everyMenuLabelIsWholeOnAnUprightTablet() {
        showApp(textSize = 2f)
        for (place in Place.entries - Place.PLUGINS) assertWhole(place.label)
    }

    @Test fun anAngleSaysItsSideAndStaysPutWhenTheSideChanges() {
        var side by mutableStateOf(Side.PORT)
        show { ReadingText(listOf(ValuePart(text = "10°", side = side, isSided = true)), MaterialTheme.typography.bodyLarge) }
        val before = text("10° port").box
        side = Side.STARBOARD
        assertEquals(before, text("10° starboard").box)
    }

    @Test fun aButtonStaysAtTheEndOfItsRowAtTheLargestText() {
        show(textSize = 2f) { ServersPage(remember { boats(1) }, {}, {}, {}) }
        val button = compose.onNodeWithContentDescription("More for Boat 0").box
        assertTrue("It is at $button", button.left > 300.dp)
        assertTrue("It is at $button, and the name at ${text("Boat 0").box}", button.top < text("Boat 0").box.bottom)
    }

    @Test fun aValueGoesUnderItsNameAtTheLargestText() {
        show(textSize = 2f) { Row("Voltage", value = { Text("12.8 V") }) }
        assertTrue(text("12.8 V").box.top >= text("Voltage").box.bottom)
    }

    @Test fun theLastBoatCanBeScrolledClearOfTheAddButton() {
        show(textSize = 2f) { ServersPage(remember { boats(20) }, {}, {}, {}) }
        compose.onNode(hasScrollToNodeAction()).performScrollToNode(hasText("Boat 19"))
        compose.onNode(hasScrollToNodeAction()).fetchSemanticsNode().config[SemanticsActions.ScrollBy].action!!(0f, 10_000f)
        compose.waitForIdle()
        val button = compose.onNodeWithContentDescription("Add a boat").box
        assertTrue(compose.onNodeWithContentDescription("More for Boat 19").box.bottom <= button.top)
    }

    @Test @Config(qualifiers = PHONE_ON_ITS_SIDE)
    fun aPhoneOnItsSideHasItsMenuAtTheSideAndASmallTitle() {
        showApp()
        text("Settings").performClick()
        assertTrue(text("Home").box.right < text("Boats").box.left)
        for (row in listOf("Boats", "Alerts")) compose.onNodeWithText(row).assertIsDisplayed()
    }

    @Test @Config(qualifiers = TABLET)
    fun aFormStaysNarrowOnATablet() {
        show { AddServerPage(remember { boats(0) }, onBack = {}, nearby = { flowOf(Nearby()) }, onAdded = { _, _, _ -> }) }
        compose.onNodeWithText("Enter an address").performClick()
        assertForm("Connect", title = "Enter an address")
    }

    @Test fun aPhoneAnAdminLetInIsNotNamedByItsId() {
        assertEquals("Approved by an admin", signedInAs("fcbfdc97-0386-4541-995b-b0568a3d7b6d"))
        assertEquals("Signed in as skipper", signedInAs("skipper"))
    }

    @Test fun boatsGoByTheirNamesUnlessTwoShareOne() {
        fun boat(name: String, host: String) = NearbyBoat(name, null, listOf("http://$host:3000"))
        show { AddServerPage(remember { boats(0) }, onBack = {}, nearby = { flowOf(Nearby(listOf(boat("Wren", "wren.local"), boat("Aurora", "a.local"), boat("Aurora", "b.local")))) }) { _, _, _ -> } }
        text("Wren").assertIsDisplayed()
        text("wren.local:3000").assertDoesNotExist()
        text("a.local:3000").assertIsDisplayed()
        text("b.local:3000").assertIsDisplayed()
    }

    @Test fun onlyTheBoatBeingConnectedToSpinsWhileItsAddressesChange() {
        fun boat(self: String, vararg hosts: String) = NearbyBoat("Aurora", self, hosts.map { "http://$it:3000" })
        // Nothing answers there, and it takes a while to find out.
        val found = MutableStateFlow(Nearby(listOf(boat("a", "192.0.2.1"), boat("b", "192.0.2.2"))))
        show { AddServerPage(remember { boats(0) }, onBack = {}, nearby = { found }) { _, _, _ -> } }
        val spinners = compose.onAllNodes(SemanticsMatcher.expectValue(SemanticsProperties.ProgressBarRangeInfo, ProgressBarRangeInfo.Indeterminate), useUnmergedTree = true)
        spinners.assertCountEquals(0)
        compose.mainClock.autoAdvance = false
        text("192.0.2.1:3000").performClick()
        compose.mainClock.advanceTimeByFrame()
        spinners.assertCountEquals(1)
        found.value = Nearby(listOf(boat("a", "192.0.2.1", "192.0.2.3"), boat("b", "192.0.2.2")))
        compose.mainClock.advanceTimeBy(100)
        spinners.assertCountEquals(1)
    }

    @Test fun aBoatBeingLookedUpGetsLongerBeforeNoneAreFound() {
        val found = MutableStateFlow(Nearby(isLookingUp = true))
        compose.mainClock.autoAdvance = false
        show { AddServerPage(remember { boats(0) }, onBack = {}, nearby = { found }) { _, _, _ -> } }
        compose.mainClock.advanceTimeBy(15_000)
        text("Looking for boats…").assertIsDisplayed()
        compose.mainClock.advanceTimeBy(6_000)
        text("Try again").assertIsDisplayed()
        found.value = Nearby(listOf(NearbyBoat("Aurora", null, listOf("http://a.local:3000"))))
        compose.mainClock.advanceTimeBy(100)
        text("Aurora").assertIsDisplayed()
    }

    @Test fun noneAreFoundSoonWhenNoBoatIsBeingLookedUp() {
        val found = MutableStateFlow(Nearby(isLookingUp = true))
        compose.mainClock.autoAdvance = false
        show { AddServerPage(remember { boats(0) }, onBack = {}, nearby = { found }) { _, _, _ -> } }
        compose.mainClock.advanceTimeBy(7_000)
        text("No boats found").assertDoesNotExist()
        found.value = Nearby()
        compose.mainClock.advanceTimeBy(100)
        text("No boats found").assertIsDisplayed()
    }

    @Test fun comingBackLooksAgainFromTheStart() {
        var searches = 0
        val phone = object : LifecycleOwner { override val lifecycle = LifecycleRegistry(this) }
        phone.lifecycle.currentState = Lifecycle.State.RESUMED
        val aurora = NearbyBoat("Aurora", null, listOf("http://a.local:3000"))
        compose.mainClock.autoAdvance = false
        show {
            CompositionLocalProvider(LocalLifecycleOwner provides phone) {
                AddServerPage(remember { boats(0) }, onBack = {}, nearby = { if (++searches == 1) flowOf(Nearby(listOf(aurora))) else emptyFlow() }) { _, _, _ -> }
            }
        }
        compose.mainClock.advanceTimeBy(10_000)
        text("Aurora").assertIsDisplayed()
        for (state in listOf(Lifecycle.State.CREATED, Lifecycle.State.RESUMED)) compose.runOnUiThread { phone.lifecycle.currentState = state }
        compose.mainClock.advanceTimeBy(1_000)
        text("Aurora").assertDoesNotExist()
        text("Looking for boats…").assertIsDisplayed()
        compose.mainClock.advanceTimeBy(6_000)
        text("No boats found").assertIsDisplayed()
    }

    @Test fun goingBackGivesUpOnTheAddress(): Unit = ServerSocket(0).use { silent ->
        show { AddServerPage(remember { boats(0) }, onBack = {}, nearby = { flowOf(Nearby()) }) { _, _, _ -> } }
        text("Enter an address").performClick()
        compose.onNode(hasSetTextAction()).performTextInput("127.0.0.1:${silent.localPort}")
        text("Connect").performClick()
        val asked = silent.accept()
        compose.onNodeWithContentDescription("Back").performClick()
        // Hanging up is an answer too, and nobody waits for it any more.
        asked.close()
        silent.close()
        val until = System.currentTimeMillis() + 1500
        while (System.currentTimeMillis() < until) {
            compose.waitForIdle()
            compose.onNodeWithText("Can’t reach", substring = true).assertDoesNotExist()
            Thread.sleep(50)
        }
    }

    @Test fun theDemoIsOfferedToSomeoneWithABoat() {
        val servers = boats(1)
        val own = servers.open.value
        var added: List<Any?>? = null
        show { AddServerPage(servers, onBack = {}, nearby = { flowOf(Nearby()) }) { boat, last, asks -> added = listOf(boat, last, asks) } }
        text("Try the demo").performClick()
        val demo = servers.all.value.single { it.saved.value.isDemo }
        assertEquals(demo, servers.open.value)
        assertEquals(listOf(demo.id, own?.id, false), added)
    }

    @Test @Config(qualifiers = TABLET)
    fun theWaysInStayNarrowOnATablet() {
        val session = boats(1).all.value.single()
        show { JoinPage(session, Joining.CLOSED, onDone = null) }
        val button = compose.onNodeWithText("Sign in with a password").box
        assertTrue("It is ${button.width} wide", button.width <= FORM_WIDTH)
    }

    @Test @Config(qualifiers = TABLET)
    fun signingInStaysNarrowOnATablet() {
        val session = boats(1).all.value.single()
        show { SignInPage(session, onBack = {}) }
        assertTrue(compose.onNodeWithText("Sign in").box.width <= FORM_WIDTH)
    }

    /** A password is dots to a screen reader as it is on the screen, until someone shows it. */
    @Test fun thePasswordToSignInWithIsReadAsDots() {
        val session = boats(1).all.value.single()
        show { SignInPage(session, onBack = {}) }
        val field = compose.onNode(hasText("Password") and hasSetTextAction())
        field.performTextInput("secret")
        assertEquals("••••••", compose.readBy(field).text.toString())
        assertTrue(compose.readBy(field).isPassword)
        assertEquals("secret", field.typed())
        compose.onNodeWithContentDescription("Show password").performClick()
        assertEquals("secret", compose.readBy(field).text.toString())
    }

    /** What Android keeps of a page while the app is away is written to its storage, so the password isn't in it. */
    @Test fun thePasswordToSignInWithIsNotKeptWhileTheAppIsAway() {
        val session = boats(1).all.value.single()
        val restoration = StateRestorationTester(compose)
        restoration.setContent { SignalKTheme(Look.LIGHT) { SignInPage(session, onBack = {}) } }
        val name = compose.onNode(hasText("User name") and hasSetTextAction())
        val password = compose.onNode(hasText("Password") and hasSetTextAction())
        name.performTextInput("admin")
        password.performTextInput("secret")
        assertEquals("secret", password.typed())
        restoration.emulateSavedInstanceStateRestore()
        assertEquals("admin", name.typed())
        assertEquals("", password.typed())
    }

    private fun assertForm(button: String, title: String) {
        val form = compose.onNodeWithText(button).box
        assertTrue("It is ${form.width} wide", form.width <= FORM_WIDTH)
        // A large title is there twice: at its full size, and small for once the page scrolls.
        val titles = compose.onAllNodesWithText(title, useUnmergedTree = true)
        val lefts = List(titles.fetchSemanticsNodes().size) { titles[it].box.left }
        assertTrue("The titles are at $lefts, and the form at ${form.left}", lefts.any { (it - form.left).value.absoluteValue < 1f })
    }

    /** Answers every question the way someone who touches "Don't allow" does. */
    private object Refuses : ActivityResultRegistryOwner {
        override val activityResultRegistry = object : ActivityResultRegistry() {
            override fun <I, O> onLaunch(requestCode: Int, contract: ActivityResultContract<I, O>, input: I, options: ActivityOptionsCompat?) {
                @Suppress("UNCHECKED_CAST") dispatchResult(requestCode, false as O)
            }
        }
    }

    @Test fun refusingNotificationsStaysOnThePageAndSaysWhy() {
        show { CompositionLocalProvider(LocalActivityResultRegistryOwner provides Refuses) { AlertsPage(alerts) {} } }
        compose.onNode(hasText("Alerts") and hasClickAction()).performClick()
        compose.onNodeWithText("Open Android’s settings").assertIsDisplayed()
        assertFalse(alerts.isOn)
        assertNull(shadowOf(context).nextStartedActivity)
    }
}
