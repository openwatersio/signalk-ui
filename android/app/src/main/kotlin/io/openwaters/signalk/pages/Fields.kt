package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.TextObfuscationMode
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.editableText
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import io.openwaters.signalk.R
import kotlinx.coroutines.flow.drop

// The fields of a form. Each has its problem under it, in place of its hint.

/** @param hint what it is for, where the label doesn't say. */
@Composable
internal fun WordsField(
    label: String, value: String, onChange: (String) -> Unit, problem: String? = null, keyboard: KeyboardOptions = KeyboardOptions(imeAction = ImeAction.Next), holds: ContentType? = null,
    hint: String? = null,
) = OutlinedTextField(
    value, onChange, Modifier.fillMaxWidth().then(if (holds == null) Modifier else Modifier.semantics { contentType = holds }),
    label = { Text(label) }, singleLine = true, isError = problem != null, supportingText = under(problem, hint), keyboardOptions = keyboard,
)

/**
 * Compose hands a secret field's text itself to screen readers and other accessibility services, where Android's own
 * fields hand dots. Text someone chose to show is read as it is.
 *
 * A password manager hears of what is typed from the field's input text, which this leaves alone.
 */
internal fun Modifier.readAsDots(typed: TextFieldState, isShown: Boolean) =
    // One dot for each character, as on the screen, and not two for one that takes two chars.
    if (isShown) this else semantics { editableText = AnnotatedString("•".repeat(typed.text.toString().let { it.codePointCount(0, it.length) })) }

/** @param onEdit hears of every change, also one a password manager makes. */
@Composable
internal fun SecretField(label: String, value: TextFieldState, problem: String? = null, holds: ContentType = ContentType.NewPassword, onEdit: () -> Unit = {}) {
    var isShown by remember { mutableStateOf(false) }
    val edited by rememberUpdatedState(onEdit)
    LaunchedEffect(value) { snapshotFlow { value.text.toString() }.drop(1).collect { edited() } }
    OutlinedSecureTextField(
        value, Modifier.fillMaxWidth().semantics { contentType = holds }.readAsDots(value, isShown),
        label = { Text(label) }, isError = problem != null, supportingText = under(problem),
        textObfuscationMode = if (isShown) TextObfuscationMode.Visible else TextObfuscationMode.RevealLastTyped,
        trailingIcon = {
            IconButton({ isShown = !isShown }) {
                Icon(painterResource(if (isShown) R.drawable.ic_hide else R.drawable.ic_show), if (isShown) "Hide password" else "Show password")
            }
        },
        keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, keyboardType = KeyboardType.Password, imeAction = ImeAction.Done),
    )
}

/** @param hint what the chosen one means, or why nothing else can be chosen. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun <T> ChoiceField(
    label: String, chosen: T, all: List<T>, wordsFor: (T) -> String, hint: String? = null, problem: String? = null, enabled: Boolean = true, onChoose: (T) -> Unit,
) {
    var isOpen by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(isOpen, { isOpen = it && enabled }) {
        OutlinedTextField(
            wordsFor(chosen), {}, Modifier.fillMaxWidth().menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable, enabled), enabled = enabled, readOnly = true, singleLine = true,
            label = { Text(label) }, isError = problem != null, supportingText = under(problem, hint), trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(isOpen) },
            // The reason a field is disabled is there to be read, so it isn't faint like the rest.
            colors = OutlinedTextFieldDefaults.colors(disabledSupportingTextColor = MaterialTheme.colorScheme.onSurfaceVariant),
        )
        DropdownMenu(isOpen, { isOpen = false }, Modifier.exposedDropdownSize()) {
            for (one in all) DropdownMenuItem({ Text(wordsFor(one)) }, { onChoose(one); isOpen = false })
        }
    }
}

/** A problem can come from the boat a while after a form was sent, so a screen reader says it. */
private fun under(problem: String?, hint: String? = null): (@Composable () -> Unit)? = when {
    problem != null -> { { Text(problem, Modifier.semantics { liveRegion = LiveRegionMode.Polite }) } }
    hint != null -> { { Text(hint) } }
    else -> null
}
