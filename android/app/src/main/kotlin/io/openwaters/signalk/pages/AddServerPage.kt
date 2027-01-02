package io.openwaters.signalk.pages

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import io.openwaters.signalk.CenteredPage
import io.openwaters.signalk.FORM_WIDTH
import io.openwaters.signalk.MainButton
import io.openwaters.signalk.Nearby
import io.openwaters.signalk.NearbyBoat
import io.openwaters.signalk.Page
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.core.Address
import io.openwaters.signalk.nearbyBoats
import io.openwaters.signalk.server.Reached
import io.openwaters.signalk.server.Servers
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.launch

/** One question to a page. */
private enum class Step { FIND, CHOOSE, ADDRESS }

/**
 * Finds a boat: the ones on this network, or an address. A new install starts with it, and starts by saying what it is about
 * to look for, since Android can ask about that as soon as it looks.
 *
 * @param onBack null on the first run, when there is nothing to go back to.
 * @param onAdded told which boat, which one was open before, and whether to ask how to get into it.
 */
@Composable
fun AddServerPage(
    servers: Servers, onBack: (() -> Unit)?, nearby: (Context) -> Flow<Nearby> = ::nearbyBoats,
    onAdded: (boat: String, last: String?, asks: Boolean) -> Unit,
) {
    val isFirst = onBack == null
    val scope = rememberCoroutineScope()
    val network = rememberNetworkPermission()
    val context = LocalContext.current
    val kept = context.getSharedPreferences("adding", Context.MODE_PRIVATE)
    // Choosing a boat asks for the network at once, so without a yes it only comes after a tap.
    var step by rememberSaveable { mutableStateOf(if (isFirst && !(network.isGranted && kept.getBoolean(HAS_LOOKED, false))) Step.FIND else Step.CHOOSE) }
    var text by rememberSaveable { mutableStateOf("") }
    var error by rememberSaveable { mutableStateOf<String?>(null) }
    /** The boat being connected to, or the address someone entered. */
    var trying by remember { mutableStateOf<String?>(null) }
    var asking by remember { mutableStateOf<Asking?>(null) }
    var attempt by remember { mutableStateOf<Job?>(null) }

    /**
     * @param id tells a boat from another with its name.
     * @param trusted every certificate someone agreed to since the boat was chosen, by address.
     * @param self the boat that said it is there, which no other may answer for.
     */
    fun connect(
        urls: List<String>, name: String?, tried: String, id: String = tried, trusted: Map<String, String> = emptyMap(), self: String? = null,
    ) {
        if (trying != null) return
        trying = id
        error = null
        attempt = scope.launch {
            when (val reached = servers.reach(urls, trusted, self)) {
                is Reached.Boat -> {
                    val isKnown = servers.known(reached) != null
                    val last = servers.open.value?.id
                    val added = servers.add(reached, name ?: reached.url.toUri().host.orEmpty())
                    // One that was here already has been asked about.
                    if (added != null) onAdded(added.id, last, !isKnown)
                    else error = "${servers.known(reached)?.saved?.value?.name} uses https at this address. " +
                        "To use plain http instead, remove the boat and add it again."
                }
                is Reached.NewCertificate -> asking = Asking(reached.url, reached.sha256, reached.name, urls, name, tried, id, self, trusted)
                // It changed since someone agreed to it a moment ago.
                is Reached.ChangedCertificate -> asking = Asking(reached.url, reached.sha256, reached.name, urls, name, tried, id, self, trusted)
                Reached.AnotherBoat -> error = anotherBoat(tried)
                Reached.Nobody -> error = "Can’t reach $tried. Check that you’re on the boat’s Wi-Fi."
            }
            trying = null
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

    var hasAskedToLook by rememberSaveable { mutableStateOf(false) }
    fun go(to: Step) {
        if (to == Step.FIND) hasAskedToLook = false
        // Whoever leaves the page has given up on the boat they chose there.
        attempt?.cancel()
        trying = null
        error = null
        step = to
    }
    val back: (() -> Unit)? = when {
        step == Step.ADDRESS -> { { go(Step.CHOOSE) } }
        step == Step.CHOOSE && isFirst -> { { go(Step.FIND) } }
        else -> onBack
    }
    BackHandler(back != null) { back?.invoke() }
    val tryDemo = @Composable {
        TextButton({
            if (trying == null) {
                val last = servers.open.value?.id
                onAdded(servers.openDemo().id, last, false)
            }
        }) { Text("Try the demo") }
    }

    when (step) {
        Step.FIND -> CenteredPage("Find your boat", "Join the boat’s Wi-Fi first.", picture = { Mark() }) {
            MainButton("Find my boat", { go(Step.CHOOSE) })
            tryDemo()
        }
        Step.CHOOSE -> {
            LaunchedEffect(Unit) {
                kept.edit { putBoolean(HAS_LOOKED, true) }
                if (!hasAskedToLook) network.ask({}) {}
                hasAskedToLook = true
            }
            Choose(
                if (isFirst) "Choose your boat" else "Add a boat", network, nearby, back, trying, error,
                onBoat = { connect(it.urls, it.name, tried = it.name, id = it.id, self = it.self) },
            ) {
                TextButton({ go(Step.ADDRESS) }) { Text("Enter an address") }
                tryDemo()
            }
        }
        Step.ADDRESS -> Page({ Text("Enter an address") }, back) { inside ->
            val focus = remember { FocusRequester() }
            LaunchedEffect(Unit) { focus.requestFocus() }
            Column(
                Modifier.padding(inside).consumeWindowInsets(inside).fillMaxSize().imePadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp)
                    .wrapContentWidth(Alignment.Start).widthIn(max = FORM_WIDTH),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    text, { text = it; error = null }, Modifier.fillMaxWidth().focusRequester(focus), label = { Text("Address") }, placeholder = { Text("signalk.local") },
                    supportingText = error?.let { { Text(it) } }, isError = error != null, singleLine = true,
                    keyboardOptions = KeyboardOptions(KeyboardCapitalization.None, autoCorrectEnabled = false, KeyboardType.Uri, ImeAction.Go),
                    keyboardActions = KeyboardActions(onGo = { if (text.isNotBlank()) connectToText() }),
                )
                if (error == NOT_ALLOWED) TextButton({ context.startActivity(appSettings(context)) }) { Text("Open settings") }
                Button(::connectToText, Modifier.fillMaxWidth().heightIn(min = 48.dp), enabled = text.isNotBlank() && trying == null) {
                    if (trying != null) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Text("Connect")
                }
            }
        }
    }
    asking?.let { question ->
        AlertDialog(
            onDismissRequest = { asking = null },
            title = { Text("Is this your boat?") },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    Text(NEW_CERTIFICATE)
                    CertificateDetails(question.certificate, question.sha256)
                }
            },
            confirmButton = {
                TextButton({
                    asking = null
                    connect(question.urls, question.name, question.tried, question.id, question.trusted + (question.url to question.sha256), question.self)
                }) { Text("Trust certificate") }
            },
            dismissButton = { TextButton({ asking = null }) { Text("Cancel") } },
        )
    }
}

