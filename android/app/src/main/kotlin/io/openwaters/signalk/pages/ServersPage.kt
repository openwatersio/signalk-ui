package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Box
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.painterResource
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewFeature
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.group
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.server.Session

/** The boats this device knows, to add, rename and remove. */
@Composable
fun ServersPage(servers: Servers, onBack: () -> Unit, onAdd: () -> Unit, onOpen: (Session) -> Unit) {
    val all by servers.all.collectAsStateWithLifecycle()
    var renaming by remember { mutableStateOf<Session?>(null) }
    var removing by remember { mutableStateOf<Session?>(null) }
    ListPage("Servers", onBack, floatingButton = {
        ExtendedFloatingActionButton(
            // A screen reader is told the icon's words, and never the label's.
            { Text("Add a server") }, { Icon(painterResource(R.drawable.ic_add), contentDescription = "Add a server") }, onAdd,
        )
    }) {
        group(all, key = { it.id }) { session, index ->
            val saved by session.saved.collectAsStateWithLifecycle()
            Row(
                saved.name, index, all.size, { onOpen(session) }, R.drawable.ic_design, line = { ServerStatus(session) },
                end = { More(saved.name, onRename = { renaming = session }, onRemove = { removing = session }) },
            )
        }
    }
    renaming?.let { session -> Rename(session) { renaming = null } }
    removing?.let { session ->
        val saved by session.saved.collectAsStateWithLifecycle()
        AlertDialog(
            onDismissRequest = { removing = null },
            title = { Text("Remove ${saved.name}?") },
            text = { Text("This device forgets its address and your sign-in. Nothing changes on the boat.") },
            confirmButton = {
                TextButton({
                    removing = null
                    servers.remove(session)
                    forgetWebApps(session)
                }) { Text("Remove", color = MaterialTheme.colorScheme.error) }
            },
            dismissButton = { TextButton({ removing = null }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun More(name: String, onRename: () -> Unit, onRemove: () -> Unit) = Box {
    var isOpen by remember { mutableStateOf(false) }
    IconButton({ isOpen = true }) { Icon(painterResource(R.drawable.ic_more), "More for $name") }
    DropdownMenu(isOpen, { isOpen = false }) {
        DropdownMenuItem({ Text("Rename") }, { isOpen = false; onRename() })
        DropdownMenuItem({ Text("Remove") }, { isOpen = false; onRemove() })
    }
}

@Composable
private fun Rename(session: Session, onClose: () -> Unit) {
    var name by remember { mutableStateOf(session.saved.value.name) }
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text("Rename") },
        text = {
            OutlinedTextField(
                name, { name = it }, label = { Text("Name") }, singleLine = true,
                supportingText = { Text("Only on this device. Leave it empty for the boat’s own name.") },
            )
        },
        confirmButton = { TextButton({ session.rename(name); onClose() }) { Text("Save") } },
        dismissButton = { TextButton(onClose) { Text("Cancel") } },
    )
}

private fun forgetWebApps(session: Session) {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) return
    val store = ProfileStore.getInstance()
    val profile = store.getProfile(session.id) ?: return
    profile.cookieManager.removeAllCookies(null)
    profile.webStorage.deleteAllData()
    try {
        store.deleteProfile(session.id)
    } catch (_: IllegalStateException) {
        // One used since the app started can't be deleted until it starts again, but it is empty now.
    }
}
