package io.openwaters.signalk

import android.app.Application
import androidx.compose.runtime.Composable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import io.openwaters.signalk.core.AccessDevice
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.pages.AccessDeviceForm
import io.openwaters.signalk.pages.AccessDevicesList
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class AccessDevicesPageTest {
    @get:Rule val compose = createComposeRule()

    private val devices = listOf(AccessDevice("1234", "readwrite", "Galley tablet"), AccessDevice("5678", "readonly"))
    private val sent = mutableListOf<String>()
    private var backs = 0

    private fun show(content: @Composable () -> Unit) = compose.setContent { SignalKTheme(Look.LIGHT, content = content) }

    private fun showDevice(id: String) = show {
        AccessDeviceForm(id, devices, { backs++ }, onSave = { permission, name -> sent += "$permission $name" }, onRemove = { sent += "remove" })
    }

    private fun touch(words: String) = compose.onNode(hasText(words) and hasClickAction()).performClick()

    @Test fun theListSaysWhatEachMayDoAndForHowLong() {
        val opened = mutableListOf<Screen>()
        show { AccessDevicesList(devices, {}, opened::add) }
        compose.onNode(hasText("Galley tablet") and hasText("Read and write · Never expires")).performClick()
        compose.onNode(hasText("5678") and hasText("Read only · Never expires")).assertIsDisplayed()
        assertEquals(listOf<Screen>(Screen.AccessDevice("1234")), opened)
    }

    @Test fun anEmptyListSaysWhereDevicesComeFrom() {
        show { AccessDevicesList(emptyList(), {}, {}) }
        compose.onNodeWithText("No devices yet").assertIsDisplayed()
        compose.onNodeWithText("A display or app that requests access shows up in Notifications. Once it’s approved, it’s listed here.").assertIsDisplayed()
    }

    @Test fun savesItsNameAndPermission() {
        showDevice("1234")
        compose.onNodeWithText("Never expires · 1234").assertIsDisplayed()
        compose.onNode(hasText("Name") and hasSetTextAction()).performTextReplacement("Chart table")
        compose.onNodeWithText("Can see the boat’s data and change it, such as steering", substring = true).performClick()
        touch("Admin")
        touch("Save")
        compose.waitForIdle()
        assertEquals(listOf("ADMIN Chart table"), sent)
        assertEquals(1, backs)
    }

    /** Someone else may have changed its permission since the page was opened. */
    @Test fun aNewNameLeavesItsPermissionAlone() {
        showDevice("1234")
        compose.onNode(hasText("Name") and hasSetTextAction()).performTextReplacement("Chart table")
        touch("Save")
        compose.waitForIdle()
        assertEquals(listOf("null Chart table"), sent)
    }

    /** Someone else made it read only and named it while the form was open, and the page read the devices again. */
    @Test fun aNewNameLeavesWhatSomeoneElseChangedSince() {
        var now by mutableStateOf(devices)
        show { AccessDeviceForm("1234", now, { backs++ }, onSave = { permission, name -> sent += "$permission $name" }, onRemove = {}) }
        now = listOf(AccessDevice("1234", "readonly", "Saloon tablet"))
        compose.waitForIdle()
        compose.onNode(hasText("Name") and hasSetTextAction()).performTextReplacement("Chart table")
        touch("Save")
        compose.waitForIdle()
        assertEquals(listOf("null Chart table"), sent)
    }

    @Test fun aNewPermissionLeavesTheNameSomeoneElseGaveItSince() {
        var now by mutableStateOf(devices)
        show { AccessDeviceForm("1234", now, { backs++ }, onSave = { permission, name -> sent += "$permission $name" }, onRemove = {}) }
        now = listOf(AccessDevice("1234", "readwrite", "Saloon tablet"))
        compose.waitForIdle()
        compose.onNodeWithText("Can see the boat’s data and change it, such as steering", substring = true).performClick()
        touch("Read only")
        touch("Save")
        compose.waitForIdle()
        assertEquals(listOf("READ_ONLY null"), sent)
    }

    @Test fun removesItOnlyAfterAsking() {
        showDevice("5678")
        compose.onNodeWithContentDescription("More").performClick()
        touch("Remove device")
        compose.onNodeWithText("Remove 5678?").assertIsDisplayed()
        compose.onNodeWithText("It loses access right away. To connect again, it has to request access.").assertIsDisplayed()
        assertEquals(emptyList<String>(), sent)
        touch("Remove")
        compose.waitForIdle()
        assertEquals(listOf("remove"), sent)
    }

    @Test fun oneThatIsGoneIsSaidToBe() {
        showDevice("9999")
        compose.onNodeWithText("There’s no such device").assertIsDisplayed()
    }
}