private class Asking(
    val url: String, val sha256: String, val certificate: String, val urls: List<String>, val name: String?, val tried: String, val id: String,
    val self: String?, val trusted: Map<String, String>,
)

/** What a boat that said it is there gets, when a different boat is at its address. */
internal fun anotherBoat(name: String) = "This isn’t $name. Another boat answered at this address."

/** The boats on this network, or why there are none. */
@Composable
private fun Choose(
    title: String, network: NetworkPermission, nearby: (Context) -> Flow<Nearby>, onBack: (() -> Unit)?, trying: String?, error: String?,
    onBoat: (NearbyBoat) -> Unit, links: @Composable ColumnScope.() -> Unit,
) {
    val context = LocalContext.current
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    var searches by remember { mutableIntStateOf(0) }
    var searched by remember { mutableStateOf(Duration.ZERO) }
    val around by produceState(Nearby(), network.isGranted, searches) {
        value = Nearby()
        searched = Duration.ZERO
        // Each search starts over, since the phone can be on another network by the time someone comes back.
        if (network.isGranted) lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            value = Nearby()
            searched = Duration.ZERO
            launch {
                delay(LONG_SEARCH)
                searched = LONG_SEARCH
                delay(LONG_LOOKUP - LONG_SEARCH)
                searched = LONG_LOOKUP
            }
            nearby(context).collect { value = it }
        }
    }
    val boats = around.boats
    when {
        network.isRefused -> CenteredPage("Can’t look for boats", "Allow nearby devices for Signal K in Android’s settings.", onBack, below = links) {
            MainButton("Open settings", { context.startActivity(appSettings(context)) })
        }
        network.isGranted && boats.isEmpty() && searched >= (if (around.isLookingUp) LONG_LOOKUP else LONG_SEARCH) -> CenteredPage("No boats found", "Join the boat’s Wi-Fi, then try again.", onBack, below = links) {
            MainButton("Try again", { searches++ })
        }
        else -> Page({ Text(title) }, onBack) { inside ->
            Column(Modifier.fillMaxSize().padding(inside).padding(bottom = 16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Column(
                    Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
                ) {
                    if (boats.isEmpty()) Row("Looking for boats…", leading = { Spinner() })
                    boats.forEachIndexed { index, boat ->
                        // Boats go by their names. Where two share one, the address tells them apart.
                        val isShared = boats.count { it.name.equals(boat.name, ignoreCase = true) } > 1
                        Row(
                            boat.name, index, boats.size, { onBoat(boat) },
                            line = if (isShared) { { Text(boat.urls.first().substringAfter("://")) } } else null,
                            end = if (trying == boat.id) { { Spinner() } } else null,
                        )
                    }
                    if (error != null) Text(error, Modifier.padding(16.dp), color = MaterialTheme.colorScheme.error)
                }
                links()
            }
        }
    }
}

