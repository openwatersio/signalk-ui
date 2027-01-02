package io.openwaters.signalk.pages

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeFlexibleTopAppBar
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.adaptive.currentWindowAdaptiveInfoV2
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import io.openwaters.signalk.FORM_WIDTH
import io.openwaters.signalk.PhoneFoot
import io.openwaters.signalk.R
import io.openwaters.signalk.isShort
import io.openwaters.signalk.server.ServerError
import java.io.IOException
import kotlinx.coroutines.launch

/** A page that opens over the one before, and closes with an X. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
internal fun ClosablePage(title: String, onClose: () -> Unit, actions: @Composable RowScope.() -> Unit = {}, content: @Composable (Modifier) -> Unit) {
    val isShort = currentWindowAdaptiveInfoV2().isShort
    val scroll = if (isShort) TopAppBarDefaults.pinnedScrollBehavior() else TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    val covered = WindowInsets.systemBars.union(WindowInsets.displayCutout)
    val beside = covered.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)
    val close = @Composable { IconButton(onClose) { Icon(painterResource(R.drawable.ic_close), contentDescription = "Close") } }
    Scaffold(
        modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
        topBar = {
            // With a keyboard up as well, a title would leave no room for the field someone is typing in.
            if (isShort && WindowInsets.isImeVisible) Unit
            else if (isShort) TopAppBar({ Text(title) }, navigationIcon = close, actions = actions, windowInsets = beside, scrollBehavior = scroll)
            else LargeFlexibleTopAppBar({ Text(title) }, navigationIcon = close, actions = actions, windowInsets = beside, scrollBehavior = scroll)
        },
        bottomBar = { PhoneFoot() },
        contentWindowInsets = covered,
    ) { inside -> content(Modifier.padding(inside).consumeWindowInsets(inside)) }
}

/**
 * Taking away what a form is about, from the menu in its bar.
 *
 * @param title what the dialog asks, with [text] under it.
 * @param failure what comes before the reason when it didn't work.
 * @param confirm the words on the button that goes ahead.
 * @param textNow asks the boat what the dialog says, where [text] can be out of date. The dialog opens once it has answered.
 */
internal class Removal(
    val label: String, val title: String, val text: String, val failure: String, val canRemove: Boolean = true, val remove: suspend () -> Unit, val confirm: String = "Remove",
    val textNow: (suspend () -> String)? = null,
)

/**
 * Several fields that are sent together. It closes once they are, and asks before changes are lost.
 *
 * @param action the words on the button that sends it.
 * @param failure what comes before the reason when it wasn't sent.
 * @param isValid is asked when someone sends it, and shows what is wrong under the fields.
 * @param isSaidByField is told why it wasn't sent, and answers whether the first field shows that, in place of the top of the form.
 * @param otherProblem what went wrong with something on the page that isn't sent with the rest.
 * @param more something else to do with what the form is about, by its name, first in the menu.
 */
