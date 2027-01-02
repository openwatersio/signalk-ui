package io.openwaters.signalk.pages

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
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.autofill.ContentType
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.FORM_WIDTH
import io.openwaters.signalk.MainButton
import io.openwaters.signalk.Message
import io.openwaters.signalk.Row
import io.openwaters.signalk.core.BoatUser
import io.openwaters.signalk.core.Security
import io.openwaters.signalk.core.SettingsFile
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.SecurityIsTurningOff
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.disableSecurity
import io.openwaters.signalk.server.enableSecurity
import io.openwaters.signalk.server.security
import java.io.IOException
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject

private const val TITLE = "Security"

/** Whether people have to sign in to the boat, and what they may do before that. The web's page is src/pages/SecurityPage.tsx. */
@Composable
fun SecurityPage(session: Session, onClose: () -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    AdminsOnly(session, onClose)
    var answer by remember(session) { mutableStateOf<Answer<Security>?>(null) }
    var tries by remember { mutableIntStateOf(0) }
    /** Who enabled security here, which the server doesn't say. */
    var enabledAs by rememberSaveable(session.id) { mutableStateOf<String?>(null) }
    val isConnecting = state.url == null && state.connection == Connection.CONNECTING
    LaunchedEffect(session, state.url, isConnecting, state.access?.isOpen, tries) {
        if (isConnecting) return@LaunchedEffect
        answer = try {
            Answer.Known(session.security())
        } catch (error: IOException) {
            // What someone is reading or changing stays when the connection drops.
            answer as? Answer.Known ?: Answer.Failed(error.words)
        }
    }
    val shown = answer
    when (val security = (shown as? Answer.Known)?.value) {
        null -> ClosablePage(TITLE, onClose) { Unready(shown, "the security settings", onRetry = { answer = null; tries++ }, onEnable = {}, it) }
        is Security.Enabled -> {
            var isAsking by remember { mutableStateOf(false) }
            SettingsFormPage(session, SettingsFile.security, under = { isEnabled ->
                if (security.admin != null) item { DisableButton(isEnabled) { isAsking = true } }
            }, onRefused = { (it is SecurityIsTurningOff).also { isOff -> if (isOff) answer = Answer.Known(Security.TurningOff) } }, onClose = onClose)
            if (isAsking && security.admin != null) DisableDialog(
                onDisable = { password -> session.disableSecurity(security.admin!!, password) },
                onDisabled = { answer = Answer.Known(Security.TurningOff) }, onClose = { isAsking = false },
            )
        }
        is Security.Disabled -> EnablePage(
            security.hasBackup, onClose, onEnable = session::enableSecurity,
            reload = {
                try { answer = Answer.Known(session.security()) } catch (_: IOException) { /* The form stays. */ }
                (answer as? Answer.Known)?.value is Security.Disabled
            },
        ) { name ->
            enabledAs = name
            answer = Answer.Known(Security.TurningOn)
        }
        else -> ClosablePage(TITLE, onClose) { SecurityMessage(security, enabledAs, it) }
    }
}

/** @param enabledAs the admin that security was enabled with, when it was from here. */
@Composable
internal fun SecurityMessage(security: Security, enabledAs: String?, modifier: Modifier = Modifier) = when (security) {
    Security.TurningOn -> Message(
        "Security will be enabled when Signal K restarts",
        "Signal K can’t restart itself until security is enabled, so restart it the way you normally do. Then sign in${enabledAs?.let { " as $it" }.orEmpty()}.", modifier,
    )
    Security.Fixed -> Message("These settings are fixed", "Signal K was started with its admin set from outside, so security can’t be changed here.", modifier)
    else -> Unready(Answer.TurningOff, "the security settings", onRetry = {}, onEnable = {}, modifier)
}

@Composable
private fun DisableButton(isEnabled: Boolean, onClick: () -> Unit) = OutlinedButton(
    onClick, Modifier.padding(top = 24.dp).wrapContentWidth(Alignment.Start).widthIn(max = FORM_WIDTH).fillMaxWidth(), enabled = isEnabled,
    colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
) { Text("Disable security") }

/** @param onDisabled is also called when it turns out that someone else disabled it. */
@Composable
internal fun DisableDialog(onDisable: suspend (password: String) -> Unit, onDisabled: () -> Unit, onClose: () -> Unit) {
    val scope = rememberCoroutineScope()
    // Android writes what rememberTextFieldState keeps to its storage.
    val password = remember { TextFieldState() }
    var problem by remember { mutableStateOf<String?>(null) }
    var isBusy by remember { mutableStateOf(false) }
    fun disable() {
        if (isBusy) return
        isBusy = true
        problem = null
        scope.launch {
            try {
                onDisable(password.text.toString())
                onDisabled()
            } catch (_: SecurityIsTurningOff) {
                onDisabled()
            } catch (error: IOException) {
                problem = Security.whyNotDisabled(error.words)
            } finally {
                isBusy = false
            }
        }
    }
    AlertDialog(
        onDismissRequest = { if (!isBusy) onClose() },
        title = { Text("Disable security?") },
        text = { SecretField("Password", password, problem, ContentType.Password) { problem = null } },
        confirmButton = {
            val isReady = !isBusy && password.text.isNotEmpty()
            TextButton(::disable, enabled = isReady, colors = ButtonDefaults.textButtonColors(contentColor = MaterialTheme.colorScheme.error)) { Text("Disable") }
        },
        dismissButton = { TextButton(onClose, enabled = !isBusy) { Text("Cancel") } },
    )
}

