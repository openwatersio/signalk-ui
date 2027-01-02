package io.openwaters.signalk

import android.app.Application
import androidx.activity.OnBackPressedDispatcher
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.compose.material3.Text
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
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

    private var schema = """{"type":"object","required":["host"],"properties":{
        "host":{"type":"string","title":"Host"},"port":{"type":"number","title":"Port","default":10110,"minimum":1}}}"""
    private val lists = """{"type":"object","properties":{"name":{"type":"string","title":"Name"},
        "ports":{"type":"array","title":"Ports","items":{"type":"integer","minimum":1}},
        "sensors":{"type":"array","title":"Sensors","items":{"type":"object","required":["label"],"properties":{
            "label":{"type":"string","title":"Label"},"pin":{"type":"integer","title":"Pin","default":4}}}}}}"""
    private val did = mutableListOf<String>()
    private var answer = CompletableDeferred<Unit>()

    private var data by mutableStateOf("null")
    /** The settings the server has when the save reaches it, which are none for a plugin that was never set up. */
    private var savedByThen: JsonObject? = null

    private lateinit var back: OnBackPressedDispatcher

    private fun show(first: String) = compose.setContent {
        back = LocalOnBackPressedDispatcherOwner.current!!.onBackPressedDispatcher
        data = first
        if (savedByThen == null) savedByThen = Json.parseToJsonElement(first)["configuration"] as? JsonObject
        SignalKTheme(Look.LIGHT) {
            PluginSettingsForm("Tides", Json.parseToJsonElement(schema), Json.parseToJsonElement(data), { did += "close" }) { enables, settings ->
                did += "${settings(savedByThen)} $enables"
                answer.await()
            }
        }
    }

    @Test fun aPhoneHasTheAlarmUnderTheSettings() {
        val frame = PhoneFrame(bell = null, back = null, line = { Text("Wren: Man overboard") })
        compose.setContent {
            SignalKTheme(Look.LIGHT) {
                CompositionLocalProvider(LocalPhoneFrame provides frame) {
                    PluginSettingsForm("Tides", Json.parseToJsonElement(schema), Json.parseToJsonElement("null"), {}) { _, _ -> }
                }
            }
        }
        compose.onNodeWithText("Wren: Man overboard").assertIsDisplayed()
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

    private fun touch(label: String) = compose.onNodeWithContentDescription(label).performClick()

    @Test fun addsNamesAndRemovesItemsThatAreGroupsOfSettings() {
        schema = lists
        show("""{"enabled":true,"configuration":{"name":"Bow","sensors":[{"label":"Fridge"}]}}""")
        touch("Add to Sensors")
        // The new item opens, called by its place until it has a name. Saving is the form's.
        compose.onNodeWithText("Item 2").assertIsDisplayed()
        compose.onNodeWithText("Save").assertDoesNotExist()
        compose.onNode(hasSetTextAction() and hasText("4")).assertExists()
        type("Label", "Cabin")
        compose.onNodeWithContentDescription("Remove Cabin").assertExists()
        touch("Back")
        compose.onNodeWithText("Cabin").assertIsDisplayed()
        compose.onNodeWithText("Fridge").performClick()
        touch("Remove Fridge")
        compose.onNodeWithText("Fridge").assertDoesNotExist()
        compose.onNodeWithText("Save").performClick()
        answer.complete(Unit)
        compose.waitForIdle()
        assertEquals(listOf("""{"name":"Bow","sensors":[{"pin":4,"label":"Cabin"}],"ports":[]} false""", "close"), did)
    }

    @Test fun aMenuOfMovesThatIsOpenWhenASaveBeginsCloses() {
        schema = lists
        show("""{"enabled":true,"configuration":{"ports":[80,443]}}""")
        touch("Add to Ports")
        type("Item 3", "8080")
        touch("Move Item 3")
        compose.onNodeWithText("Move up").assertIsDisplayed()
        compose.onNodeWithText("Save").performClick()
        // The list that is being saved is the one that stays.
        compose.onNodeWithText("Move up").assertDoesNotExist()
        answer.complete(Unit)
        compose.waitForIdle()
        assertEquals(listOf("""{"ports":[80,443,8080],"sensors":[]} false""", "close"), did)
    }

    @Test fun addsFillsMovesAndRemovesItemsThatAreOneSetting() {
        schema = lists
        show("""{"enabled":true,"configuration":{"ports":[80,443]}}""")
        compose.onNode(hasSetTextAction() and hasText("Item 2") and hasText("443")).assertExists()
        touch("Add to Ports")
        // One that was added and left empty isn't saved.
        compose.onNodeWithText("Save").performClick()
        compose.onNodeWithText("Must be integer").assertIsDisplayed()
        assertEquals(emptyList<String>(), did)
        type("Item 3", "8080")
        touch("Move Item 3")
        compose.onNodeWithText("Move down").assertDoesNotExist()
        compose.onNodeWithText("Move up").performClick()
        compose.onNode(hasSetTextAction() and hasText("Item 2") and hasText("8080")).assertExists()
        touch("Remove Item 1")
        compose.onNode(hasSetTextAction() and hasText("Item 1") and hasText("8080")).assertExists()
        // A list of one has no order.
        touch("Remove Item 1")
        compose.onNodeWithContentDescription("Move Item 1").assertDoesNotExist()
        compose.onNodeWithText("Save").performClick()
        answer.complete(Unit)
        compose.waitForIdle()
        assertEquals(listOf("""{"ports":[443],"sensors":[]} false""", "close"), did)
    }

    @Test fun whatIsWrongInAnItemShowsOnItsRowAndInsideIt() {
        schema = lists
        show("null")
        touch("Add to Sensors")
        touch("Back")
        compose.onNodeWithText("Save and enable").performClick()
        compose.onNodeWithText("Required").assertIsDisplayed()
        assertEquals(emptyList<String>(), did)
        compose.onNodeWithText("Item 1").performClick()
        compose.onNodeWithText("Required").assertIsDisplayed()
        type("Label", "Cabin")
        // The back button of the phone leaves the item, not the form.
        compose.runOnIdle { back.onBackPressed() }
        compose.onNodeWithText("Leave without saving?").assertDoesNotExist()
        compose.onNodeWithText("Save and enable").performClick()
        answer.complete(Unit)
        compose.waitForIdle()
        assertEquals(listOf("""{"ports":[],"sensors":[{"pin":4,"label":"Cabin"}]} true""", "close"), did)
    }

    @Test fun anOpenItemClosesWhenSomeoneElseChangesItsList() {
        schema = lists
        show("""{"enabled":true,"configuration":{"sensors":[{"label":"Fridge"},{"label":"Cabin"}]}}""")
        compose.onNodeWithText("Cabin").performClick()
        compose.onNodeWithContentDescription("Remove Cabin").assertExists()
        // The second is another item now, and the page would go on as that one.
        data = """{"enabled":true,"configuration":{"sensors":[{"label":"Bilge"},{"label":"Fridge"},{"label":"Cabin"}]}}"""
        compose.onNodeWithContentDescription("Remove Fridge").assertDoesNotExist()
        compose.onNodeWithText("Save").assertExists()
        compose.onNodeWithText("Bilge").assertIsDisplayed()
    }

    @Test fun saysWhenWhatIsSavedWhereAListBelongsIsNone() {
        schema = lists
        show("""{"enabled":true,"configuration":{"ports":"80"}}""")
        type("Name", "Bow")
        compose.onNodeWithText("Save").performClick()
        compose.onNodeWithText("Must be array").assertIsDisplayed()
        assertEquals(emptyList<String>(), did)
        // Adding to it makes it a list.
        touch("Add to Ports")
        compose.onNodeWithText("Must be array").assertDoesNotExist()
    }

    @Test fun whatWasWrongWithAListGoesWhenSomeoneElseSavesOne() {
        schema = lists
        show("""{"enabled":true,"configuration":{"ports":"80"}}""")
        type("Name", "Bow")
        compose.onNodeWithText("Save").performClick()
        compose.onNodeWithText("Must be array").assertIsDisplayed()
        data = """{"enabled":true,"configuration":{"ports":[80]}}"""
        compose.onNodeWithText("Must be array").assertDoesNotExist()
    }

    @Test fun anItemDoesNotOpenWhileASaveIsOnItsWay() {
        schema = lists
        show("""{"enabled":true,"configuration":{"sensors":[{"label":"Fridge"},{"label":"Cabin"}]}}""")
        type("Name", "Bow")
        compose.onNodeWithText("Save").performClick()
        compose.onNodeWithText("Cabin").performClick()
        compose.onNodeWithContentDescription("Remove Cabin").assertDoesNotExist()
    }

    @Test fun nothingMovesWhileASaveIsOnItsWay() {
        schema = lists
        show("""{"enabled":true,"configuration":{"ports":[80,443]}}""")
        type("Name", "Bow")
        compose.onNodeWithText("Save").performClick()
        compose.onNodeWithContentDescription("Move Item 2").performTouchInput {
            down(center)
            repeat(20) { moveBy(Offset(0f, -30f)) }
            up()
        }
        answer.completeExceptionally(ServerError(500, "The disk is full."))
        compose.onNodeWithText("Couldn’t save").assertIsDisplayed()
        compose.onNode(hasSetTextAction() and hasText("Item 1") and hasText("80")).assertExists()
    }

    @Test fun draggingAHandleMovesAnItem() {
        schema = lists
        show("""{"enabled":true,"configuration":{"ports":[80,443]}}""")
        compose.onNodeWithContentDescription("Move Item 2").performTouchInput {
            down(center)
            repeat(20) { moveBy(Offset(0f, -30f)) }
            up()
        }
        compose.onNode(hasSetTextAction() and hasText("Item 1") and hasText("443")).assertExists()
    }
}
