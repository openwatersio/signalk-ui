package io.openwaters.signalk

import android.view.accessibility.AccessibilityNodeInfo
import androidx.compose.ui.platform.ViewRootForTest
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.junit4.ComposeTestRule

/** What a password manager hears was typed, which stays the text itself. */
internal fun SemanticsNodeInteraction.typed() = fetchSemanticsNode().config[SemanticsProperties.InputText].text

/** What a screen reader, or any other accessibility service, is handed for something on the screen. */
internal fun ComposeTestRule.readBy(found: SemanticsNodeInteraction): AccessibilityNodeInfo {
    val node = found.fetchSemanticsNode()
    return runOnIdle { (node.root as ViewRootForTest).view.accessibilityNodeProvider.createAccessibilityNodeInfo(node.id)!! }
}
