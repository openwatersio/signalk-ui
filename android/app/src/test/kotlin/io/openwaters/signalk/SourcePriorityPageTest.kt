package io.openwaters.signalk

import android.app.Application
import androidx.activity.ComponentActivity
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.TouchInjectionScope
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.unit.dp
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.SourceGroup
import io.openwaters.signalk.core.text
import io.openwaters.signalk.pages.SourcePriorityForm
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
class SourcePriorityPageTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    private val position = SourceGroup("a+b+c", sources = listOf("n2k.a", "n2k.b", "n2k.c"), paths = listOf("navigation.position"))
    private val depth = SourceGroup("d+e", "sounders", listOf("n2k.d", "n2k.e"), listOf("environment.depth.belowKeel"))
    private val names = mapOf("n2k.a" to "Bow GPS")
    private val opened = mutableListOf<Screen>()
    private val sent = mutableListOf<String>()
    private val courses = mutableListOf<Boolean>()
    private var answer = CompletableDeferred(Unit)
    private var ignores by mutableStateOf<Boolean?>(null)
    private var backs = 0
    private val restoration = StateRestorationTester(compose)

    /** What the server has when the form saves, when someone else changed it since the form opened. */
    private var latest: String? = null

    private fun show(groups: List<SourceGroup> = listOf(position), saved: String = NOTHING) = restoration.setContent {
        SignalKTheme(Look.LIGHT) {
            SourcePriorityForm(
                Json.parseToJsonElement(saved) as JsonObject, groups, names, ignores, { backs++ }, opened::add, onSave = { change -> sent += change(Json.parseToJsonElement(latest ?: saved) as JsonObject).text; answer.await() },
                onIgnore = { courses += it; answer.await(); ignores = it },
            )
        }
    }

    private fun touch(words: String) = compose.onNode(hasText(words) and hasClickAction()).performClick()
    private fun row(source: String) = compose.onNode(hasText(source) and SemanticsMatcher.keyIsDefined(SemanticsActions.CustomActions))
    private fun actions(source: String) = row(source).fetchSemanticsNode().config[SemanticsActions.CustomActions]
    private fun act(source: String, label: String) = compose.runOnUiThread { actions(source).single { it.label == label }.action() }
    private fun delay() = compose.onNode(hasText("Delay (seconds)") and hasSetTextAction())
    private fun order(vararg sources: String) = """{"id":"a+b+c","sources":[${sources.joinToString(",") { "\"$it\"" }}]}"""
    private fun priorities(groups: String, defaults: String = "{}") = """{"groups":[$groups],"overrides":{},"defaults":$defaults}"""
    private fun save() {
        touch("Save")
        compose.waitForIdle()
    }

    private val TouchInjectionScope.handle get() = centerRight.copy(x = right - 36.dp.toPx())

    @Test fun showsEachGroupsSourcesInOrderByName() {
        show(listOf(position, depth))
        compose.onNodeWithText("Position").assertIsDisplayed()
        compose.onNode(hasText("1") and hasText("Bow GPS") and hasText("n2k.a")).assertIsDisplayed()
        compose.onNode(hasText("3") and hasText("n2k.c")).assertIsDisplayed()
        compose.onNodeWithText("Before using the next source", substring = true).performScrollTo().assertIsDisplayed()
        delay().assert(hasText("15"))
        compose.onNodeWithText("Courses").assertDoesNotExist()
    }

    @Test fun aScreenReaderMovesASourceAndSaveSendsTheOrder() {
        show()
        assertEquals(listOf("Move down"), actions("Bow GPS").map { it.label })
        assertEquals(listOf("Move up", "Move down"), actions("n2k.b").map { it.label })
        assertEquals(listOf("Move up"), actions("n2k.c").map { it.label })
        act("Bow GPS", "Move down")
        compose.onNode(hasText("2") and hasText("Bow GPS")).assertIsDisplayed()
        save()
        assertEquals(listOf(priorities(order("n2k.b", "n2k.a", "n2k.c"))), sent)
        assertEquals(1, backs)
    }

    @Test fun theHandlesMenuMovesASource() {
        show()
        row("n2k.c").performTouchInput { down(handle); up() }
        compose.onNodeWithText("Move down").assertDoesNotExist()
        touch("Move up")
        save()
        assertEquals(listOf(priorities(order("n2k.a", "n2k.c", "n2k.b"))), sent)
    }

    @Test fun draggingTheHandleMovesASourcePastAsManyAsItPasses() {
        show()
        row("Bow GPS").performTouchInput {
            down(handle)
            repeat(20) { moveBy(Offset(0f, height * 2.2f / 20)) }
            up()
        }
        compose.onNodeWithText("Move down").assertDoesNotExist()
        compose.onNode(hasText("3") and hasText("Bow GPS")).assertIsDisplayed()
        save()
        assertEquals(listOf(priorities(order("n2k.b", "n2k.c", "n2k.a"))), sent)
    }

    @Test fun oneQuickDragPassesSeveralAndComesBack() {
        show()
        row("n2k.c").performTouchInput {
            down(handle)
            moveBy(Offset(0f, -viewConfiguration.touchSlop - 1))
            moveBy(Offset(0f, -height * 3f))
            moveBy(Offset(0f, height * 1.8f))
            up()
        }
        save()
        assertEquals(listOf(priorities(order("n2k.a", "n2k.c", "n2k.b"))), sent)
    }

    @Test fun aShortDragChangesNothing() {
        show()
        row("Bow GPS").performTouchInput {
            down(handle)
            repeat(5) { moveBy(Offset(0f, height * 0.06f)) }
            up()
        }
        compose.onNodeWithContentDescription("Close").performClick()
        assertEquals(1, backs)
    }

    @Test fun setsAnOrderAside() {
        show(listOf(depth))
        compose.onNode(hasText("Use this order") and isToggleable()).assertIsOn().performClick().assertIsOff()
        save()
        assertEquals(listOf(priorities("""{"id":"sounders","sources":["n2k.d","n2k.e"],"inactive":true}""")), sent)
    }

    /** A saved group goes back as it was saved, without the source that turned up since. */
    @Test fun aGroupNobodyOrderedIsNotSentAndASavedOneIsSentAsItWas() {
        show(listOf(position, depth), priorities("""{"id":"sounders","sources":["n2k.d"]}"""))
        delay().performTextReplacement("20")
        save()
        assertEquals(listOf(priorities("""{"id":"sounders","sources":["n2k.d"]}""", """{"fallbackMs":20000}""")), sent)
    }

    @Test fun savesOverWhatTheServerHasByThen() {
        show(listOf(position, depth), priorities("""{"id":"sounders","sources":["n2k.d"]}"""))
        latest = """{"groups":[{"id":"sounders","sources":["n2k.e","n2k.d"]}],"overrides":{"a":[]},"defaults":{"fallbackMs":5000}}"""
        act("n2k.a", "Move down")
        save()
        assertEquals(
            listOf("""{"groups":[{"id":"sounders","sources":["n2k.e","n2k.d"]},${order("n2k.b", "n2k.a", "n2k.c")}],"overrides":{"a":[]},"defaults":{"fallbackMs":5000}}"""),
            sent,
        )
    }

    @Test fun aChangeThatWasUndoneIsNoChange() {
        show()
        act("n2k.a", "Move down")
        act("n2k.a", "Move up")
        compose.onNode(hasText("Use this order") and isToggleable()).performClick().performClick()
        compose.onNodeWithContentDescription("Close").performClick()
        assertEquals(1, backs)
    }

    @Test fun refusesADelayOfNone() {
        show(listOf(position, depth))
        delay().performTextReplacement("0")
        save()
        compose.onNodeWithText("The delay needs to be more than 0", substring = true).assertIsDisplayed()
        assertEquals(emptyList<String>(), sent)
        delay().performTextReplacement("2.5")
        compose.onNodeWithText("The delay needs to be more than 0", substring = true).assertDoesNotExist()
    }

    @Test fun withoutGroupsItSaysSoAndKeepsTheRest() {
        show(emptyList())
        compose.onNodeWithText("Nothing to choose between").assertIsDisplayed()
        compose.onNodeWithText("Data shows up here when more than one source reports it.").assertIsDisplayed()
        delay().assertIsDisplayed()
    }

    @Test fun oneValueWithItsOwnOrderLeadsToTheStandardAdminUI() {
        show(saved = """{"groups":[],"overrides":{"a":[]},"defaults":{}}""")
        compose.onNodeWithText("Change them in the standard admin UI", substring = true).assertExists()
        compose.onNodeWithText("1 value has an order of their own").performScrollTo().performClick()
        assertEquals(listOf<Screen>(Screen.StandardAdmin), opened)
    }

    @Test fun countsTheValuesWithTheirOwnOrder() {
        show(saved = """{"groups":[],"overrides":{"a":[],"b":[]},"defaults":{}}""")
        compose.onNodeWithText("2 values have an order of their own").assertExists()
    }

    private fun coursesSwitch() = compose.onNode(hasText("Ignore courses from instruments") and isToggleable())

    @Test fun ignoringCoursesAsksFirst() {
        ignores = false
        show(emptyList())
        coursesSwitch().assertIsOff().performClick()
        compose.onNodeWithText("Ignore courses from instruments?").assertIsDisplayed()
        touch("Cancel")
        assertEquals(emptyList<Boolean>(), courses)
        answer = CompletableDeferred()
        coursesSwitch().performClick()
        touch("Ignore courses")
        coursesSwitch().assertIsNotEnabled().assertIsOff()
        answer.complete(Unit)
        compose.waitForIdle()
        coursesSwitch().assertIsOn()
        assertEquals(listOf(true), courses)
        assertEquals(0, backs)
    }

    @Test fun takingCoursesAgainDoesNotAsk() {
        ignores = true
        show(emptyList())
        coursesSwitch().performClick()
        compose.waitForIdle()
        assertEquals(listOf(false), courses)
        coursesSwitch().assertIsOff()
    }

    @Test fun aFailedCourseChangeSaysWhyInSight() {
        ignores = true
        answer = CompletableDeferred<Unit>().apply { completeExceptionally(ServerError(500, "Unable to save.")) }
        show(listOf(position, depth))
        coursesSwitch().performScrollTo().performClick()
        compose.waitForIdle()
        compose.onNodeWithText("Couldn’t change it. Unable to save.").assertIsDisplayed()
        coursesSwitch().assertIsOn()
    }

    @Test fun leavingAsksOnlyWithChanges() {
        show()
        compose.onNodeWithContentDescription("Close").performClick()
        assertEquals(1, backs)
        act("n2k.b", "Move up")
        compose.onNodeWithContentDescription("Close").performClick()
        compose.onNodeWithText("Leave without saving?").assertIsDisplayed()
        touch("Leave")
        assertEquals(2, backs)
    }

    /** Such as after the standard admin UI, which opens over it. */
    @Test fun changesComeBackWithThePage() {
        show()
        act("n2k.c", "Move up")
        restoration.emulateSavedInstanceStateRestore()
        save()
        assertEquals(listOf(priorities(order("n2k.a", "n2k.c", "n2k.b"))), sent)
    }

    private companion object {
        const val NOTHING = """{"groups":[],"overrides":{},"defaults":{}}"""
    }
}
