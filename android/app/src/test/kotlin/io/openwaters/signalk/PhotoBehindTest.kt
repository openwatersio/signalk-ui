package io.openwaters.signalk

import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Photos
import io.openwaters.signalk.server.PhotosState
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class PhotoBehindTest {
    @get:Rule val compose = createComposeRule()
    private val photos = Photos.listed(Json.parseToJsonElement("""{"photos":[{"id":1,"brightness":0.5,"by":"Ana"},{"id":2,"brightness":0.5,"by":"Bo"}]}"""))

    /** A switch on it may wait for the boat's answer. */
    @Test fun thePageStaysAsItIsWhenAPhotoComesAndGoes() {
        var hasPhoto by mutableStateOf(false)
        compose.setContent { SignalKTheme(Look.LIGHT) {
            CompositionLocalProvider(LocalPhoto provides if (hasPhoto) PhotoBehind(PhotosState.Shown(photos[0], isChosen = false, dim = 0.0)) else null) {
                OverPhoto({}) { OnPhoto {
                    var isAsked by remember { mutableStateOf(false) }
                    Button({ isAsked = true }) { Text(if (isAsked) "Asked" else "Ask") }
                } }
            }
        } }
        compose.onNodeWithText("Ask").performClick()
        for (now in listOf(true, false)) {
            hasPhoto = now
            compose.onNodeWithText("Asked").assertIsDisplayed()
        }
    }

    @Test fun creditsThePhotoOnTheScreenWhileTheNextIsOnItsWay() {
        var drawn by mutableStateOf<Int?>(null)
        var skips = 0
        compose.setContent { SignalKTheme(Look.LIGHT) {
            val photo = PhotoBehind(PhotosState.Shown(photos[1], isChosen = false, dim = 0.0), drawn?.let(photos::get)) { skips++ }
            CompositionLocalProvider(LocalPhoto provides photo) { PhotoCredit() }
        } }
        compose.onNodeWithText("Photo by", substring = true).assertDoesNotExist()
        drawn = 0
        compose.onNodeWithText("Photo by Ana").assertIsDisplayed()
        compose.onNodeWithContentDescription("Next photo").performClick()
        assertEquals(1, skips)
        drawn = 1
        compose.onNodeWithText("Photo by Bo").assertIsDisplayed()
    }
}