@Composable
internal fun FormPage(
    title: String, action: String, failure: String, isChanged: Boolean, onBack: () -> Unit, onSend: suspend () -> Unit,
    isValid: () -> Boolean = { true }, isSaidByField: (IOException) -> Boolean = { false }, removal: Removal? = null, otherProblem: String? = null, more: Pair<String, () -> Unit>? = null,
    fields: @Composable ColumnScope.() -> Unit,
) {
    val scope = rememberCoroutineScope()
    val focus = LocalFocusManager.current
    var isBusy by remember { mutableStateOf(false) }
    var problem by rememberSaveable { mutableStateOf<String?>(null) }
    var isLeaving by rememberSaveable { mutableStateOf(false) }
    var isRemoving by rememberSaveable { mutableStateOf(false) }
    var isChecking by remember { mutableStateOf(false) }
    var removalText by rememberSaveable { mutableStateOf<String?>(null) }

    val scroll = rememberScrollState()

    fun run(failure: String, isSaid: (IOException) -> Boolean = { false }, what: suspend () -> Unit) {
        if (isBusy) return
        isBusy = true
        focus.clearFocus()
        problem = null
        scope.launch {
            try {
                what()
                onBack()
            } catch (error: IOException) {
                if (!isSaid(error)) problem = "$failure ${error.words}"
                // The first field can be out of sight too.
                else launch { scroll.animateScrollTo(0) }
            } finally {
                isBusy = false
            }
        }
    }

    val problems = listOfNotNull(problem, otherProblem)
    // They are at the top, which can be out of sight on a long form.
    LaunchedEffect(problems) { if (problems.isNotEmpty()) scroll.animateScrollTo(0) }
    // What is on its way goes on without this page, so there is nothing to lose.
    val asks = isChanged && !isBusy
    BackHandler(asks) { isLeaving = true }
    ClosablePage(title, onClose = { if (asks) isLeaving = true else onBack() }, actions = {
        TextButton({ if (isValid()) run(failure, isSaidByField, onSend) }, enabled = !isBusy && !isChecking) { Text(action) }
        if (removal != null || more != null) More(more, removal, enabled = !isBusy && !isChecking) {
            val textNow = removal?.textNow
            if (removal == null) Unit
            else if (textNow == null) isRemoving = true
            else {
                // Only a question is on its way, so leaving still asks about what was changed.
                isChecking = true
                problem = null
                scope.launch {
                    try {
                        removalText = textNow()
                        // Someone who asked to leave in the meantime is answering that.
                        isRemoving = !isLeaving
                    } catch (error: IOException) {
                        problem = "${removal.failure} ${error.words}"
                    } finally {
                        isChecking = false
                    }
                }
            }
        }
    }) { modifier ->
        Column(
            modifier.fillMaxSize().imePadding().verticalScroll(scroll).padding(horizontal = 16.dp, vertical = 8.dp)
                .wrapContentWidth(Alignment.Start).widthIn(max = FORM_WIDTH)
                // What is being sent is what was in the fields, so they take nothing more until it has an answer.
                .pointerInput(isBusy) {
                    if (isBusy) awaitPointerEventScope { while (true) awaitPointerEvent(PointerEventPass.Initial).changes.forEach { it.consume() } }
                },
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Above the fields, where a keyboard doesn't cover it.
            for (one in problems) Text(one, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = MaterialTheme.colorScheme.error)
            fields()
        }
    }
    if (isLeaving) Ask("Leave without saving?", "Your changes to these settings will be lost.", "Leave", "Keep editing", onClose = { isLeaving = false }, onBack)
    if (isRemoving && removal != null) Ask(removal.title, removalText ?: removal.text, removal.confirm, "Cancel", onClose = { isRemoving = false }) { run(removal.failure, what = removal.remove) }
}

@Composable
internal fun Ask(title: String, text: String, yes: String, no: String, onClose: () -> Unit, onYes: () -> Unit) = AlertDialog(
    onDismissRequest = onClose,
    title = { Text(title) },
    text = { Text(text) },
    confirmButton = { TextButton({ onClose(); onYes() }) { Text(yes, color = MaterialTheme.colorScheme.error) } },
    dismissButton = { TextButton(onClose) { Text(no) } },
)

@Composable
private fun More(more: Pair<String, () -> Unit>?, removal: Removal?, enabled: Boolean, onRemove: () -> Unit) = Box {
    var isOpen by remember { mutableStateOf(false) }
    IconButton({ isOpen = true }, enabled = enabled) { Icon(painterResource(R.drawable.ic_more), "More") }
    DropdownMenu(isOpen, { isOpen = false }) {
        if (more != null) DropdownMenuItem({ Text(more.first) }, { isOpen = false; more.second() })
        if (removal != null) DropdownMenuItem({ Text(removal.label) }, { isOpen = false; onRemove() }, enabled = removal.canRemove)
    }
}

/** Why something didn't work, in the server's words. A lost connection fails with words that are for programmers. */
internal val IOException.words get() = (this as? ServerError)?.message ?: "Can’t reach Signal K."
