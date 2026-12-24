package io.openwaters.signalk.pages

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import io.openwaters.signalk.FORM_WIDTH
import io.openwaters.signalk.Heading
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.NearbyBoat
import io.openwaters.signalk.NotAllowed
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.core.Address
import io.openwaters.signalk.nearbyBoats
import io.openwaters.signalk.server.Reached
import io.openwaters.signalk.server.Servers
import io.openwaters.signalk.single
import kotlinx.coroutines.launch

/**
 * Adding a boat: the ones on this network, or an address.
 *
 * @param onBack null on the first run, when there is nothing to go back to.
 * @param onAdded told which boat, and whether to ask how to go on with it.
 */
@Composable
fun AddServerPage(servers: Servers, onBack: (() -> Unit)?, onAdded: (boat: String, asks: Boolean) -> Unit) {
    val scope = rememberCoroutineScope()
    val network = rememberNetworkPermission()
    var text by rememberSaveable { mutableStateOf("") }
    var error by rememberSaveable { mutableStateOf<String?>(null) }
    var isBusy by remember { mutableStateOf(false) }
    var asking by remember { mutableStateOf<Asking?>(null) }

    /** @param trusted the certificate someone just agreed to, and where. */
    fun connect(urls: List<String>, name: String?, tried: String, trusted: Pair<String, String>? = null, isDemo: Boolean = false) {
        if (isBusy) return
        isBusy = true
        error = null
        scope.launch {
            when (val reached = servers.reach(urls, listOfNotNull(trusted).toMap())) {
                is Reached.Boat -> {
                    val isKnown = servers.known(reached) != null
                    val added = servers.add(reached, name ?: reached.url.toUri().host.orEmpty())
                    // One that was here already has been asked about, and nobody signs in to the demo.
                    if (added != null) onAdded(added.id, !isKnown && !isDemo)
                    else error = "${servers.known(reached)?.saved?.value?.name} uses https at this address. " +
                        "To use plain http instead, remove the boat and add it again."
                }
                is Reached.NewCertificate -> asking = Asking(reached.url, reached.sha256, urls, name, tried)
                // It changed since someone agreed to it a moment ago.
                is Reached.ChangedCertificate -> asking = Asking(reached.url, reached.sha256, urls, name, tried)
                Reached.AnotherBoat, Reached.Nobody ->
                    error = "Can’t reach Signal K at $tried. Check that this device is on the boat’s network."
            }
            isBusy = false
        }
    }

    fun connectToText() {
        when (val address = Address.of(text)) {
            Address.Invalid -> error = "That doesn’t look like an address."
            Address.Insecure -> error = "Use https for an address on the internet, so nobody on the way can read your sign-in."
            is Address.Candidates -> {
                val connect = { connect(address.urls, name = null, tried = text.trim()) }
                if (address.urls.any(Address::isNearby)) network.ask({ error = NOT_ALLOWED }, connect) else connect()
            }
        }
    }

    // Allowed after all, in Android's settings.
    if (network.isGranted && error == NOT_ALLOWED) error = null

    ListPage("Add a server", onBack) {
        if (network.isGranted) nearby { boat -> connect(boat.urls, boat.name, tried = boat.name) }
        else single("Nearby", footer = "Android asks before an app may reach other devices on your network.") {
            Row("Look for boats on this network", onClick = { network.ask({}) {} }, icon = R.drawable.ic_sensors)
        }
        if (network.isRefused) single { NotAllowed(NOT_ALLOWED, appSettings(LocalContext.current)) }
        if (servers.all.value.none { DEMO in it.saved.value.addresses }) single("No boat at hand?", footer = "A boat on the internet that anyone can look at.") {
            Row(
                "Demo boat", onClick = { connect(listOf(DEMO), "Demo boat", tried = "the demo boat", isDemo = true) },
                line = { Text(DEMO.substringAfter("://")) },
            )
        }
        item {
            Column(Modifier.padding(top = 24.dp).widthIn(max = FORM_WIDTH)) {
                OutlinedTextField(
                    text, { text = it; error = null }, Modifier.fillMaxWidth(), label = { Text("Address") }, placeholder = { Text("signalk.local") },
                    supportingText = { Text(error ?: "The address you use in a browser works here.") }, isError = error != null, singleLine = true,
                    keyboardOptions = KeyboardOptions(KeyboardCapitalization.None, autoCorrectEnabled = false, KeyboardType.Uri, ImeAction.Go),
                    keyboardActions = KeyboardActions(onGo = { if (text.isNotBlank()) connectToText() }),
                )
                Button(::connectToText, Modifier.fillMaxWidth().padding(top = 8.dp), enabled = text.isNotBlank() && !isBusy) {
                    if (isBusy) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Text("Connect")
                }
            }
        }
    }
    asking?.let { question ->
        AlertDialog(
            onDismissRequest = { asking = null },
            title = { Text("Is this your boat?") },
            text = { Text(NEW_CERTIFICATE) },
            confirmButton = {
                TextButton({
                    asking = null
                    connect(question.urls, question.name, question.tried, trusted = question.url to question.sha256)
                }) { Text("Trust it") }
            },
            dismissButton = { TextButton({ asking = null }) { Text("Cancel") } },
        )
    }
}

private class Asking(
    val url: String, val sha256: String, val urls: List<String>, val name: String?, val tried: String,
)

private fun LazyListScope.nearby(onBoat: (NearbyBoat) -> Unit) = item {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    val boats by produceState(emptyList<NearbyBoat>()) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { nearbyBoats(context).collect { value = it } }
    }
    Column {
        Heading("Nearby")
        if (boats.isEmpty()) Row("Looking for boats…", leading = { CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp) })
        boats.forEachIndexed { index, boat ->
            Row(
                boat.name, index, boats.size, { onBoat(boat) },
                line = { Text(boat.urls.first().substringAfter("://")) },
            )
        }
    }
}

/** The Signal K project's own. */
private const val DEMO = "https://demo.signalk.org"

private const val NOT_ALLOWED = "Signal K isn’t allowed to look for boats on your network."

private fun appSettings(context: Context) = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, "package:${context.packageName}".toUri())

/** Whether this app may reach other devices on the network, which Android 17 and later ask about. */
private class NetworkPermission(val isGranted: Boolean, val isRefused: Boolean, val ask: (orElse: () -> Unit, andThen: () -> Unit) -> Unit)

@Composable
private fun rememberNetworkPermission(): NetworkPermission {
    if (Build.VERSION.SDK_INT < 37) return remember { NetworkPermission(isGranted = true, isRefused = false) { _, andThen -> andThen() } }
    val activity = LocalActivity.current!!
    fun check() = ContextCompat.checkSelfPermission(activity, Manifest.permission.ACCESS_LOCAL_NETWORK) == PackageManager.PERMISSION_GRANTED
    var isGranted by remember { mutableStateOf(check()) }
    var isRefused by rememberSaveable { mutableStateOf(false) }
    var next by remember { mutableStateOf({}) }
    var instead by remember { mutableStateOf({}) }
    // It can be changed in the system's settings while the app waits.
    LifecycleResumeEffect(Unit) {
        isGranted = check()
        onPauseOrDispose {}
    }
    val launcher = rememberLauncherForActivityResult(RequestPermission()) { isAllowed ->
        isGranted = isAllowed
        isRefused = !isAllowed
        if (isAllowed) next() else instead()
    }
    return NetworkPermission(isGranted, isRefused && !isGranted) { orElse, andThen ->
        if (check()) andThen() else {
            next = andThen
            instead = orElse
            launcher.launch(Manifest.permission.ACCESS_LOCAL_NETWORK)
        }
    }
}
