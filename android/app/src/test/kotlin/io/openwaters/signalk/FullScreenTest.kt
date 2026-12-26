package io.openwaters.signalk

import android.app.Application
import android.view.View
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.material3.Text
import io.openwaters.signalk.pages.FilledScreen
import io.openwaters.signalk.pages.FullScreen
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36])
class FullScreenTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()
    private val full = FullScreen()
    private var left = 0

    @Test fun backLeavesAndThePageHearsIt() {
        val video = View(compose.activity)
        compose.setContent {
            Text("The page")
            full.view?.let { FilledScreen(it, filter = null, full::leave) }
        }
        compose.runOnIdle { full.show(video) { left++ } }
        compose.runOnIdle { assertTrue(video.isAttachedToWindow) }
        compose.runOnIdle { compose.activity.onBackPressedDispatcher.onBackPressed() }
        compose.runOnIdle {
            assertFalse(video.isAttachedToWindow)
            assertEquals(1, left)
            assertFalse(compose.activity.isFinishing)
        }
        compose.onNodeWithText("The page").assertExists()
    }

    @Test fun aSecondOneIsRefused() {
        val first = View(compose.activity)
        full.show(first) { left++ }
        full.show(View(compose.activity)) { left += 10 }
        assertEquals(first, full.view)
        assertEquals(10, left)
    }

    @Test fun thePageIsNotToldOfWhatItGaveUpItself() {
        full.show(View(compose.activity)) { left++ }
        full.hide()
        full.leave()
        assertNull(full.view)
        assertEquals(0, left)
    }
}
