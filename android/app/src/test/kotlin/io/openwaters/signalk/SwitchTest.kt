package io.openwaters.signalk

import android.app.Application
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasStateDescription
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import io.openwaters.signalk.core.BoatData
import io.openwaters.signalk.core.CellSize
import io.openwaters.signalk.core.Delta
import io.openwaters.signalk.core.Home
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.draw
import io.openwaters.signalk.pages.WidgetTile
import io.openwaters.signalk.server.ServerError
import kotlinx.coroutines.CompletableDeferred
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.IOException

private const val PATH = "electrical.switches.anchorLight.state"

/** A switch on Home, against a boat that answers when the test says so. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36])
class SwitchTest {
    @get:Rule val compose = createComposeRule()
    private var boat by mutableStateOf(BoatData())
    private var canWrite by mutableStateOf(true)
    private val asked = mutableListOf<Pair<String, Boolean>>()
    private val opened = mutableListOf<String>()
    private var answer = CompletableDeferred<Unit>()

    private val widget = Home.of(
        emptyList(), Json.parseToJsonElement("""{"pages":[{"items":[{"type":"widget","id":"1","widget":"switch","size":"2x1","paths":{"value":{"path":"$PATH"}}}]}]}""").jsonObject, null,
    ).items(null).filterIsInstance<Home.Item.Tile>().first().widget

    private fun report(value: String, puts: Boolean = true, state: String = "{}") {
        boat = boat.apply(Delta.from(Json.parseToJsonElement("""{"updates":[{"values":[{"path":"$PATH","value":$value,"state":$state}],"meta":[{"path":"$PATH","value":{"supportsPut":$puts}}]}]}""")), 0)
    }

    private fun show(value: String, puts: Boolean = true, state: String = "{}") {
        report(value, puts, state)
        compose.setContent {
            SignalKTheme(Look.LIGHT) {
                WidgetTile(boat.draw(widget), CellSize.WIDE, { opened += it }, Modifier.size(180.dp, 124.dp), onSwitch = if (!canWrite) null else { path, isOn ->
                    asked += path to isOn
                    answer.await()
                })
            }
        }
    }

    private val switch get() = compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.StateDescription))

    @Test fun movesAtOnceAndIsAnsweredByTheBoat() {
        show("false")
        switch.assertIsOff().performClick().assertIsOn()
        // Another touch waits for the answer to the first.
        switch.performClick().assertIsOn()
        assertEquals(listOf(PATH to true), asked)
        report("true")
        switch.assertIsOn().performClick().assertIsOff()
        assertEquals(listOf(PATH to true, PATH to false), asked)
        assertEquals(emptyList<String>(), opened)
    }

    @Test fun goesBackAndSaysWhyWhenItFails() {
        show("false")
        switch.performClick()
        answer.completeExceptionally(ServerError(502, "The relay did not answer"))
        compose.onNodeWithText("The relay did not answer").assertExists()
        compose.onNodeWithText("Couldn’t change it").assertExists()
        compose.onNodeWithText("Close").performClick()
        switch.assertIsOff()
        answer = CompletableDeferred<Unit>().apply { completeExceptionally(IOException("Canceled")) }
        switch.performClick()
        compose.onNodeWithText("Can’t reach Signal K.").assertExists()
    }

    @Test fun goesBackWhenTheBoatNeverReportsTheChange() {
        show("false")
        compose.mainClock.autoAdvance = false
        answer.complete(Unit)
        switch.performClick()
        compose.mainClock.advanceTimeBy(2_500)
        switch.assertIsOn()
        compose.mainClock.advanceTimeBy(1_000)
        switch.assertIsOff()
    }

    @Test fun oneThatIsNeitherIsTurnedOff() {
        show("null", state = """{"timedOut":true}""")
        switch.assert(hasStateDescription("Not heard lately")).performClick()
        assertEquals(listOf(PATH to false), asked)
    }

    @Test fun someoneWhoMayOnlyLookOpensItsValueBesideTheSwitch() {
        canWrite = false
        show("true")
        switch.assertIsOn().assertIsNotEnabled().performTouchInput { down(center); up() }
        assertEquals(emptyList<String>(), opened)
        compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.Role) and !SemanticsMatcher.keyIsDefined(SemanticsProperties.StateDescription))
            .performTouchInput { down(centerLeft); up() }
        assertEquals(listOf(PATH), opened)
        assertEquals(emptyList<Pair<String, Boolean>>(), asked)
    }

    @Test fun oneThatNothingTakesCannotBeMoved() {
        show("true", puts = false)
        switch.assertIsNotEnabled()
    }
}
