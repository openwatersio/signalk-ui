package io.openwaters.signalk

import android.app.Application
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import io.openwaters.signalk.core.BoatConnection
import io.openwaters.signalk.core.BoatConnection.Health
import io.openwaters.signalk.core.BoatData
import io.openwaters.signalk.core.Item
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Reading
import io.openwaters.signalk.core.Sources
import io.openwaters.signalk.pages.ConnectionDetails
import io.openwaters.signalk.pages.ConnectionList
import io.openwaters.signalk.pages.DeviceDetails
import io.openwaters.signalk.server.ServerError
import kotlinx.coroutines.CompletableDeferred
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class ConnectionsPageTest {
    @get:Rule val compose = createComposeRule()

    private fun connection(id: String, isEditable: Boolean = true) =
        BoatConnection(id, buildJsonObject { put("id", JsonPrimitive(id)); put("enabled", JsonPrimitive(true)); put("editable", JsonPrimitive(isEditable)) })

    private var list by mutableStateOf(listOf(connection("masthead"), connection("by hand", isEditable = false)))
    private val did = mutableListOf<String>()
    private var answer = CompletableDeferred<Unit>()

    private fun showList() = compose.setContent {
        SignalKTheme(Look.LIGHT) {
            ConnectionList(
                list, { if (it.isEnabled) Health("No data coming in", true) else Health("Disabled", false) }, {}, onAdd = { did += "add" },
                onOpen = { did += "open ${it.id}" },
                onEnable = { it, isEnabled ->
                    did += "${it.id} $isEnabled"
                    answer.await()
                    list = list.map { one -> if (one.id == it.id) one.enabled(isEnabled) else one }
                },
            )
        }
    }

    private fun showOne(connection: BoatConnection? = connection("masthead"), devices: List<String> = emptyList()) = compose.setContent {
        SignalKTheme(Look.LIGHT) {
            ConnectionDetails(
                "masthead", connection, connection?.let { Health("35 updates a second", false) }, devices, Sources(), { did += "back" }, { did += "$it" },
                onEnable = { did += "$it" }, onRemove = { did += "remove"; answer.await() },
            )
        }
    }

    @Test fun aRowOpensAndItsSwitchDoesNot() {
        showList()
        compose.onNodeWithText("masthead").performClick()
        compose.onNodeWithContentDescription("masthead enabled").assertIsOn().performClick()
        compose.onNodeWithContentDescription("masthead enabled").assertIsOff().assertIsNotEnabled()
        answer.complete(Unit)
        compose.onNodeWithText("Disabled").assertIsDisplayed()
        compose.onNodeWithContentDescription("masthead enabled").assertIsOff()
        // It is changed in Signal K's settings file, and not here.
        compose.onNodeWithContentDescription("by hand enabled").assertDoesNotExist()
        compose.onNodeWithText("by hand").performClick()
        assertEquals(listOf("open masthead", "masthead false", "open by hand"), did)
    }

    @Test fun aSwitchGoesBackWhenItIsNotSaved() {
        showList()
        compose.onNodeWithContentDescription("masthead enabled").performClick()
        answer.completeExceptionally(ServerError(500, "The disk is full."))
        compose.onNodeWithText("Couldn’t change it").assertIsDisplayed()
        compose.onNodeWithText("The disk is full.").assertIsDisplayed()
        compose.onNodeWithText("Close").performClick()
        compose.onNodeWithContentDescription("masthead enabled").assertIsOn()
    }

    @Test fun twoCanHaveTheSameName() {
        list = listOf(connection("masthead"), connection("masthead"))
        showList()
        compose.onAllNodesWithText("masthead").assertCountEquals(2)
    }

    @Test fun nothingIsConnectedYet() {
        list = emptyList()
        showList()
        compose.onNodeWithText("No connections yet").assertIsDisplayed()
        compose.onNodeWithContentDescription("Add connection").performClick()
        assertEquals(listOf("add"), did)
    }

    @Test fun removingAsksFirst() {
        showOne()
        remove("Cancel")
        assertEquals(emptyList<String>(), did)
        remove("Remove")
        answer.complete(Unit)
        compose.waitForIdle()
        assertEquals(listOf("remove", "back"), did)
    }

    @Test fun oneThatIsNotRemovedStays() {
        showOne()
        remove("Remove")
        answer.completeExceptionally(ServerError(500, "The disk is full."))
        compose.onNodeWithText("Couldn’t remove it").assertIsDisplayed()
        compose.onNodeWithText("Close").performClick()
        compose.onNodeWithText("35 updates a second").assertIsDisplayed()
        assertEquals(listOf("remove"), did)
    }

    private fun remove(answer: String) {
        compose.onNodeWithContentDescription("More").performClick()
        compose.onNodeWithText("Remove connection").performClick()
        compose.onNodeWithText("Remove masthead?").assertIsDisplayed()
        compose.onNodeWithText(answer).performClick()
    }

    @Test fun oneConnectionLeadsToItsDevicesAndSettings() {
        showOne(devices = listOf("masthead.GP"))
        compose.onNodeWithContentDescription("Enabled").assertIsOn()
        compose.onNodeWithText("GPS").performClick()
        compose.onNodeWithText("Settings").performClick()
        // Each opening has an ID of its own.
        assertEquals(listOf("${Screen.Device("masthead.GP")}", "${Screen.ConnectionSettings("ID", "masthead")}"), did.map { it.replace(Regex("[0-9a-f-]{36}"), "ID") })
        compose.onNodeWithText("Request access").assertDoesNotExist()
    }

    @Test fun accessToAnotherServerIsAskedForInTheWebUI() {
        compose.setContent {
            SignalKTheme(Look.LIGHT) {
                ConnectionDetails("masthead", connection("masthead"), Health("", false), emptyList(), Sources(), {}, { did += "$it" }, asksForAccess = true, onEnable = {}, onRemove = {})
            }
        }
        compose.onNodeWithText("Request access").performClick()
        assertEquals(listOf("${Screen.Web("/settings/connections/masthead")}"), did)
    }

    @Test fun oneSetUpByHandCanOnlyBeRemoved() {
        showOne(connection("masthead", isEditable = false))
        compose.onNodeWithText("This connection is set up by hand").assertIsDisplayed()
        compose.onNodeWithContentDescription("Enabled").assertDoesNotExist()
        remove("Cancel")
    }

    @Test fun oneThatIsGoneSaysSo() {
        showOne(connection = null)
        compose.onNodeWithText("There’s no such connection").assertIsDisplayed()
        compose.onNodeWithContentDescription("More").assertDoesNotExist()
    }

    @Test fun oneRemovedHereLeadsBackOnce() {
        var one by mutableStateOf<BoatConnection?>(connection("masthead"))
        compose.setContent {
            SignalKTheme(Look.LIGHT) {
                ConnectionDetails("masthead", one, one?.let { Health("", false) }, emptyList(), Sources(), { did += "back" }, {}, onEnable = {}, onRemove = { one = null })
            }
        }
        remove("Remove")
        compose.waitForIdle()
        assertEquals(listOf("back"), did)
    }

    @Test fun oneRenamedElsewhereLeadsBack() {
        var one by mutableStateOf<BoatConnection?>(connection("masthead"))
        compose.setContent {
            SignalKTheme(Look.LIGHT) { ConnectionDetails("masthead", one, one?.let { Health("", false) }, emptyList(), Sources(), { did += "back" }, {}, onEnable = {}, onRemove = {}) }
        }
        one = null
        compose.waitForIdle()
        assertEquals(listOf("back"), did)
    }

    /** Naming it isn't covered here, as a text field in a dialog never comes to rest under Robolectric. */
    @Test fun aDeviceSaysWhatItIs() {
        var names by mutableStateOf(emptyMap<String, String>())
        var reported by mutableStateOf<List<Item>?>(null)
        compose.setContent {
            SignalKTheme(Look.LIGHT) { DeviceDetails("masthead.GP", Sources(names = names), reported, now = 65_000, {}, { did += "data" }) {} }
        }
        compose.onAllNodesWithText("GPS")[0].assertExists()
        compose.onNodeWithText("masthead.GP").assertIsDisplayed()
        compose.onNodeWithText("…").assertIsDisplayed()
        reported = emptyList()
        compose.onNodeWithText("Not since Signal K started").assertIsDisplayed()
        compose.onNodeWithText("Data").assertDoesNotExist()
        reported = listOf(Item("navigation.headingTrue", Reading(JsonPrimitive(1), heardAt = 60_000)))
        compose.onNodeWithText(BoatData.ago(5.0)).assertIsDisplayed()
        compose.onNodeWithText("Data").performClick()
        assertEquals(listOf("data"), did)
        names = mapOf("masthead.GP" to "Bow")
        compose.onAllNodesWithText("Bow")[0].assertExists()
    }
}
