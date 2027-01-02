package io.openwaters.signalk

import android.app.Application
import androidx.activity.ComponentActivity
import androidx.compose.runtime.Composable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.getValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import io.openwaters.signalk.core.BoatUser
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Permission
import io.openwaters.signalk.pages.Answer
import io.openwaters.signalk.pages.NewUserForm
import io.openwaters.signalk.pages.Unready
import io.openwaters.signalk.pages.UserForm
import io.openwaters.signalk.pages.UsersList
import io.openwaters.signalk.server.ServerError
import kotlinx.coroutines.CompletableDeferred
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.IOException
import java.net.ConnectException

@RunWith(RobolectricTestRunner::class)
@Config(application = Application::class, sdk = [36], qualifiers = "w411dp-h891dp-port")
class UsersPageTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    private val users = listOf(BoatUser("admin", "admin"), BoatUser("anna", "readonly"), BoatUser("bo", "admin"))
    private val opened = mutableListOf<Screen>()
    private val sent = mutableListOf<String>()
    private var answer = CompletableDeferred<Unit>()
    private var backs = 0

    private val restoration = StateRestorationTester(compose)
    private fun show(content: @Composable () -> Unit) = restoration.setContent { SignalKTheme(Look.LIGHT, content = content) }

    private fun showUser(id: String, users: List<BoatUser> = this.users) = show {
        UserForm(id, users, "admin", { backs++ }, onSave = { permission, password -> sent += "$permission $password"; answer.await() }, onRemove = { sent += "remove"; answer.await() })
    }

    private fun showNewUser() = show { NewUserForm({ backs++ }) { name, password, permission -> sent += "$name $password $permission"; answer.await() } }

    private fun field(label: String) = compose.onNode(hasText(label) and hasSetTextAction())
    private fun touch(words: String) = compose.onNode(hasText(words) and hasClickAction()).performClick()

    @Test fun theListSaysWhoIsLookingAndEndsWithAddUser() {
        show { UsersList(users, "admin", {}, opened::add) }
        compose.onNodeWithText("admin (you)").assertIsDisplayed()
        compose.onNode(hasText("anna") and hasText("Read only")).performClick()
        touch("Add user")
        assertEquals(listOf(Screen.User("anna"), Screen.NewUser), opened)
    }

    @Test fun saysWhyThereIsNoList() {
        var retries = 0
        show { Unready(Answer.Failed("Can’t reach Signal K."), "the users", onRetry = { retries++ }, onEnable = {}) }
        compose.onNodeWithText("Couldn’t load the users").assertIsDisplayed()
        compose.onNodeWithText("Can’t reach Signal K.").assertIsDisplayed()
        touch("Try again")
        assertEquals(1, retries)
    }

    @Test fun withSecurityOffItLeadsToTurningItOn() {
        var enables = 0
        show { Unready(Answer.SecurityDisabled, "the users", onRetry = {}, onEnable = { enables++ }) }
        touch("Enable security")
        assertEquals(1, enables)
    }

    @Test fun nothingIsSentWhileSomethingIsWrong() {
        showNewUser()
        touch("Add user")
        compose.onNodeWithText("Enter a username", substring = true).assertIsDisplayed()
        compose.onNodeWithText("Enter a password", substring = true).assertIsDisplayed()
        field("Username").performTextInput(" new ")
        compose.onNodeWithText("Enter a username", substring = true).assertDoesNotExist()
        compose.onNodeWithText("Enter a password", substring = true).assertExists()
        field("Password").performTextInput("secret")
        compose.waitForIdle()
        compose.onNodeWithText("Enter a password", substring = true).assertDoesNotExist()
        touch("Add user")
        compose.onNodeWithText("Use a name other than “new”, without slashes", substring = true).assertIsDisplayed()
        assertEquals(emptyList<String>(), sent)
    }

    @Test fun addsSomeoneOnceAndCloses() {
        showNewUser()
        field("Username").performTextInput("cleo ")
        field("Password").performTextInput("secret")
        compose.onNodeWithText("Can see the boat’s data", substring = true).performClick()
        touch("Read and write")
        touch("Add user")
        compose.onNode(hasText("Add user") and hasClickAction()).assertIsNotEnabled()
        assertEquals(listOf("cleo secret READ_AND_WRITE"), sent)
        assertEquals(0, backs)
        answer.complete(Unit)
        compose.waitForIdle()
        assertEquals(1, backs)
    }

    @Test fun someoneWhoHasToStayCanOnlyGetAPassword() {
        showUser("admin")
        compose.onNodeWithText("This is you. Sign in as another admin to change it.", substring = true).assertIsDisplayed().assertIsNotEnabled()
        compose.onNodeWithContentDescription("More").performClick()
        compose.onNode(hasText("Remove user") and hasClickAction()).assertIsNotEnabled()
    }

    @Test fun theOnlyAdminHasToStay() {
        showUser("bo", users - users.first())
        compose.onNodeWithText("This is the only admin. Make someone else an admin first.", substring = true).assertIsNotEnabled()
    }

    @Test fun removesSomeoneOnlyAfterAsking() {
        answer.complete(Unit)
        showUser("anna")
        compose.onNodeWithContentDescription("More").performClick()
        touch("Remove user")
        compose.onNodeWithText("Remove anna?").assertIsDisplayed()
        compose.onNodeWithText("They won’t be able to sign in again.").assertIsDisplayed()
        touch("Cancel")
        assertEquals(emptyList<String>(), sent)
        compose.onNodeWithContentDescription("More").performClick()
        touch("Remove user")
        touch("Remove")
        compose.waitForIdle()
        assertEquals(listOf("remove"), sent)
        assertEquals(1, backs)
    }

    @Test fun aFailedSaveSaysWhyAndKeepsTheForm() {
        showUser("anna")
        touch("Save")
        assertEquals("What wasn’t changed isn’t sent, so it stays as the server has it", listOf("null null"), sent)
        answer.completeExceptionally(ServerError(500, "Unable to save."))
        compose.waitForIdle()
        compose.onNodeWithText("Couldn’t save. Unable to save.").assertIsDisplayed()
        compose.onNode(hasText("Save") and hasClickAction()).assertIsEnabled()
        assertEquals(0, backs)
    }

    /** Someone else made bo read only while the form was open. The page reads the users again, when the connection comes back for one. */
    @Test fun aNewPasswordLeavesWhatSomeoneElseChangedSince() {
        var now by mutableStateOf(users)
        show { UserForm("bo", now, "admin", { backs++ }, onSave = { permission, password -> sent += "$permission $password" }, onRemove = {}) }
        now = listOf(BoatUser("admin", "admin"), BoatUser("anna", "admin"), BoatUser("bo", "readonly"))
        compose.waitForIdle()
        field("New password").performTextInput("secret")
        touch("Save")
        compose.waitForIdle()
        assertEquals(listOf("null secret"), sent)
    }

    @Test fun aLostConnectionIsSaidInPlainWords() {
        showUser("anna")
        answer.completeExceptionally(ConnectException("Failed to connect to /10.0.0.2:3000"))
        touch("Save")
        compose.waitForIdle()
        compose.onNodeWithText("Couldn’t save. Can’t reach Signal K.").assertIsDisplayed()
    }

    @Test fun aChangeThatHasToWaitForARestartSaysSo() {
        showUser("anna")
        answer.completeExceptionally(ServerError(409, "Signal K has to restart first."))
        touch("Save")
        compose.waitForIdle()
        compose.onNodeWithText("Couldn’t save. Signal K has to restart first.").assertIsDisplayed()
    }

    @Test fun leavingAsksOnlyWithChanges() {
        showUser("anna")
        compose.onNodeWithContentDescription("Close").performClick()
        assertEquals(1, backs)
        field("New password").performTextInput("secret")
        compose.onNodeWithContentDescription("Close").performClick()
        compose.onNodeWithText("Leave without saving?").assertIsDisplayed()
        touch("Keep editing")
        assertEquals(1, backs)
        compose.runOnUiThread { compose.activity.onBackPressedDispatcher.onBackPressed() }
        compose.onNodeWithText("Your changes to these settings will be lost.").assertIsDisplayed()
        touch("Leave")
        assertEquals(2, backs)
    }

    @Test fun someoneWhoIsGoneIsSaidToBe() {
        showUser("cleo")
        compose.onNodeWithText("There’s no such user").assertIsDisplayed()
    }

    /** A password is dots to a screen reader as it is on the screen, until someone shows it. */
    private fun assertReadAsDots(label: String) {
        field(label).performTextInput("secret")
        val masked = compose.readBy(field(label))
        assertEquals("••••••", masked.text.toString())
        assertEquals(true, masked.isPassword)
        assertEquals("secret", field(label).typed())
        compose.onNodeWithContentDescription("Show password").performClick()
        assertEquals("secret", compose.readBy(field(label)).text.toString())
        compose.onNodeWithContentDescription("Hide password").performClick()
        assertEquals("••••••", compose.readBy(field(label)).text.toString())
        // A character of two chars is two dots, so the end of the text is where the cursor is said to be.
        field(label).performTextInput("😀")
        val longer = compose.readBy(field(label))
        assertEquals("••••••••", longer.text.toString())
        assertEquals(8, longer.textSelectionEnd)
    }

    @Test fun aNewUsersPasswordIsReadAsDots() {
        showNewUser()
        assertReadAsDots("Password")
    }

    @Test fun aNewPasswordIsReadAsDots() {
        showUser("anna")
        assertReadAsDots("New password")
    }

    /** What Android keeps of a page while the app is away is written to its storage, so a password isn't in it. */
    @Test fun aNewUsersPasswordIsNotKeptWhileTheAppIsAway() {
        showNewUser()
        field("Username").performTextInput("cleo")
        field("Password").performTextInput("secret")
        assertEquals("secret", field("Password").typed())
        restoration.emulateSavedInstanceStateRestore()
        assertEquals("cleo", field("Username").typed())
        assertEquals("", field("Password").typed())
    }

    @Test fun aNewPasswordIsNotKeptWhileTheAppIsAway() {
        showUser("anna")
        field("New password").performTextInput("secret")
        assertEquals("secret", field("New password").typed())
        restoration.emulateSavedInstanceStateRestore()
        assertEquals("", field("New password").typed())
    }

    /** Admin was chosen for someone along with a new password. Saved without the password, the old one would open an admin's door. */
    @Test fun aChangeOfPermissionIsNotKeptWithoutThePasswordTypedWithIt() {
        showUser("anna")
        field("New password").performTextInput("secret")
        compose.onNodeWithText(Permission.READ_ONLY.line, substring = true).performClick()
        touch("Admin")
        compose.onNodeWithText(Permission.ADMIN.line, substring = true).assertExists()
        restoration.emulateSavedInstanceStateRestore()
        compose.onNodeWithText(Permission.ADMIN.line, substring = true).assertDoesNotExist()
        touch("Save")
        compose.waitForIdle()
        // Neither a permission nor a password: nothing goes to the boat.
        assertEquals(listOf("null null"), sent)
    }

    /** What was wrong with a password isn't said of one that is gone. */
    @Test fun aProblemWithAPasswordGoesWithThePassword() {
        showNewUser()
        field("Username").performTextInput("cleo")
        touch("Add user")
        val problem = BoatUser.problemWithPassword("")!!
        compose.onNodeWithText(problem).assertExists()
        restoration.emulateSavedInstanceStateRestore()
        compose.onNodeWithText(problem).assertDoesNotExist()
    }
}
