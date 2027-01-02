package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Checkbox
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import io.openwaters.signalk.BackButton
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.R
import io.openwaters.signalk.Screen
import io.openwaters.signalk.core.ServerLogging
import io.openwaters.signalk.covered
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.clearServerLog
import io.openwaters.signalk.server.logRequests
import io.openwaters.signalk.server.logsRequests
import io.openwaters.signalk.server.serverLogging
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import java.io.IOException
import kotlin.time.Duration.Companion.seconds

/**
 * The lines a page has heard.
 *
 * @param count how many there have been, with those that are no longer kept, so each line has a number that stays.
 */
internal data class HeardLines(val lines: List<ServerLogging.Line> = emptyList(), val count: Int = 0) {
    operator fun plus(line: ServerLogging.Line) = HeardLines(ServerLogging.adding(line, lines), count + 1)
}

/** What Signal K logs, as it happens. */
@Composable
fun ServerLogPage(session: Session, onBack: () -> Unit, onOpen: (Screen) -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    AdminsOnly(session, onBack)
    var heard by remember(session) { mutableStateOf<HeardLines?>(null) }
    var debug by remember(session) { mutableStateOf<ServerLogging.Debug?>(null) }
    var logsRequests by remember(session) { mutableStateOf<Boolean?>(null) }
    HearServerLog(session, lines = true, onEnd = { debug = null }) {
        when (it) {
            is ServerLogging.Event.Logged -> heard = (heard ?: HeardLines()) + it.line
            ServerLogging.Event.Cleared -> heard = HeardLines()
            is ServerLogging.Event.Debugging -> debug = it.debug
        }
    }
    LaunchedEffect(session, state.url) {
        if (state.url != null) try {
            logsRequests = session.logsRequests()
        } catch (_: IOException) {
            // The log shows without it, and it can't be changed until it is known.
        }
    }
    ServerLogLines(
        heard, debug, logsRequests, onBack, onDebug = { onOpen(Screen.DebugLogging) },
        onLogRequests = { session.logRequests(it); logsRequests = it }, onClear = session::clearServerLog,
    )
}

/**
 * Listens while the page is in sight, and again once the boat is back. The alerts can keep the boat connected long after that.
 *
 * @param onEnd is told each time it stops listening. What it heard of the settings can be out of date from then on.
 */
@Composable
internal fun HearServerLog(session: Session, lines: Boolean, onEnd: () -> Unit, onEvent: (ServerLogging.Event) -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    val hear by rememberUpdatedState(onEvent)
    val end by rememberUpdatedState(onEnd)
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(session, state.url) {
        if (state.url != null) lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                try {
                    session.serverLogging(lines).collect { hear(it) }
                } catch (_: IOException) {
                    // The boat's own connection says whether Signal K is there.
                } finally {
                    end()
                }
                delay(2.seconds)
            }
        }
    }
}

/**
 * @param heard missing until the server is listened to.
 * @param debug missing until the server has said it.
 * @param logsRequests whether each request is logged, or null when that isn't known.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun ServerLogLines(
    heard: HeardLines?, debug: ServerLogging.Debug?, logsRequests: Boolean?, onBack: () -> Unit, onDebug: () -> Unit,
    onLogRequests: suspend (Boolean) -> Unit, onClear: suspend () -> Unit,
) {
    val failure = remember { Failure() }
    Scaffold(
        // A large title would take the room of several lines for as long as the newest is followed.
        topBar = { TopAppBar({ Text("Server log") }, navigationIcon = { BackButton(onBack) }, actions = { More(debug, logsRequests, failure, onDebug, onLogRequests, onClear) }) },
        contentWindowInsets = covered,
    ) { inside ->
        when {
            heard == null -> Loading(Modifier.padding(inside))
            heard.lines.isEmpty() -> NothingLogged(Modifier.padding(inside))
            else -> Lines(heard, inside)
        }
    }
    failure.Dialog()
}

/** Waits a moment before it shows, since the lines the server still has come right after the page opens. */
@Composable
private fun NothingLogged(modifier: Modifier) {
    val isQuiet by produceState(false) {
        delay(0.4.seconds)
        value = true
    }
    if (isQuiet) Message("Nothing logged lately", "New messages appear here as they happen.", modifier)
}

/** Follows the newest line, unless someone has scrolled up to read. */
@Composable
private fun Lines(heard: HeardLines, inside: PaddingValues) {
    val (lines, count) = heard
    val list = rememberLazyListState()
    val direction = LocalLayoutDirection.current
    // The list is laid out from the bottom, so the newest line is its start. It keeps its place by a line's number, and would stay where it was.
    SideEffect { if (!list.canScrollBackward && !list.isScrollInProgress) list.requestScrollToItem(0) }
    SelectionContainer {
        LazyColumn(
            Modifier.fillMaxSize(), list, reverseLayout = true,
            contentPadding = PaddingValues(
                start = inside.calculateStartPadding(direction) + 16.dp, end = inside.calculateEndPadding(direction) + 16.dp,
                top = inside.calculateTopPadding() + 8.dp, bottom = inside.calculateBottomPadding() + 16.dp,
            ),
            verticalArrangement = Arrangement.spacedBy(4.dp, Alignment.Top),
        ) { items(lines.size, key = { count - it }) { LogLine(lines[lines.lastIndex - it]) } }
    }
}

@Composable
private fun LogLine(line: ServerLogging.Line) {
    val timeColor = MaterialTheme.colorScheme.onSurfaceVariant
    Text(
        buildAnnotatedString {
            if (line.time.isNotEmpty()) withStyle(SpanStyle(color = timeColor)) { append("${line.time}  ") }
            append(line.text)
        },
        Modifier.fillMaxWidth(), color = if (line.isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface,
        style = MaterialTheme.typography.bodySmall, fontFamily = FontFamily.Monospace,
    )
}

@Composable
private fun More(
    debug: ServerLogging.Debug?, logsRequests: Boolean?, failure: Failure, onDebug: () -> Unit, onLogRequests: suspend (Boolean) -> Unit, onClear: suspend () -> Unit,
) = Box {
    val scope = rememberCoroutineScope()
    var isOpen by remember { mutableStateOf(false) }
    /** What it is being changed to, until that is done. */
    var saving by remember { mutableStateOf<Boolean?>(null) }
    val isLogging = saving ?: logsRequests ?: true
    val canChange = logsRequests != null && saving == null
    IconButton({ isOpen = true }) { Icon(painterResource(R.drawable.ic_more), "More") }
    DropdownMenu(isOpen, { isOpen = false }) {
        DropdownMenuItem({ TwoLines("Debug logging", (debug ?: ServerLogging.Debug()).line) }, { isOpen = false; onDebug() })
        DropdownMenuItem(
            { TwoLines("Log each request", "From every page and app") },
            {
                isOpen = false
                saving = !isLogging
                scope.launch {
                    failure.whenFailing("Couldn’t change it") { onLogRequests(!isLogging) }
                    saving = null
                }
            },
            Modifier.semantics { role = Role.Checkbox; toggleableState = ToggleableState(isLogging) },
            trailingIcon = { Checkbox(isLogging, onCheckedChange = null, enabled = canChange) },
            enabled = canChange,
        )
        DropdownMenuItem(
            { Text("Clear the log") }, { isOpen = false; scope.launch { failure.whenFailing(null, onClear) } },
            trailingIcon = { Icon(painterResource(R.drawable.ic_delete), contentDescription = null) },
        )
    }
}

@Composable
private fun TwoLines(title: String, line: String) = Column(Modifier.padding(vertical = 8.dp)) {
    Text(title)
    Text(line, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodySmall)
}
