package io.openwaters.signalk.pages

import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.FORM_WIDTH
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.deviceName
import io.openwaters.signalk.server.Refusal
import io.openwaters.signalk.server.Session
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeoutOrNull
import java.io.IOException
import java.util.UUID
import kotlin.time.Duration.Companion.seconds

/** What brought someone to the ways into a boat. */
enum class Joining {
    /** They just added it, so only looking is one of the choices. */
    ADDED,
    /** They asked for access, so the request goes out at once. */
    ASKED,
    /** They want to see how the request stands, or the boat shows nothing yet. */
    CLOSED,
}

/**
 * Asks how to go on with a boat: request access, sign in, or only look. Also where someone waits for an admin.
 *
 * @param onDone leaves the page. Null where it stands in for the boat's own pages.
 */
@Composable
fun JoinPage(session: Session, joining: Joining, onDone: (() -> Unit)?) {
    var isDone by remember { mutableStateOf(false) }
    // More than one thing here can notice that someone is in, and only the first may leave.
    val onDone = onDone?.let { leave -> { if (!isDone) { isDone = true; leave() } } }
    val saved by session.saved.collectAsStateWithLifecycle()
    val state by session.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var isSigningIn by rememberSaveable { mutableStateOf(false) }
    var hasAnswered by rememberSaveable { mutableStateOf(joining != Joining.ADDED) }
    var hasAsked by rememberSaveable { mutableStateOf(joining != Joining.ASKED) }
    var error by remember { mutableStateOf<String?>(null) }
    fun ask() {
        error = null
        scope.launch {
            try {
                // Two phones can be the same model, so a code tells an admin which one is asking.
                session.askForAccess("Signal K on ${Build.MODEL} (${UUID.randomUUID().toString().take(4).uppercase()})")
            } catch (refusal: IOException) {
                error = refusal.message
            }
        }
    }
    LaunchedEffect(Unit) {
        if (!hasAnswered) {
            // One that can't be used yet has nothing to ask here, and its own pages say why.
            val answer = withTimeoutOrNull(ANSWER_LIMIT) {
                session.state.first { it.trouble != null || it.access != null }
            }
            if (answer?.access == null) onDone?.invoke() else hasAnswered = true
        }
        if (!hasAsked) {
            hasAsked = true
            if (saved.request == null) ask()
        }
    }
    val needsNothing = saved.request == null && (saved.tokenFor(state.url) != null || state.access?.canSignIn == false)
    LaunchedEffect(needsNothing) { if (needsNothing) onDone?.invoke() }
    if (isSigningIn) {
        BackHandler { isSigningIn = false }
        return SignInPage(session, onBack = { isSigningIn = false })
    }
    // Someone who has read how the request ended doesn't need its row in Notifications any more.
    val leave = onDone?.let { { if (joining != Joining.ADDED) session.forgetRefusal(); it() } }
    BackHandler(leave != null) { leave?.invoke() }
    val canLook = joining == Joining.ADDED && state.access?.canRead == true
    val request = saved.request
    Page({ Text(saved.name) }, leave) { inside ->
        val modifier = Modifier.padding(inside)
        if (!hasAnswered || needsNothing) Loading(modifier)
        else if (request != null) Message(
            "Waiting for an admin",
            "An admin can approve “${request.description}” under Notifications in Signal K. If you stop waiting, they may still see it there.", modifier,
        ) {
            CircularProgressIndicator(Modifier.padding(8.dp))
            if (canLook && onDone != null) Button(onDone) { Text("Continue while you wait") }
            TextButton(session::stopWaiting) { Text("Stop waiting", color = MaterialTheme.colorScheme.error) }
        } else Column(
            modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp)
                .wrapContentWidth(Alignment.Start).widthIn(max = FORM_WIDTH),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            val canAsk = state.access?.canAsk == true
            Text("How do you want to continue?", Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge)
            (error ?: state.refusal?.text)?.let { Text(it, color = MaterialTheme.colorScheme.error) }
            val wide = Modifier.fillMaxWidth().padding(top = 16.dp)
            if (canAsk) {
                Button(::ask, wide, enabled = !state.isAsking) { Text("Request access") }
                Explanation("An admin approves this ${LocalConfiguration.current.deviceName} in Signal K. You don’t need a password.")
            }
            val signIn = { isSigningIn = true }
            if (canAsk) FilledTonalButton(signIn, wide) { Text(WITH_PASSWORD) } else Button(signIn, wide) { Text(WITH_PASSWORD) }
            state.singleSignOn?.let { Explanation("This app can’t use $it yet.") }
            if (canLook && onDone != null) {
                FilledTonalButton({ session.forgetRefusal(); onDone() }, wide) { Text("Continue without signing in") }
                Explanation("You can see what the boat shows everyone, and can’t change anything. Account has the other choices later.")
            }
        }
    }
}

/** How a request ended, in words. */
val Refusal.text get() = when (this) {
    Refusal.DENIED -> "An admin denied the request."
    Refusal.LOST -> "Signal K no longer has the request."
}

const val WITH_PASSWORD = "Sign in with a password"
private val ANSWER_LIMIT = 30.seconds

@Composable
private fun Explanation(text: String) =
    Text(text, color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
