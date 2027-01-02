package io.openwaters.signalk.pages

import android.os.Build
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.CenteredPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.MainButton
import io.openwaters.signalk.Page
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
 * The ways into a boat: request access, sign in, or only look. Also where someone waits for an admin.
 *
 * @param onDone goes on to the boat. Null where it stands in for the boat's own pages.
 * @param onBack goes back to choosing a boat, for one that was just added.
 */
@Composable
fun JoinPage(session: Session, joining: Joining, onDone: (() -> Unit)?, onBack: (() -> Unit)? = null) {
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
                session.askForAccess("${Build.MODEL} ${UUID.randomUUID().toString().take(4).uppercase()}")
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
        if (!hasAsked && session.state.value.access?.needsFirstAdmin != true) {
            hasAsked = true
            if (saved.request == null) ask()
        }
    }
    val needsNothing = saved.request == null && (saved.tokenFor(state.url) != null || state.access?.canSignIn == false)
    LaunchedEffect(needsNothing) { if (needsNothing) onDone?.invoke() }
    // Someone who has read how the request ended doesn't need its row in Notifications any more.
    val leave = onDone?.let { { if (joining != Joining.ADDED) session.forgetRefusal(); it() } }
    val isFirst = state.access?.needsFirstAdmin == true
    // Making the first admin can fail and leave one all the same. The page then goes on as the one to sign in, with what went wrong.
    LaunchedEffect(isFirst) { if (isFirst) isSigningIn = true }
    // An earlier request can still be taken back where someone opens it.
    val isRequest = joining == Joining.CLOSED && onDone != null && saved.request != null
    if (hasAnswered && !needsNothing && !isRequest && (isSigningIn || isFirst)) {
        val out = if (isFirst) onBack ?: leave else { { isSigningIn = false } }
        BackHandler(out != null) { out?.invoke() }
        val look = onDone?.takeIf { isFirst && joining == Joining.ADDED && state.access?.canRead == true }
        return SignInPage(session, out, onIn = { isSigningIn = false }, onLook = look)
    }
    val request = saved.request
    // Whoever just asked goes back to choose another way in, and whoever came to look at the request only leaves.
    val back = if (request != null && joining != Joining.CLOSED) session::stopWaiting else onBack ?: leave
    BackHandler(back != null) { back?.invoke() }
    val canRead = state.access?.canRead == true
    if (!hasAnswered || needsNothing) Page({ Text("Connect to ${saved.name}") }, back) { Loading(Modifier.padding(it)) }
    else if (request != null) CenteredPage("Waiting for approval", "Open Signal K on ${saved.name} and approve", back) {
        Text(request.description, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
        Spacer(Modifier.height(24.dp))
        if (canRead && leave != null) MainButton("Continue while you wait", leave)
        if (joining == Joining.CLOSED) TextButton(session::stopWaiting) { Text("Cancel request") }
    } else CenteredPage("Connect to ${saved.name}", onBack = back) {
        (error ?: state.refusal?.text)?.let { Text(it, Modifier.padding(bottom = 16.dp), color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center) }
        if (state.access?.canAsk == true) {
            MainButton("Request access", ::ask, isBusy = state.isAsking)
            Spacer(Modifier.height(8.dp))
        }
        MainButton(WITH_PASSWORD, { isSigningIn = true })
        if (joining == Joining.ADDED && canRead && onDone != null) TextButton({ session.forgetRefusal(); onDone() }) { Text("Continue without signing in") }
    }
}

/** How a request ended, in words. */
val Refusal.text get() = when (this) {
    Refusal.DENIED -> "An admin denied the request."
    Refusal.LOST -> "Signal K no longer has the request."
}

const val WITH_PASSWORD = "Sign in with a password"
private val ANSWER_LIMIT = 30.seconds
