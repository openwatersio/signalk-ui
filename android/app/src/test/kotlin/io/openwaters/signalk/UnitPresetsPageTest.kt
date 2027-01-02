package io.openwaters.signalk

import android.app.Application
import androidx.activity.ComponentActivity
import androidx.compose.runtime.Composable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.remember
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTextReplacement
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.UnitChoice
import io.openwaters.signalk.core.UnitPreset
import io.openwaters.signalk.pages.UnitPresetForm
import io.openwaters.signalk.pages.PresetFile
import io.openwaters.signalk.pages.PresetImport
import io.openwaters.signalk.pages.presetText
import io.openwaters.signalk.pages.UnitPresetsList
import io.openwaters.signalk.server.ServerError
import io.openwaters.signalk.server.UnitPresetRead
import kotlinx.coroutines.CompletableDeferred
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** An admin's pages for the boat's presets. */
@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class UnitPresetsPageTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    private fun json(text: String) = Json.parseToJsonElement(text)
    private val list = json("""{"builtIn":[{"name":"nautical-metric","displayName":"Nautical (Metric)"}],"custom":[{"name":"ours","displayName":"Our own"},{"name":"summer","displayName":"Summer"}]}""")
    private val definitions = json(
        """{"m/s":{"conversions":{"kn":{"symbol":"kn","longName":"knots"},"km/h":{"symbol":"km/h","longName":"kilometers per hour"}}},"V":{"conversions":{}}}""",
    )
    private val ours = json(
        """{"version":"1.0.0","name":"Our own","kept":true,"categories":{"speed":{"baseUnit":"m/s","targetUnit":"kn","displayFormat":"0.0"},"voltage":{"baseUnit":"V","targetUnit":"V"}}}""",
    ) as JsonObject
    private val builtIn = json("""{"name":"Nautical (Metric)","description":"Knots and meters.","categories":{"speed":{"baseUnit":"m/s","targetUnit":"kn"}}}""") as JsonObject
    private val choice = UnitChoice(
        listOf(UnitPreset("nautical-metric", "Nautical (Metric)"), UnitPreset("ours", "Our own")), boat = "nautical-metric", own = null,
        canChooseOwn = true, canSetBoat = true, activeName = "Nautical (Metric)",
    )

    private val sent = mutableListOf<String>()
    private var answer = CompletableDeferred<Unit>()
    private var backs = 0

    private fun show(content: @Composable () -> Unit) = compose.setContent { SignalKTheme(Look.LIGHT, content = content) }
    /** Why the boat doesn't take what is saved. */
    private var refusal: ServerError? = null
    /** What the boat says its default is when it is asked again, or the reason it doesn't say. */
    private var defaultNow: Result<String?> = Result.success("nautical-metric")

    private fun showForm(id: String, preset: JsonObject?, boat: String? = "nautical-metric") = show {
        UnitPresetForm(
            id, UnitPresetRead(preset, list, definitions, boat), { backs++ }, { saveAs, saved -> refusal?.let { throw it }; sent += "${saveAs ?: "new"} $saved"; answer.await() },
            { sent += "delete"; answer.await() }, onDefault = { defaultNow.getOrThrow() },
        )
    }
    private fun field(label: String) = compose.onNode(hasText(label) and hasSetTextAction())
    private fun touch(words: String) = compose.onNode(hasText(words) and hasClickAction()).performClick()
    private fun choose(label: String, option: String) {
        compose.onNodeWithText(label).performScrollTo().performClick()
        touch(option)
    }

    @Test fun theListHasTheDefaultAndOpensAPreset() {
        val opened = mutableListOf<String>()
        show { UnitPresetsList(choice, mapOf("ours" to "kn · ft"), null, {}, opened::add) { sent += "default $it"; answer.await() } }
        compose.onNode(hasText("Default") and hasText("Nautical (Metric)")).assertIsDisplayed()
        compose.onNodeWithText("Presets").assertIsDisplayed()
        compose.onNode(hasText("Our own") and hasText("kn · ft")).performClick()
        assertEquals(listOf("ours"), opened)
    }

    @Test fun aDefaultIsChosenAtOnceAndGoesBackIfItIsNotSaved() {
        show { UnitPresetsList(choice, emptyMap(), null, {}, {}) { sent += "default $it"; answer.await() } }
        touch("Default")
        compose.onNode(hasText("Nautical (Metric)") and hasAnyAncestor(isDialog())).assertIsSelected()
        compose.onNode(hasText("Our own") and hasAnyAncestor(isDialog())).performClick()
        assertEquals(listOf("default ours"), sent)
        compose.onNode(hasText("Default") and hasText("Our own")).assertIsDisplayed()
        answer.completeExceptionally(ServerError(500, "Disk full"))
        compose.onNodeWithText("Couldn’t change the default. Disk full").assertIsDisplayed()
        compose.onNode(hasText("Default") and hasText("Nautical (Metric)")).assertIsDisplayed()
    }

    private val feet = """{"name":"Feet","categories":{"depth":{"baseUnit":"m","targetUnit":"foot"}}}"""
    private var chosen = 0

    /** Shows the list as it is when a file has been chosen. [boat] is asked for its presets each time they are read. */
    private fun showImporting(file: PresetFile?, boat: () -> JsonElement = { list }) = show {
        val scope = rememberCoroutineScope()
        val import = remember { PresetImport(scope, { boat() }) { id, preset -> sent += "$id $preset"; answer.await() } }
        LaunchedEffect(Unit) { if (file != null) import.take(file) }
        UnitPresetsList(choice, emptyMap(), null, {}, {}, import, onChoose = { chosen++ }) {}
    }

    @Test fun importingAsksForAFile() {
        showImporting(null)
        compose.onNodeWithText("From a file exported here or on another boat.").performScrollTo().assertIsDisplayed()
        touch("Import a preset")
        assertEquals(1, chosen)
        assertEquals(emptyList<String>(), sent)
    }

    @Test fun aFileThatIsNoPresetIsNotSent() {
        showImporting(PresetFile("feet.json", "<html>"))
        compose.onNodeWithText("Couldn’t import it. This file isn’t a unit preset.").performScrollTo().assertIsDisplayed()
        assertEquals(emptyList<String>(), sent)
    }

    @Test fun aNewPresetFromAFileIsSavedUnderItsFilesName() {
        answer.complete(Unit)
        showImporting(PresetFile("feet.json", feet))
        compose.waitForIdle()
        assertEquals(listOf("""feet {"name":"Feet","categories":{"depth":{"baseUnit":"m","targetUnit":"foot"}},"version":"1.0.0"}"""), sent)
        compose.onNodeWithText("Replace", substring = true).assertDoesNotExist()
    }

    @Test fun aFileNamedAfterOneOfTheBoatsOwnAsksBeforeItReplacesIt() {
        answer.complete(Unit)
        showImporting(PresetFile("ours.json", feet))
        compose.onNodeWithText("Replace Our own?").assertIsDisplayed()
        compose.onNodeWithText("Anyone who uses it will see the units from the file.").assertIsDisplayed()
        assertEquals(emptyList<String>(), sent)
        touch("Replace")
        compose.waitForIdle()
        assertEquals(1, sent.size)
        assert(sent.single().startsWith("ours "))
    }

    @Test fun cancellingLeavesThePresetAsItWas() {
        showImporting(PresetFile("ours.json", feet))
        touch("Cancel")
        compose.onNodeWithText("Replace Our own?").assertDoesNotExist()
        assertEquals(emptyList<String>(), sent)
    }

    @Test fun aFileThatCouldNotBeReadIsNotCalledSomethingElse() {
        showImporting(PresetFile("feet.json", null))
        compose.onNodeWithText("Couldn’t import it.").performScrollTo().assertIsDisplayed()
        assertEquals(emptyList<String>(), sent)
    }

    @Test fun replacingGoesByThePresetsAsTheyAreWhenItIsAgreed() {
        answer.complete(Unit)
        var now = list
        showImporting(PresetFile("ours.json", feet)) { now }
        compose.onNodeWithText("Replace Our own?").assertIsDisplayed()
        // Another admin names a preset as the file's is named.
        now = json("""{"builtIn":[],"custom":[{"name":"ours","displayName":"Our own"},{"name":"theirs","displayName":"Feet"}]}""")
        touch("Replace")
        compose.waitForIdle()
        assert(sent.single().contains(""""name":"Feet 2"""")) { sent }
    }

    @Test fun aYesToOnePresetIsNotAYesToAnother() {
        answer.complete(Unit)
        var now = json("""{"builtIn":[],"custom":[{"name":"Ours","displayName":"Our own"}]}""")
        showImporting(PresetFile("ours.json", feet)) { now }
        compose.onNodeWithText("Replace Our own?").assertIsDisplayed()
        // Another admin makes the preset the file is named after exactly.
        now = json("""{"builtIn":[],"custom":[{"name":"Ours","displayName":"Our own"},{"name":"ours","displayName":"Theirs"}]}""")
        touch("Replace")
        compose.onNodeWithText("Replace Theirs?").assertIsDisplayed()
        assertEquals(emptyList<String>(), sent)
        touch("Replace")
        compose.waitForIdle()
        assert(sent.single().startsWith("ours ")) { sent }
    }

    @Test fun anImportGoesOnWhileTheListIsAway() {
        // Coming back from the system's screen for a file, the boat is read again and the list is gone meanwhile.
        var isListed by mutableStateOf(false)
        lateinit var import: PresetImport
        show {
            val scope = rememberCoroutineScope()
            import = remember { PresetImport(scope, { list }) { id, preset -> sent += "$id $preset"; answer.await() } }
            if (isListed) UnitPresetsList(choice, emptyMap(), null, {}, {}, import) {}
        }
        compose.runOnIdle { import.take(PresetFile("ours.json", feet)) }
        compose.waitForIdle()
        isListed = true
        compose.onNodeWithText("Replace Our own?").assertIsDisplayed()
        touch("Replace")
        answer.completeExceptionally(ServerError(500, "Disk full"))
        compose.onNodeWithText("Couldn’t import it. Disk full").performScrollTo().assertIsDisplayed()
    }

    @Test fun theDefaultWaitsWhileAFileIsSaved() {
        showImporting(PresetFile("feet.json", feet))
        compose.waitForIdle()
        assertEquals(1, sent.size)
        touch("Default")
        compose.onNode(isDialog()).assertDoesNotExist()
        answer.complete(Unit)
        compose.waitForIdle()
        touch("Default")
        compose.onNode(isDialog()).assertIsDisplayed()
    }

    @Test fun aFilesTextIsReadAsABrowserReadsIt() {
        fun read(text: String, most: Int = 100) = text.toByteArray().inputStream().presetText(most)
        assertEquals("{}", read("\uFEFF{}"))
        assertEquals("é".repeat(50), read("é".repeat(50)))
        // Too long in bytes, though its start alone would pass in letters.
        assertEquals("", read("é".repeat(50) + "!"))
        assertEquals("", read("x".repeat(101)))
        assertEquals("", read(""))
    }

    @Test fun nothingIsImportedWithoutTheBoatsList() {
        showImporting(PresetFile("ours.json", feet)) { throw ServerError(500, "Disk full") }
        compose.onNodeWithText("Couldn’t import it. Disk full").performScrollTo().assertIsDisplayed()
        assertEquals(emptyList<String>(), sent)
    }

    @Test fun anImportThatFailsSaysSo() {
        answer.completeExceptionally(ServerError(500, "Disk full"))
        showImporting(PresetFile("feet.json", feet))
        compose.onNodeWithText("Couldn’t import it. Disk full").performScrollTo().assertIsDisplayed()
    }

    @Test fun anyPresetCanBeExported() {
        var exported = 0
        show {
            UnitPresetForm("nautical-metric", UnitPresetRead(builtIn, list, definitions, "nautical-metric"), {}, { _, _ -> }, {}, onExport = { exported++ }, exportProblem = "Couldn’t save the file")
        }
        compose.onNodeWithText("Couldn’t save the file").assertIsDisplayed()
        compose.onNodeWithContentDescription("More").performClick()
        compose.onNodeWithText("Delete preset").assertDoesNotExist()
        touch("Export")
        assertEquals(1, exported)
    }

    @Test fun whatAChangeLeftUndoneIsSaid() {
        show { UnitPresetsList(choice, emptyMap(), "Pages already open may show the old units until they reload.", {}, {}) {} }
        compose.onNodeWithText("Pages already open may show the old units until they reload.").assertIsDisplayed()
    }

    @Test fun aPresetAnAdminMadeIsSavedUnderItsOwnIdWithWhatElseItHolds() {
        answer.complete(Unit)
        showForm("ours", ours)
        compose.onNodeWithText("Changes apply to everyone who uses this preset.").assertExists()
        // A kind with one unit has nothing to choose.
        compose.onNodeWithText("Voltage unit").assertDoesNotExist()
        field("Name").performTextReplacement(" Winter ")
        choose("Speed unit", "kilometers per hour (km/h)")
        choose("Speed decimal places", "Automatic")
        touch("Save")
        compose.waitForIdle()
        assertEquals(
            listOf("""ours {"version":"1.0.0","name":"Winter","kept":true,"categories":{"speed":{"baseUnit":"m/s","targetUnit":"km/h"},"voltage":{"baseUnit":"V","targetUnit":"V"}}}"""),
            sent,
        )
        assertEquals(1, backs)
    }

    @Test fun aNameAnotherPresetHasIsNotSaved() {
        showForm("ours", ours)
        // The boat says so when it saves, whatever the list the form opened with has.
        refusal = ServerError(409, "Another preset has this name")
        field("Name").performTextReplacement("Winter")
        touch("Save")
        compose.onNodeWithText("Another preset has this name").assertIsDisplayed()
        // The field says it, so the top of the form doesn't.
        compose.onNodeWithText("Couldn’t save.", substring = true).assertDoesNotExist()
        assertEquals(0, backs)
        field("Name").performTextReplacement(" ")
        touch("Save")
        compose.onNodeWithText("Give it a name").assertIsDisplayed()
        assertEquals(emptyList<String>(), sent)
    }

    @Test fun aNameThatBecameFreeIsSaved() {
        answer.complete(Unit)
        showForm("ours", ours)
        // Another preset had it when the form opened, and the boat takes it now.
        field("Name").performTextReplacement("Summer")
        touch("Save")
        compose.waitForIdle()
        assertEquals(1, sent.size)
        assertEquals(1, backs)
    }

    @Test fun aPresetDeletedSinceTheFormOpenedSaysSoAndKeepsTheForm() {
        showForm("ours", ours)
        refusal = ServerError(404, "There’s no such preset")
        field("Name").performTextReplacement("Winter")
        touch("Save")
        compose.onNodeWithText("Couldn’t save. There’s no such preset").assertIsDisplayed()
        assertEquals(0, backs)
    }

    @Test fun aSettingTakenAwayAndChosenAgainIsNoChange() {
        showForm("ours", ours)
        choose("Speed decimal places", "Automatic")
        choose("Speed decimal places", "12.3")
        touch("Save")
        compose.waitForIdle()
        assertEquals(emptyList<String>(), sent)
        assertEquals(1, backs)
    }

    @Test fun aPresetThatWasNotChangedIsNotSentAgain() {
        showForm("ours", ours)
        touch("Save")
        compose.waitForIdle()
        assertEquals(emptyList<String>(), sent)
        assertEquals(1, backs)
    }

    @Test fun deletingDoesNotAskWithoutKnowingTheDefault() {
        defaultNow = Result.failure(ServerError(500, "Disk full"))
        showForm("ours", ours)
        compose.onNodeWithContentDescription("More").performClick()
        touch("Delete preset")
        compose.onNodeWithText("Couldn’t delete it. Disk full").assertIsDisplayed()
        compose.onNodeWithText("Delete Our own?").assertDoesNotExist()
        assertEquals(emptyList<String>(), sent)
    }

    @Test fun deletingAsksFirstAndSaysWhatItDoes() {
        answer.complete(Unit)
        // Another admin made it the default after the form opened.
        defaultNow = Result.success("ours")
        showForm("ours", ours)
        compose.onNodeWithContentDescription("More").performClick()
        touch("Delete preset")
        compose.onNodeWithText("Delete Our own?").assertIsDisplayed()
        compose.onNodeWithText("It’s the default, so Nautical (Metric) becomes the default. Anyone who chose it goes back to the default too.").assertIsDisplayed()
        touch("Delete")
        compose.waitForIdle()
        assertEquals(listOf("delete"), sent)
        assertEquals(1, backs)
    }

    @Test fun oneOfTheServersOwnIsSavedAsANewPreset() {
        answer.complete(Unit)
        showForm("nautical-metric", builtIn)
        compose.onNodeWithText("Built-in presets can’t be changed, so your changes are saved as a new preset.").assertExists()
        compose.onNodeWithText("Knots and meters.").assertIsDisplayed()
        compose.onNodeWithContentDescription("More").assertDoesNotExist()
        choose("Speed unit", "kilometers per hour (km/h)")
        touch("Save")
        compose.onNodeWithText("Give it a name").assertIsDisplayed()
        // Its own name is taken, by itself.
        refusal = ServerError(409, "Another preset has this name")
        field("Name").performTextInput("Nautical (Metric)")
        touch("Save")
        compose.onNodeWithText("Another preset has this name").assertIsDisplayed()
        refusal = null
        field("Name").performTextReplacement("Ours")
        touch("Save")
        compose.waitForIdle()
        assertEquals(
            listOf("""new {"name":"Ours","description":"Started from Nautical (Metric).","categories":{"speed":{"baseUnit":"m/s","targetUnit":"km/h"}},"version":"1.0.0"}"""),
            sent,
        )
    }

    @Test fun aSaveThatFailsSaysWhyAndKeepsTheForm() {
        showForm("ours", ours)
        field("Name").performTextReplacement("Winter")
        touch("Save")
        answer.completeExceptionally(ServerError(500, "Disk full"))
        compose.onNodeWithText("Couldn’t save. Disk full").assertIsDisplayed()
        assertEquals(0, backs)
    }

    @Test fun aPresetThatIsGoneSaysSo() {
        showForm("gone", null)
        compose.onNodeWithText("There’s no such preset").assertIsDisplayed()
        compose.onNodeWithText("It may have been deleted.").assertIsDisplayed()
    }
}
