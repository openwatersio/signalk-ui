package io.openwaters.signalk

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollToNodeAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollToNode
import io.openwaters.signalk.core.Background
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Photos
import io.openwaters.signalk.pages.PhotoGrid
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class PhotosPageTest {
    @get:Rule val compose = createComposeRule()
    private var chosen by mutableStateOf<Long?>(1)

    private fun show(count: Int, canChoose: Boolean = true, onChoose: (Background) -> Unit = { chosen = (it as Background.Chosen).photo }) {
        // Every other one is of fog.
        val all = (1..count).joinToString { """{"id":$it,"brightness":0.5,"by":"Ana $it","sky":"${if (it % 2 == 0) "fog" else "clear"}"}""" }
        val photos = Photos(Photos.listed(Json.parseToJsonElement("""{"photos":[$all]}""")))
        compose.setContent { SignalKTheme(Look.LIGHT) { PhotoGrid(photos, chosen, canChoose, {}, onChoose) {} } }
    }

    private fun photo(number: Int) = compose.onNodeWithContentDescription("Photo by Ana $number")
    private fun scrollTo(words: String) = compose.onAllNodes(hasScrollToNodeAction()).onFirst().performScrollToNode(hasText(words) or hasContentDescription(words))

    @Test fun choosesOne() {
        show(3)
        photo(1).assertIsSelected()
        photo(2).performClick()
        photo(2).assertIsSelected()
        photo(1).assertIsNotSelected()
        assertEquals(2L, chosen)
    }

    @Test fun narrowsThemDown() {
        show(4)
        compose.onAllNodes(hasScrollToNodeAction())[1].performScrollToNode(hasText("Fog"))
        compose.onNodeWithText("Fog").performClick()
        photo(1).assertDoesNotExist()
        photo(2).assertIsDisplayed()
    }

    @Test fun showsMoreWhenAsked() {
        show(50)
        scrollTo("Show more")
        photo(49).assertDoesNotExist()
        compose.onNodeWithText("Show more").performClick()
        scrollTo("Photo by Ana 50")
        photo(50).assertIsDisplayed()
        scrollTo("Photos provided by Pexels.")
        compose.onNodeWithText("Show more").assertDoesNotExist()
    }

    @Test fun nothingIsChosenBeforeTheChoiceIsKnown() {
        show(3, canChoose = false)
        photo(2).assertIsNotEnabled()
    }
}
