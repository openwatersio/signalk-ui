package io.openwaters.signalk

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import io.openwaters.signalk.core.Background
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Photos
import io.openwaters.signalk.pages.BackgroundList
import io.openwaters.signalk.server.BackgroundSave
import io.openwaters.signalk.server.ChosenBackground
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class BackgroundPageTest {
    @get:Rule val compose = createComposeRule()
    private val photos = Photos(Photos.listed(Json.parseToJsonElement("""{"photos":[{"id":7,"brightness":0.5,"by":"Ana"}]}""")))

    private fun show(background: ChosenBackground, hasDefault: Boolean = true, look: Look = Look.LIGHT, isDefault: Boolean = false, save: BackgroundSave? = null, onChoose: (Background?) -> Unit = {}) =
        compose.setContent { SignalKTheme(look) { BackgroundList(background, photos, hasDefault, isDefault, save, {}, {}, onChoose) } }

    private fun row(words: String) = compose.onNodeWithText(words, substring = true)

    @Test fun choosesAndSaysWhatTheBoatHas() {
        var background by mutableStateOf(ChosenBackground(own = null, boat = Background.None, isBoatKnown = true))
        val asked = mutableListOf<Background?>()
        compose.setContent { SignalKTheme(Look.LIGHT) { BackgroundList(background, photos, hasDefault = true, isDefault = false, null, {}, {}) { asked += it; background = background.copy(own = it) } } }
        row("Default").assertIsSelected()
        row("A photo to suit").performClick()
        row("A photo to suit").assertIsSelected()
        row("Default").performClick()
        row("Default").assertIsSelected()
        assertEquals(listOf(Background.Automatic, null), asked)
    }

    @Test fun anOpenBoatHasNoDefault() {
        show(ChosenBackground(own = null, boat = null, isBoatKnown = true), hasDefault = false)
        row("Default").assertDoesNotExist()
        row("Automatic").assertIsSelected()
    }

    @Test fun aPhotoChosenElsewhereIsAmongThem() {
        show(ChosenBackground(Background.Chosen(7), null, isBoatKnown = true), look = Look.NIGHT)
        row("Photo by Ana").assertIsSelected()
        compose.onNode(hasScrollToNodeAction()).performScrollToNode(hasText("keep your night vision", substring = true))
        row("keep your night vision").assertIsDisplayed()
    }

    @Test fun saysWhyItCouldNotBeSaved() {
        show(ChosenBackground(own = null, boat = null, isBoatKnown = true), save = BackgroundSave(Background.None, isDefault = false, "Disk full"))
        row("Couldn’t save. Disk full").assertIsDisplayed()
        row("Default").assertIsSelected()
    }

    @Test fun aPhotoThatCouldNotBeSavedSaysSoHere() {
        show(ChosenBackground(own = null, boat = null, isBoatKnown = true), save = BackgroundSave(Background.Chosen(7), isDefault = false, "Disk full"))
        row("Photo by Ana").assertIsNotSelected()
        row("Couldn’t save. Disk full").assertIsDisplayed()
    }

    @Test fun nothingElseIsChosenDuringASave() {
        var saved: Background? = null
        show(ChosenBackground(own = null, boat = null, isBoatKnown = true), save = BackgroundSave(Background.Chosen(7), isDefault = false)) { saved = it }
        row("Photo by Ana").assertIsSelected()
        row("The plain page.").performClick()
        compose.runOnIdle { assertEquals(null, saved) }
    }

    @Test fun theDefaultIsNeverNothing() {
        var saved: Background? = null
        show(ChosenBackground(own = Background.None, boat = null, isBoatKnown = true), isDefault = true) { saved = it }
        // The heading, and no choice of that name.
        compose.onAllNodesWithText("Default").assertCountEquals(1)
        row("Automatic").assertIsSelected()
        row("The plain page.").performClick()
        compose.runOnIdle { assertEquals(Background.None, saved) }
    }

    @Test fun saysWhyTheDefaultCouldNotBeChanged() {
        show(ChosenBackground(own = null, boat = Background.Chosen(7), isBoatKnown = true), isDefault = true, save = BackgroundSave(Background.None, isDefault = true, "Disk full"))
        row("Photo by Ana").assertIsSelected()
        row("Couldn’t change the default. Disk full").assertIsDisplayed()
    }
}
