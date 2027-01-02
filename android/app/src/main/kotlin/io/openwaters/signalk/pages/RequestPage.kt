package io.openwaters.signalk.pages

import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.CenteredPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.MainButton
import io.openwaters.signalk.Message
import io.openwaters.signalk.Page
import io.openwaters.signalk.R
import io.openwaters.signalk.core.AccessRequest
import io.openwaters.signalk.core.Expiration
import io.openwaters.signalk.core.Permission
import io.openwaters.signalk.server.ServerError
import io.openwaters.signalk.server.Session
import java.io.IOException
import java.time.DateTimeException
import java.time.OffsetDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import kotlinx.coroutines.launch

/** Someone or something asking for access, with the web's choices. It closes once the request is answered, here or anywhere else. */
@Composable
fun RequestPage(session: Session, id: String, onBack: () -> Unit) {
    val state by session.state.collectAsStateWithLifecycle()
    val current = state.requests?.find { it.id == id }
    // What it said stays while the page closes.
    var last by remember { mutableStateOf(current) }
    if (current != null) last = current
    val isKnown = state.requests != null || !state.answersRequests && state.access != null
    LaunchedEffect(isKnown, current == null) { if (isKnown && current == null) onBack() }
    val request = last ?: return Page({}, onBack) { inside ->
        val why = state.requestsError ?: return@Page Loading(Modifier.padding(inside))
        Message("Couldn’t load access requests", why, Modifier.padding(inside)) { TextButton(session::reloadRequests) { Text("Try again") } }
    }
    var permission by rememberSaveable { mutableStateOf(request.permission) }
    var expiration by rememberSaveable { mutableStateOf(Expiration.NEVER) }
    var isBusy by remember { mutableStateOf(false) }
    var problem by remember { mutableStateOf<String?>(null) }
    val scope = rememberCoroutineScope()
    fun reply(approves: Boolean) {
        isBusy = true
        problem = null
        scope.launch {
            try {
                session.answer(request, approves, permission, expiration)
            } catch (error: IOException) {
                problem = "Couldn’t answer it. ${(error as? ServerError)?.message ?: "Can’t reach Signal K."}"
            } finally {
                isBusy = false
            }
        }
    }
    CenteredPage(
        request.title, request.line, onBack,
        picture = { Icon(painterResource(request.icon), null, Modifier.padding(bottom = 16.dp).size(56.dp), tint = MaterialTheme.colorScheme.primary) },
    ) {
        Choice("Permission", permission, Permission.entries, { it.title }, hint = permission.line) { permission = it }
        // Only a device's access can run out.
        if (!request.isPerson) Choice("Expiration", expiration, Expiration.entries, { it.title }) { expiration = it }
        Spacer(Modifier.height(16.dp))
        problem?.let { Text(it, Modifier.padding(bottom = 12.dp), color = MaterialTheme.colorScheme.error, textAlign = TextAlign.Center) }
        MainButton("Approve", { reply(approves = true) }, isBusy)
        Spacer(Modifier.height(8.dp))
        FilledTonalButton({ reply(approves = false) }, Modifier.fillMaxWidth().heightIn(min = 48.dp), enabled = !isBusy) { Text("Deny") }
        Text(
            request.origin, Modifier.padding(top = 16.dp), color = MaterialTheme.colorScheme.onSurfaceVariant,
            style = MaterialTheme.typography.bodySmall, textAlign = TextAlign.Center,
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun <T> Choice(label: String, chosen: T, all: List<T>, wordsFor: (T) -> String, hint: String? = null, onChoose: (T) -> Unit) {
    var isOpen by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(isOpen, { isOpen = it }, Modifier.padding(bottom = 8.dp)) {
        OutlinedTextField(
            wordsFor(chosen), {}, Modifier.fillMaxWidth().menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable), readOnly = true, singleLine = true,
            label = { Text(label) }, supportingText = hint?.let { { Text(it) } }, trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(isOpen) },
        )
        DropdownMenu(isOpen, { isOpen = false }, Modifier.exposedDropdownSize()) {
            for (one in all) DropdownMenuItem({ Text(wordsFor(one)) }, { onChoose(one); isOpen = false })
        }
    }
}

val AccessRequest.icon get() = if (isPerson) R.drawable.ic_person_add else R.drawable.ic_devices

/** What it asked for, and when. */
val AccessRequest.line
    get() = listOfNotNull(
        wanted?.let { "Asked for ${it.title.lowercase()}" },
        try {
            date?.let { OffsetDateTime.parse(it).atZoneSameInstant(ZoneId.systemDefault()).format(DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)) }
        } catch (_: DateTimeException) {
            null
        },
    ).joinToString(" · ")