/**
 * Someone who had security on turns it back on as one of its admins. Anyone else becomes the first.
 *
 * @param reload asks the server again, and says whether the form is still what there is to show.
 * @param onEnabled is handed the name to sign in with.
 */
@Composable
internal fun EnablePage(
    hasBackup: Boolean, onClose: () -> Unit, onEnable: suspend (JsonObject) -> Unit, reload: suspend () -> Boolean, onEnabled: (name: String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    var isStartingOver by rememberSaveable { mutableStateOf(false) }
    val isEarlier = hasBackup && !isStartingOver
    var problem by remember { mutableStateOf<String?>(null) }
    var isBusy by remember { mutableStateOf(false) }

    fun send(name: String, admin: JsonObject) {
        if (isBusy) return
        isBusy = true
        problem = null
        scope.launch {
            try {
                onEnable(admin)
                onEnabled(name)
            } catch (error: IOException) {
                // The reply can get lost after security was enabled, and trying again is then refused.
                if (reload()) problem = if (isEarlier) error.words else "Couldn’t enable security. ${error.words}"
            } finally {
                isBusy = false
            }
        }
    }

    ClosablePage(if (isEarlier) "Security is disabled" else TITLE, onClose) { modifier ->
        Column(
            modifier.fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp)
                .wrapContentWidth(Alignment.Start).widthIn(max = FORM_WIDTH),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // What someone typed in one doesn't belong in the other.
            key(isEarlier) { if (isEarlier) EarlierAdmin(problem, isBusy, ::send) else FirstAdmin(problem, isBusy, ::send) }
            if (hasBackup) TextButton({ problem = null; isStartingOver = !isStartingOver }, Modifier.align(Alignment.CenterHorizontally), enabled = !isBusy) {
                Text(if (isStartingOver) "Use an earlier admin" else "Start over with a new admin")
            }
        }
    }
}

@Composable
private fun EarlierAdmin(problem: String?, isBusy: Boolean, send: (name: String, admin: JsonObject) -> Unit) {
    var name by rememberSaveable { mutableStateOf("") }
    val password = remember { TextFieldState() }
    NameField(name, null, ContentType.Username) { name = it }
    SecretField("Password", password, holds = ContentType.Password)
    Problem(problem)
    MainButton(
        "Enable security", { send(name.trim(), Security.earlierAdmin(name.trim(), password.text.toString())) }, isBusy,
        enabled = !isBusy && name.isNotBlank() && password.text.isNotEmpty(),
    )
}

@Composable
private fun FirstAdmin(problem: String?, isBusy: Boolean, send: (name: String, admin: JsonObject) -> Unit) {
    var name by rememberSaveable { mutableStateOf("") }
    val password = remember { TextFieldState() }
    var letsAnyoneRead by rememberSaveable { mutableStateOf(true) }
    var nameProblem by rememberSaveable { mutableStateOf<String?>(null) }
    var passwordProblem by rememberSaveable { mutableStateOf<String?>(null) }
    Text("Security is disabled", style = MaterialTheme.typography.titleMedium)
    Text(
        "Anyone on the boat’s network can change settings, install plugins and control equipment. Enable it to have people sign in. You’ll be the first admin.",
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
    NameField(name, nameProblem, ContentType.NewUsername) { name = it; nameProblem = null }
    SecretField("Password", password, passwordProblem) { passwordProblem = null }
    Row(
        "Allow anyone to view data", onClick = { if (!isBusy) letsAnyoneRead = !letsAnyoneRead }, line = { Text("Without signing in. They can’t change anything.") },
        end = { Switch(letsAnyoneRead, onCheckedChange = null, enabled = !isBusy) }, isOn = letsAnyoneRead,
    )
    Problem(problem)
    MainButton("Enable security", {
        nameProblem = BoatUser.problemWithName(name.trim())
        passwordProblem = BoatUser.problemWithPassword(password.text.toString())
        if (nameProblem == null && passwordProblem == null) send(name.trim(), Security.firstAdmin(name.trim(), password.text.toString(), letsAnyoneRead))
    }, isBusy)
}

@Composable
private fun NameField(name: String, problem: String?, holds: ContentType, onChange: (String) -> Unit) = WordsField(
    "Username", name, onChange, problem, KeyboardOptions(KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Next), holds,
)

@Composable
private fun Problem(words: String?) {
    if (words != null) Text(words, Modifier.semantics { liveRegion = LiveRegionMode.Polite }, color = MaterialTheme.colorScheme.error)
}
