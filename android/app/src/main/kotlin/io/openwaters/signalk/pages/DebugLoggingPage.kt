package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.clearText
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SearchBarDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.referentialEqualityPolicy
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.R
import io.openwaters.signalk.core.ServerLogging
import io.openwaters.signalk.group
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.debugParts
import io.openwaters.signalk.server.rememberDebug
import io.openwaters.signalk.server.setDebug
import io.openwaters.signalk.single
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import java.io.IOException

/**
 * Which parts of Signal K log more, as the server said last or as someone just changed it. A change shows at once: the server's
 * answer to it comes on another connection, and the next change sends the whole list.
 */
internal class DebugSettings(private val scope: CoroutineScope, private val onRemember: suspend (Boolean) -> Unit, private val onSet: suspend (JsonElement) -> Unit) {
    /** Missing until the server has said it, and nothing can be changed before that. What the server says counts as new even if it is the same. */
    var now by mutableStateOf<ServerLogging.Debug?>(null, referentialEqualityPolicy())
        private set
    private var isChanging by mutableStateOf(false)
    val canChange get() = now != null && !isChanging
    val failure = Failure()

    /** @param debug what the server says, or null once it is no longer listened to. */
    fun hear(debug: ServerLogging.Debug?) {
        now = debug
    }

    fun remember(remembers: Boolean) = change({ it.copy(isRemembered = remembers) }) { onRemember(remembers) }
    fun set(part: String, isEnabled: Boolean) = change({ it.setting(part, isEnabled) }) { onSet(it.body(part, isEnabled)) }

    private fun change(to: (ServerLogging.Debug) -> ServerLogging.Debug, send: suspend (before: ServerLogging.Debug) -> Unit) {
        val before = now ?: return
        if (isChanging) return
        val next = to(before)
        now = next
        isChanging = true
        scope.launch {
            // Anything the server has said since is newer than what was here before.
            if (!failure.whenFailing("Couldn’t change it") { send(before) } && now === next) now = before
            isChanging = false
        }
    }
}

/** Which parts of Signal K log more. */
@Composable
fun DebugLoggingPage(session: Session, onBack: () -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    AdminsOnly(session, onBack)
    val scope = rememberCoroutineScope()
    val settings = remember(session) { DebugSettings(scope, session::rememberDebug, session::setDebug) }
    var parts by remember(session) { mutableStateOf<Answer<List<String>>?>(null) }
    var tries by remember { mutableIntStateOf(0) }
    val isConnecting = state.url == null && state.connection == Connection.CONNECTING
    HearServerLog(session, lines = false, onEnd = { settings.hear(null) }) { if (it is ServerLogging.Event.Debugging) settings.hear(it.debug) }
    LaunchedEffect(session, state.url, isConnecting, tries) {
        if (isConnecting || parts is Answer.Known) return@LaunchedEffect
        parts = try {
            Answer.Known(session.debugParts())
        } catch (error: IOException) {
            Answer.Failed(error.words)
        }
    }
    DebugLoggingList(settings, parts, onRetry = { parts = null; tries++ }, onBack)
}

@Composable
internal fun DebugLoggingList(settings: DebugSettings, parts: Answer<List<String>>?, onRetry: () -> Unit, onBack: () -> Unit) {
    val search = rememberTextFieldState()
    val known = settings.now ?: ServerLogging.Debug()
    val found = if (parts is Answer.Known) remember(known, parts, search.text) { known.parts(parts.value, search.text.toString()) } else emptyList()
    ListPage("Debug logging", onBack) {
        // Someone searching is looking for a part.
        if (search.text.isEmpty()) single {
            SwitchRow("Keep logging after a restart", known.isRemembered, enabled = settings.canChange, onChange = settings::remember)
        }
        // The key keeps the field, and the keyboard with it, when the switch above it goes. No part has a number for its key.
        item(key = 0) { Search(search) }
        // A message fills and scrolls the page it is on, and this page scrolls by itself.
        if (parts !is Answer.Known) item { Unready(parts, "the parts of Signal K", onRetry, onEnable = {}, Modifier.height(IntrinsicSize.Min)) }
        group(found, key = { it }) { part, index ->
            SwitchRow(part, part in known.enabled, index, found.size, enabled = settings.canChange, font = FontFamily.Monospace) { settings.set(part, it) }
        }
    }
    settings.failure.Dialog()
}

/** A search bar that stays in its place, where Material's own opens into results over the page. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Search(search: TextFieldState) {
    val focus = LocalFocusManager.current
    val container = MaterialTheme.colorScheme.surfaceContainerHigh
    TextField(
        search, Modifier.fillMaxWidth().padding(top = 16.dp).semantics { contentDescription = "Search" },
        placeholder = { Text("Search") },
        leadingIcon = { Icon(painterResource(R.drawable.ic_search), contentDescription = null) },
        trailingIcon = if (search.text.isEmpty()) null else {
            { IconButton({ search.clearText() }) { Icon(painterResource(R.drawable.ic_close), "Clear") } }
        },
        keyboardOptions = KeyboardOptions(KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Search), onKeyboardAction = { focus.clearFocus() },
        lineLimits = TextFieldLineLimits.SingleLine, shape = SearchBarDefaults.inputFieldShape,
        colors = TextFieldDefaults.colors(
            focusedContainerColor = container, unfocusedContainerColor = container, focusedIndicatorColor = Color.Transparent, unfocusedIndicatorColor = Color.Transparent,
        ),
    )
}
