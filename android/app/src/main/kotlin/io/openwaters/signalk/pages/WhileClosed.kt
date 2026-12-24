package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.Trouble

/** Shows a page once the boat lets this device see it. Until then the page says what to do about it. */
@Composable
fun WhileClosed(session: Session, title: @Composable () -> Unit, content: @Composable () -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    when (val trouble = state.trouble) {
        null -> if (state.connection == Connection.LOCKED) JoinPage(session, Joining.CLOSED, onDone = null) else content()
        else -> Page(title) { TroubleMessage(session, trouble, Modifier.padding(it)) }
    }
}

@Composable
private fun TroubleMessage(session: Session, trouble: Trouble, modifier: Modifier) {
    val saved by session.saved.collectAsStateWithLifecycle()
    when (trouble) {
        Trouble.AnotherBoat -> Message("This isn’t ${saved.name}", ANOTHER_BOAT, modifier)
        is Trouble.Certificate -> Message(
            if (trouble.isChanged) "The certificate changed" else "Is this your boat?",
            if (trouble.isChanged) CHANGED_CERTIFICATE else NEW_CERTIFICATE,
            modifier,
        ) { Button({ session.trust(trouble) }) { Text("Trust it") } }
    }
}

const val ANOTHER_BOAT = "Another boat answered at this address, so your sign-in wasn’t sent."
const val NEW_CERTIFICATE = "This server made its own certificate, so nobody else vouches for it. If you trust this network, the app remembers " +
    "the certificate and refuses any other."
const val CHANGED_CERTIFICATE = "It may have been renewed, or this may be another server. Your sign-in wasn’t sent, " +
    "and if you trust this one you sign in to it again."
