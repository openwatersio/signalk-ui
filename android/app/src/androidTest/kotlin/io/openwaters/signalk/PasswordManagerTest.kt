package io.openwaters.signalk

import android.accessibilityservice.AccessibilityServiceInfo
import android.os.ParcelFileDescriptor
import android.util.Log
import android.view.accessibility.AccessibilityNodeInfo
import android.view.autofill.AutofillManager
import androidx.activity.ComponentActivity
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.test.platform.app.InstrumentationRegistry
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.pages.SignInPage
import io.openwaters.signalk.server.Clients
import io.openwaters.signalk.server.SavedServer
import io.openwaters.signalk.server.ServerStore
import io.openwaters.signalk.server.Servers
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test

/**
 * What a password manager gets of the password to sign in with. A screen reader is handed dots for it, and Compose
 * fills what a password manager sees from the same place, so this asks Android itself, with a stand-in for the manager.
 *
 * It needs an emulator, and not a phone someone uses: the stand-in takes the place of the phone's password manager while a
 * test runs. `./gradlew :app:connectedDebugAndroidTest` runs it.
 */
class PasswordManagerTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val service = "${instrumentation.context.packageName}/${RecordingAutofillService::class.java.name}"

    private fun shell(command: String) =
        ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand(command)).use { it.readBytes().decodeToString() }

    /** Marks where this test's lines begin in the log, which other tests and runs write to as well. */
    private val begin = "BEGIN ${System.nanoTime()}"
    private var before = ""

    private fun written() = shell("logcat -d -v raw -s ${RecordingAutofillService.TAG}:I").substringAfterLast(begin, "").lines()
        .filter { it.startsWith("FILL") || it.startsWith("SAVE") }

    private fun waitFor(what: String) {
        repeat(100) {
            if ("$what done" in written()) return
            Thread.sleep(100)
        }
        error("Android never came with $what. It wrote ${written()}, and says:\n${shell("dumpsys autofill").take(4000)}")
    }

    /** Android keeps the password out of what it asks with, so only what it saves tells. */
    private fun turnOn() {
        shell("settings put secure autofill_service $service")
        repeat(50) {
            if (compose.activity.getSystemService(AutofillManager::class.java).isEnabled) return
            Thread.sleep(100)
        }
    }

    private val name get() = compose.onNode(hasText("User name") and hasSetTextAction())
    private val password get() = compose.onNode(hasText("Password") and hasSetTextAction())

    @Before fun show() {
        before = shell("settings get secure autofill_service").trim()
        shell("settings delete secure autofill_service")
        Log.i(RecordingAutofillService.TAG, begin)
        val boats = Servers(object : ServerStore {
            override fun load() = listOf(SavedServer(id = "0", self = "urn:0", name = "Boat", addresses = listOf("http://boat.invalid:3000")))
            override fun save(servers: List<SavedServer>) = Unit
            override var openId: String? = "0"
        }, Clients(), CoroutineScope(Dispatchers.Unconfined))
        val boat = boats.all.value.single()
        compose.setContent { SignalKTheme(Look.LIGHT) { SignInPage(boat, onBack = {}) } }
    }

    /** Whatever filled in passwords before does so again. */
    @After fun turnOff() {
        if (before.isEmpty() || before == "null") shell("settings delete secure autofill_service")
        else shell("settings put secure autofill_service $before")
    }

    /** What a screen reader is handed for the password. */
    private fun read(): String? {
        compose.waitForIdle()
        fun find(node: AccessibilityNodeInfo?): AccessibilityNodeInfo? {
            if (node == null || node.isPassword) return node
            return (0 until node.childCount).firstNotNullOfOrNull { find(node.getChild(it)) }
        }
        return find(instrumentation.uiAutomation.rootInActiveWindow)?.text?.toString()
    }

    /** The page going away is when Android offers to save, and the answer is what a password manager then gets. */
    private fun save(): List<String> {
        compose.waitForIdle()
        compose.runOnUiThread { compose.activity.getSystemService(AutofillManager::class.java).commit() }
        val automation = instrumentation.uiAutomation
        automation.serviceInfo = automation.serviceInfo.apply { flags = flags or AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS }
        var isPressed = false
        repeat(100) {
            if (isPressed) return@repeat
            for (window in automation.windows) {
                val button = window.root?.findAccessibilityNodeInfosByViewId("android:id/autofill_save_yes")?.firstOrNull() ?: continue
                isPressed = button.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            }
            if (!isPressed) Thread.sleep(100)
        }
        if (!isPressed) error("Android didn't offer to save. It wrote ${written()}, and says:\n${shell("dumpsys autofill").take(4000)}")
        waitFor("SAVE")
        return written().filter { it.startsWith("SAVE") }
    }

    @Test fun aPasswordTypedWhileItListensIsSavedAsItWasTyped() {
        turnOn()
        name.performClick()
        waitFor("FILL")
        name.performTextInput("admin")
        password.performClick()
        password.performTextInput("secret")
        assertEquals("••••••", read())
        val saved = save()
        assertEquals(saved.toString(), "SAVE password value=secret text=", saved.single { it.startsWith("SAVE password") }.substringBefore("text=") + "text=")
        assertEquals(saved.toString(), "SAVE username value=admin text=", saved.single { it.startsWith("SAVE username") }.substringBefore("text=") + "text=")
    }

    /** Android hasn't heard it typed, so what it saves is what the picture of the screen holds. */
    @Test fun aPasswordTypedBeforeItListensIsSavedAsItWasTyped() {
        password.performClick()
        password.performTextInput("secret")
        turnOn()
        name.performClick()
        waitFor("FILL")
        name.performTextInput("admin")
        val saved = save()
        assertEquals(saved.toString(), "SAVE password value=secret text=", saved.single { it.startsWith("SAVE password") }.substringBefore("text=") + "text=")
        assertEquals(saved.toString(), "SAVE username value=admin text=", saved.single { it.startsWith("SAVE username") }.substringBefore("text=") + "text=")
    }
}
