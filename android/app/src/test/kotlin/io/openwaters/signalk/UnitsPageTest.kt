package io.openwaters.signalk

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.UnitChoice
import io.openwaters.signalk.core.UnitPreset
import io.openwaters.signalk.pages.UnitsList
import kotlinx.coroutines.CompletableDeferred
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.IOException

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class UnitsPageTest {
    @get:Rule val compose = createComposeRule()

    private var choice by mutableStateOf(
        UnitChoice(
            listOf(UnitPreset("metric", "Metric System"), UnitPreset("nautical", "Nautical")), boat = "nautical", own = null,
            canChooseOwn = true, canSetBoat = true, activeName = "Nautical",
        ),
    )
    private val saved = mutableListOf<String>()
    private var answer = CompletableDeferred<Unit>()

    private fun show() = compose.setContent {
        SignalKTheme(Look.LIGHT) {
            UnitsList(
                choice, mapOf("metric" to "km/h · m"), {},
                onOwn = { saved += "own $it"; answer.await(); choice = choice.copy(own = it) },
                onBoat = { saved += "boat $it"; answer.await(); choice = choice.copy(boat = it) },
            )
        }
    }

    @Test fun aChoiceIsMarkedAtOnceAndGoesBackIfItIsNotSaved() {
        show()
        compose.onNodeWithText("Default").assertIsSelected()
        compose.onNodeWithText("km/h · m", substring = true).performClick()
        compose.onNodeWithText("Metric System").assertIsSelected()
        // Only one is saved at a time.
        compose.onNodeWithText("Default").performClick()
        assertEquals(listOf("own metric"), saved)
        answer.completeExceptionally(IOException())
        compose.onNodeWithText("Metric System", substring = true).assertExists()
        compose.onNodeWithText("Couldn’t change units. Can’t reach Signal K.", substring = true).assertIsDisplayed()
        compose.onNodeWithText("Default").assertIsSelected()
    }

    @Test fun anAdminMakesTheirOwnTheDefault() {
        choice = choice.copy(own = "metric")
        answer.complete(Unit)
        show()
        compose.onNode(hasScrollToNodeAction()).performScrollToNode(hasText("Make Metric System the default"))
        compose.onNodeWithText("Make Metric System the default").performClick()
        compose.waitForIdle()
        assertEquals(listOf("boat metric"), saved)
        compose.onNodeWithText("Make Metric System the default").assertDoesNotExist()
    }

    @Test fun withSecurityOffAChoiceIsTheBoats() {
        choice = choice.copy(canChooseOwn = false)
        answer.complete(Unit)
        show()
        compose.onNodeWithText("Default").assertDoesNotExist()
        compose.onNodeWithText("Nautical").assertIsSelected()
        compose.onNodeWithText("Metric System").performClick()
        compose.waitForIdle()
        assertEquals(listOf("boat metric"), saved)
        compose.onNodeWithText("Metric System").assertIsSelected()
    }
}