@Composable
private fun Spinner() = CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp)

/** Signal K's own mark, in the ink that shows on this background. */
@Composable
private fun Mark() = Image(
    painterResource(if (MaterialTheme.colorScheme.surface.luminance() < 0.5f) R.drawable.ic_mark_dark else R.drawable.ic_mark),
    contentDescription = null, Modifier.padding(bottom = 24.dp),
)

private const val HAS_LOOKED = "hasLooked"
private val LONG_SEARCH = 6.seconds
/** A boat has said that it is there, so it gets longer. One that answers later still shows up. */
private val LONG_LOOKUP = 20.seconds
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
    var hasAsked by rememberSaveable { mutableStateOf(false) }
    var isAsking by rememberSaveable { mutableStateOf(false) }
    var next by remember { mutableStateOf({}) }
    var instead by remember { mutableStateOf({}) }
    // It can be changed in the system's settings while the app waits.
    LifecycleResumeEffect(Unit) {
        isGranted = check()
        onPauseOrDispose {}
    }
    val launcher = rememberLauncherForActivityResult(RequestPermission()) { isAllowed ->
        isGranted = isAllowed
        isAsking = false
        if (isAllowed) next() else instead()
    }
    // Someone can also take it back in the system's settings, without being asked here.
    return NetworkPermission(isGranted, hasAsked && !isAsking && !isGranted) { orElse, andThen ->
        hasAsked = true
        if (check()) andThen() else {
            next = andThen
            instead = orElse
            isAsking = true
            launcher.launch(Manifest.permission.ACCESS_LOCAL_NETWORK)
        }
    }
}
