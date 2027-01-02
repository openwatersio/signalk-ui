package io.openwaters.signalk.pages

import android.os.Build
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextObfuscationMode
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentType
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.FORM_WIDTH
import io.openwaters.signalk.Page
import io.openwaters.signalk.R
import io.openwaters.signalk.server.Session
import kotlinx.coroutines.launch
import java.io.IOException

/**
 * Signing in to a boat with a password.
 *
 * @param onBack leaves without signing in, and once someone has.
 */
@Composable
fun SignInPage(session: Session, onBack: () -> Unit) {
    val saved by session.saved.collectAsStateWithLifecycle()
    val state by session.state.collectAsStateWithLifecycle()
    val isIn = saved.tokenFor(state.url) != null
    LaunchedEffect(isIn) { if (isIn) onBack() }
    Page({ Text("Sign in to ${saved.name}") }, onBack) { inside ->
        SignInForm(session, Modifier.padding(inside))
    }
}

@Composable
private fun SignInForm(session: Session, modifier: Modifier) {
    val state by session.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var user by rememberSaveable { mutableStateOf("") }
    // Android takes what rememberTextFieldState keeps out of the app when it puts the app away, to bring the page back with.
    val password = remember { TextFieldState() }
    var isShown by remember { mutableStateOf(false) }
    var isBusy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    fun run(what: suspend () -> Unit) {
        if (isBusy) return
        isBusy = true
        error = null
        scope.launch {
            try {
                what()
            } catch (refusal: IOException) {
                error = refusal.message
            } finally {
                isBusy = false
            }
        }
    }
    val canSend = !isBusy && user.isNotBlank() && password.text.isNotEmpty() && state.url != null
    val url = state.url
    val signIn = { if (canSend && url != null) run { session.signIn(url, user.trim(), password.text.toString()) } }
    Column(
        modifier.fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp)
            .wrapContentWidth(Alignment.Start).widthIn(max = FORM_WIDTH),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        OutlinedTextField(
            user, { user = it }, Modifier.fillMaxWidth().semantics { contentType = ContentType.Username },
            label = { Text("User name") }, singleLine = true,
            keyboardOptions = KeyboardOptions(KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Next),
        )
        OutlinedSecureTextField(
            password, Modifier.fillMaxWidth().semantics { contentType = ContentType.Password }.readAsDots(password, isShown),
            label = { Text("Password") }, isError = error != null,
            supportingText = { Text(error ?: listOfNotNull(url?.toUri()?.host?.let { "Your password goes to $it." }, state.singleSignOn?.let { "This app can’t use $it yet." }).joinToString(" ")) },
            textObfuscationMode = if (isShown) TextObfuscationMode.Visible else TextObfuscationMode.RevealLastTyped,
            trailingIcon = {
                IconButton({ isShown = !isShown }) {
                    Icon(painterResource(if (isShown) R.drawable.ic_hide else R.drawable.ic_show), if (isShown) "Hide password" else "Show password")
                }
            },
            keyboardOptions = KeyboardOptions(autoCorrectEnabled = false, keyboardType = KeyboardType.Password, imeAction = ImeAction.Go),
            onKeyboardAction = { signIn() },
        )
        Button(signIn, Modifier.fillMaxWidth(), enabled = canSend) { Text("Sign in") }
    }
}
