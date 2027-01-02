package io.openwaters.signalk

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.get
import io.openwaters.signalk.pages.PluginSettingsForm
import io.openwaters.signalk.server.ServerError
import kotlinx.coroutines.CompletableDeferred
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class PluginSettingsPageTest {
    @get:Rule val compose = createComposeRule()

    private val schema = """{"type":"object","required":["host"],"properties":{
        "host":{"type":"string","title":"Host"},"port":{"type":"number","title":"Port","default":10110,"minimum":1}}}"""
    private val did = mutableListOf<String>()
    private var answer = CompletableDeferred<Unit>()

    private var data by mutableStateOf("null")
    /** The settings the server has when the save reaches it, which are none for a plugin that was never set up. */
    private var savedByThen: JsonObject? = null

    private fun show(first: String) = compose.setContent {
        data = first
        if (savedByThen == null) savedByThen = Json.parseToJsonElement(first)["configuration"] as? JsonObject
        SignalKTheme(Look.LIGHT) {
            PluginSettingsForm("Tides", Json.parseToJsonElement(schema), Json.parseToJsonElement(data), { did += "close" }) { enables, settings ->
                did += "${settings(savedByThen)} $enables"
                answer.await()
            }
        }
    }

    private fun type(field: String, text: String) = compose.onNode(hasSetTextAction() and hasText(field)).performTextReplacement(text)

    @Test fun savesWhatChangedWithTheRestAsItWasAndCloses() {
        show("""{"enabled":true,"configuration":{"host":"boat.local","port":2000,"kept":"as it was"}}""")
        compose.onNodeWithText("Save").assertIsNotEnabled()
        type("Port", "2001")
        compose.onNodeWithText("Save").assertIsEnabled().performClick()
        answer.complete(Unit)
        compose.waitForIdle()
        assertEquals(listOf("""{"host":"boat.local","port":2001,"kept":"as it was"} false""", "close"), did)
    }

    @Test fun settingsSavedForTheFirstTimeEnableThePluginAndStartFromTheDefaults() {
        show("null")
        // The defaults are worth saving as they are, once what is required is there.
        compose.onNodeWithText("Save and enable").assertIsEnabled().performClick()
        compose.onNodeWithText("Required").assertIsDisplayed()
        assertEquals(emptyList<String>(), did)
        type("Host", "boat.local")
        compose.onNodeWithText("Save and enable").performClick()
        answer.complete(Unit)
        compose.waitForIdle()
        assertEquals(listOf("""{"port":10110,"host":"boat.local"} true""", "close"), did)
    }

    @Test fun aSaveThatFailsSaysWhyAndKeepsWhatWasTyped() {
        show("""{"enabled":false,"configuration":{"host":"boat.local"}}""")
        type("Host", "other.local")
        compose.onNodeWithText("Save").performClick()
        answer.completeExceptionally(ServerError(500, "The disk is full."))
        compose.onNodeWithText("Couldn’t save").assertIsDisplayed()
        compose.onNodeWithText("The disk is full.").assertIsDisplayed()
        compose.onNode(hasSetTextAction() and hasText("other.local")).assertExists()
        assertEquals(1, did.size)
    }

    @Test fun leavingWithChangesAsksFirst() {
        show("""{"enabled":true,"configuration":{"host":"boat.local"}}""")
        compose.onNodeWithContentDescription("Close").performClick()
        assertEquals(listOf("close"), did)
        type("Host", "other.local")
        compose.onNodeWithContentDescription("Close").performClick()
        compose.onNodeWithText("Leave without saving?").assertIsDisplayed()
        compose.onNodeWithText("Keep editing").performClick()
        assertEquals(listOf("close"), did)
        compose.onNodeWithContentDescription("Close").performClick()
        compose.onNodeWithText("Leave").performClick()
        assertEquals(listOf("close", "close"), did)
    }

    @Test fun settingsSavedElsewhereAreTakenExceptForWhatIsTyped() {
        show("null")
        // Someone else set it up and turned it off, so a save here no longer turns it on.
        data = """{"enabled":false,"configuration":{"host":"new.local","port":1}}"""
        compose.onNode(hasSetTextAction() and hasText("new.local")).assertExists()
        compose.onNodeWithText("Save").assertIsNotEnabled()
        type("Port", "2")
        data = """{"enabled":false,"configuration":{"host":"newer.local","port":1}}"""
        savedByThen = Json.parseToJsonElement("""{"host":"newer.local","port":1}""") as JsonObject
        compose.onNode(hasSetTextAction() and hasText("newer.local")).assertExists()
        compose.onNodeWithText("Save").performClick()
        answer.complete(Unit)
        compose.waitForIdle()
        assertEquals(listOf("""{"host":"newer.local","port":2} false""", "close"), did)
    }

    @Test fun whatSomeoneElseSavedMeanwhileIsKeptAndShown() {
        show("""{"enabled":true,"configuration":{"host":"boat.local","port":2000}}""")
        type("Port", "2001")
        // Someone else changes the host while the port is being typed, and the form shows it.
        data = """{"enabled":true,"configuration":{"host":"other.local","port":2000}}"""
        compose.onNode(hasSetTextAction() and hasText("other.local")).assertExists()
        // And once more after the form last heard, which only the server knows when the save reaches it.
        savedByThen = Json.parseToJsonElement("""{"host":"third.local","port":2000,"added":true}""") as JsonObject
        compose.onNodeWithText("Save").performClick()
        answer.complete(Unit)
        compose.waitForIdle()
        assertEquals(listOf("""{"host":"third.local","port":2001,"added":true} false""", "close"), did)
    }

    @Test fun settingsThatSomeoneElsesSaveLeavesShortAreNotSaved() {
        show("""{"enabled":true,"configuration":{"host":"boat.local","port":2000}}""")
        type("Port", "2001")
        // Someone else took the host away, which the plugin asks for, and the form hasn't heard.
        savedByThen = Json.parseToJsonElement("""{"port":2000}""") as JsonObject
        answer.complete(Unit)
        compose.onNodeWithText("Save").performClick()
        compose.waitForIdle()
        assertEquals(emptyList<String>(), did)
        compose.onNodeWithText("Required").assertExists()
        compose.onNodeWithText("Save").assertIsEnabled()
        // What the server had then is someone else's at the next save too, and follows what they save after.
        savedByThen = Json.parseToJsonElement("""{"port":2000,"added":1}""") as JsonObject
        compose.onNodeWithText("Save").performClick()
        assertEquals(emptyList<String>(), did)
        type("Host", "mine.local")
        savedByThen = Json.parseToJsonElement("""{"port":2000,"added":2}""") as JsonObject
        compose.onNodeWithText("Save").performClick()
        compose.waitForIdle()
        assertEquals(listOf("""{"port":2001,"added":2,"host":"mine.local"} false""", "close"), did)
    }
}
