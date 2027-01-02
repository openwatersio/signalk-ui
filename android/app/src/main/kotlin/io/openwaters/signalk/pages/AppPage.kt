package io.openwaters.signalk.pages

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.http.SslCertificate
import android.net.http.SslError
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.view.View
import android.view.ContextThemeWrapper
import android.view.ViewGroup
import android.webkit.CookieManager
import android.webkit.JsResult
import android.webkit.RenderProcessGoneDetail
import android.webkit.ServiceWorkerClient
import android.webkit.ServiceWorkerController
import android.webkit.SslErrorHandler
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import io.openwaters.signalk.LocalPhoneFrame
import io.openwaters.signalk.PhoneFoot
import io.openwaters.signalk.R
import io.openwaters.signalk.Screen
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.edit
import androidx.core.net.toUri
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import io.openwaters.signalk.BackButton
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.pictureFilter
import io.openwaters.signalk.core.BoatApp
import io.openwaters.signalk.server.HomeState
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.sha256
import java.io.ByteArrayInputStream
import java.security.cert.CertificateFactory
import java.security.cert.X509Certificate
import java.util.concurrent.atomic.AtomicBoolean
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/** The way out of a page of the web UI, which asks first while something there isn't saved. */
class Leaving {
    internal var page: WebView? = null
    /** What to do once someone agrees to lose the changes. */
    internal var asked by mutableStateOf<(() -> Unit)?>(null)

    /** Which page of the app shows. An alarm can open another before anything is drawn again. */
    internal var whereNow: () -> Any? = { null }

    private var times = 0

    /** Someone went somewhere else, so an answer has nothing left to do. */
    fun forget() {
        times++
        asked = null
    }

    fun leave(then: () -> Unit) {
        val web = page ?: return then()
        val time = ++times
        val where = whereNow()
        // A busy page answers late, when someone may have touched something else or be somewhere else.
        fun answer(isUnsaved: Boolean) {
            if (time != times || page !== web || whereNow() != where) return
            times++
            if (isUnsaved) asked = then else then()
        }
        // Every version of the web UI answers what a browser asks before it leaves.
        web.evaluateJavascript("!dispatchEvent(new Event('beforeunload', { cancelable: true }))") { answer(it == "true") }
        // One that hangs never answers, and leaving it has to work all the same.
        web.postDelayed({ answer(true) }, 1_000)
    }
}

/**
 * A web app from the boat, already signed in.
 *
 * @param places the rest of the main menu, for its own menu while that one makes room. It is handed what closes the menu.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AppPage(
    session: Session, full: FullScreen, leaving: Leaving, onBack: () -> Unit, onOther: ((Screen) -> Unit)? = null,
    places: (@Composable (() -> Unit) -> Unit)? = null, find: (HomeState) -> BoatApp?,
) {
    val home by session.home.collectAsStateWithLifecycle()
    val state by session.state.collectAsStateWithLifecycle()
    val app = find(home)
    // The boat's settings are always somewhere, even while nobody knows where.
    val isGone = places != null && app == null && !home.isLoading && home.error == null
    // The app stays open while the boat is away, since loading it again would lose what someone was doing.
    var url by remember { mutableStateOf<String?>(null) }
    if (state.isClosed) url = null else if (state.url != null && url != state.url) url = state.url
    val messages = remember { SnackbarHostState() }
    val scope = rememberCoroutineScope()
    var reloads by remember { mutableIntStateOf(0) }
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(app?.name.orEmpty(), maxLines = 1, overflow = TextOverflow.Ellipsis) },
                // It stays, so the page under a video keeps its size. TalkBack would still find it there.
                modifier = if (full.view == null) Modifier else Modifier.clearAndSetSemantics {},
                navigationIcon = { BackButton({ leaving.leave(onBack) }) },
                actions = {
                    More(
                        places,
                        // Without an address or the boat's list of apps there is no page yet, only a boat to look for.
                        onReload = if (isGone) null else ({ if (app == null || url == null) session.reconnect() else leaving.leave { reloads++ } }),
                        onOther?.takeIf { app?.isWebUI == true }?.let { open -> { screen -> leaving.leave { open(screen) } } },
                        isAdmin = state.access?.isAdmin == true,
                    )
                    LocalPhoneFrame.current?.bell?.invoke()
                },
            )
        },
        bottomBar = { PhoneFoot() },
        snackbarHost = { SnackbarHost(messages) },
    ) { inside ->
        val origin = url
        when {
            isGone ->
                Message("This app isn’t here", "It may have been disabled or uninstalled.", Modifier.padding(inside))
            app == null || origin == null -> Loading(Modifier.padding(inside))
            else -> {
                var stops by remember { mutableIntStateOf(0) }
                key(origin, stops) {
                    val files = rememberWebAppFiles(origin) { scope.launch { messages.showSnackbar(it) } }
                    WebApp(session, origin, app, files, full, leaving, reloads, Modifier.padding(inside).consumeWindowInsets(inside).imePadding(), onBack, onStop = { stops++ })
                }
            }
        }
    }
    full.view?.let { key(it) { FilledScreen(it, MaterialTheme.pictureFilter, full::leave) } }
    leaving.asked?.let { leave ->
        AlertDialog(
            onDismissRequest = { leaving.asked = null },
            title = { Text("Leave without saving?") },
            text = { Text("Your changes to these settings will be lost.") },
            confirmButton = { TextButton({ leaving.asked = null; leave() }) { Text("Leave", color = MaterialTheme.colorScheme.error) } },
            dismissButton = { TextButton({ leaving.asked = null }) { Text("Keep editing") } },
        )
    }
}

@Composable
private fun WebApp(
    session: Session, origin: String, app: BoatApp, files: WebAppFiles, full: FullScreen, leaving: Leaving, reloads: Int, modifier: Modifier,
    onBack: () -> Unit, onStop: () -> Unit,
) {
    DisposableEffect(full) { onDispose(full::hide) }
    var progress by remember { mutableIntStateOf(0) }
    var canGoBack by remember { mutableStateOf(false) }
    var isDrawn by remember { mutableStateOf(false) }
    var view by remember { mutableStateOf<WebView?>(null) }
    val page = MaterialTheme.colorScheme.background.toArgb()
    val filter = MaterialTheme.pictureFilter
    // A page asks whether the device is dark, and the browser answers from its theme. The activity's is always dark.
    val isLight = MaterialTheme.colorScheme.background.luminance() > 0.5f
    val base = if (isLight) android.R.style.Theme_Material_Light_NoActionBar else android.R.style.Theme_Material_NoActionBar
    val context = LocalContext.current
    // Not state, since nothing is drawn again while another app is in front.
    val end = remember { AtomicBoolean() }
    // The page goes on asking on its own, so its sign-in is only there while this boat is known to be at the address.
    LaunchedEffect(view) {
        val web = view ?: return@LaunchedEffect
        var wasAway = false
        var withheld = timesWithheld
        var wasOut = false
        combine(session.state.map { it.url == origin }, snapshotFlow { files.isOut }) { isHere, isOut ->
            if (isHere) Boat.HERE else if (isOut) Boat.OUT_OF_REACH else Boat.AWAY
        }.distinctUntilChanged().collectLatest { boat ->
            if (end.get()) return@collectLatest
            // On the same network it only dropped the connection. Another one takes the sign-in away by itself.
            if (boat == Boat.OUT_OF_REACH) {
                wasOut = true
                return@collectLatest
            }
            // Loading again would lose the file that was just chosen, so the boat has a chance to be found again.
            if (boat == Boat.AWAY && wasOut) try {
                session.lookTwice()
            } finally {
                // The page can close meanwhile, and its sign-in doesn't wait for the next one.
                if (session.state.value.url != origin && !files.isOut) cookiesOf(session).withhold(origin)
            }
            if (end.get()) return@collectLatest
            wasOut = false
            signIn(session, origin)
            // One that connected again before its sign-in was back sees nothing, and wouldn't say so.
            if (boat == Boat.HERE && (wasAway || withheld != timesWithheld)) web.reload()
            wasAway = boat == Boat.AWAY
            withheld = timesWithheld
        }
    }
    // It is gone at once, and its sign-in with it, even while another app is in front and nothing here is drawn.
    LaunchedEffect(view) {
        val web = view ?: return@LaunchedEffect
        session.closings.collect {
            end.set(true)
            web.loadUrl("about:blank")
            cookiesOf(session).withhold(origin)
        }
    }
    var isReady by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        makeRoom(context, session)
        isReady = true
    }
    if (!isReady) return
    BackHandler(canGoBack || app.isWebUI) { if (canGoBack) view?.goBack() else leaving.leave(onBack) }
    val client = remember { BoatClient(session, origin, onDrawn = { isDrawn = true }, onLeft = files::left, onElsewhere = { files.showElsewhere(it) }, onMoved = { canGoBack = it }, onStop) }
    val first = remember { reloads }
    LaunchedEffect(reloads) {
        if (reloads == first) return@LaunchedEffect
        // Another boat can be at this address by now, so nothing is asked of it before the search has found the right one.
        client.isReloading = true
        if (session.state.value.url != origin) return@LaunchedEffect session.reconnect()
        client.mayLoseChanges = true
        view?.reload()
    }
    Box(modifier) {
        AndroidView(
            factory = {
                WebView(ContextThemeWrapper(context, base)).apply {
                    // Without this the page sees a window with no height, and an app that fills the window shows nothing.
                    layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
                    keepApart(this, session)
                    signIn(session, origin)
                    prepare(this)
                    files.attach(this)
                    if (app.isWebUI) {
                        markWebUI(this, origin)
                        leaving.page = this
                    }
                    webViewClient = client
                    webChromeClient = object : WebChromeClient() {
                        override fun onProgressChanged(view: WebView, newProgress: Int) {
                            progress = newProgress
                        }

                        override fun onShowFileChooser(view: WebView, answer: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                            files.choose(params, answer)
                            return true
                        }

                        override fun onShowCustomView(view: View, page: CustomViewCallback) = full.show(view, page)
                        override fun onHideCustomView() = full.hide()

                        /** Someone who asked for the page again has been asked about the changes, but not about any made while the boat was away. */
                        override fun onJsBeforeUnload(view: WebView, url: String, message: String, result: JsResult): Boolean {
                            if (!app.isWebUI || !client.mayLoseChanges) return false
                            result.confirm()
                            return true
                        }
                    }
                    loadUrl(origin + app.open)
                    view = this
                }
            },
            modifier = Modifier.fillMaxSize(),
            onRelease = {
                if (leaving.page === it) {
                    leaving.page = null
                    leaving.asked = null
                }
                it.destroy()
            },
        ) { web ->
            // Until the app has drawn, the page's own color stands in for the browser's white.
            web.setBackgroundColor(page)
            // The browser looks at its theme again when the device's configuration changes.
            if (web.tag != base) {
                web.tag = base
                web.context.setTheme(base)
                web.dispatchConfigurationChanged(web.resources.configuration)
            }
            web.alpha = if (isDrawn) 1f else 0f
            web.redden(filter)
        }
        val bar = Modifier.fillMaxWidth().align(Alignment.TopCenter)
        if (progress < 100) LinearProgressIndicator({ progress / 100f }, bar) else if (files.isSaving) LinearProgressIndicator(bar)
    }
}

@Composable
private fun More(places: (@Composable (() -> Unit) -> Unit)?, onReload: (() -> Unit)?, onOther: ((Screen) -> Unit)?, isAdmin: Boolean) = Box {
    var isOpen by remember { mutableStateOf(false) }
    IconButton({ isOpen = true }) { Icon(painterResource(R.drawable.ic_more), "More") }
    DropdownMenu(isOpen, { isOpen = false }) {
        places?.invoke { isOpen = false }
        if (places != null && onReload != null) HorizontalDivider()
        if (onReload != null) DropdownMenuItem({ Text("Reload") }, { isOpen = false; onReload() })
        if (onOther != null) {
            HorizontalDivider()
            DropdownMenuItem({ Text("Help") }, { isOpen = false; onOther(Screen.Help) })
            if (isAdmin) DropdownMenuItem({ Text("Standard admin UI") }, { isOpen = false; onOther(Screen.StandardAdmin) })
        }
    }
}

/**
 * Tells the web UI that this app has the main menu and the way back, so it leaves out its own. Versions up to 0.3.0 don't
 * know about that, so their menu is hidden for them.
 */
private fun markWebUI(web: WebView, origin: String) {
    if (WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) WebViewCompat.addDocumentStartJavaScript(web, WEB_UI, setOf(origin))
}

private const val WEB_UI = """if (top === self && location.pathname.startsWith('${BoatApp.WEB_UI}')) {
  document.documentElement.dataset.inApp = ''
  const style = document.createElement('style')
  style.textContent = 'nav[aria-label="Main"] { display: none !important }'
  document.documentElement.append(style)
}"""

@SuppressLint("SetJavaScriptEnabled") // These are apps, and nearly all of them are made of it.
private fun prepare(web: WebView) = with(web.settings) {
    javaScriptEnabled = true
    domStorageEnabled = true
    // The files on this device are none of a web app's business.
    allowFileAccess = false
    allowContentAccess = false
    mediaPlaybackRequiresUserGesture = false
    // Two fingers zoom, as in a browser. The buttons for it date from before that.
    builtInZoomControls = true
    displayZoomControls = false
    // A page that wasn't made for a phone is laid out wide and shown whole.
    useWideViewPort = true
    loadWithOverviewMode = true
}

/** Each boat's web apps keep their cookies and storage to themselves, even when two boats share an address. */
private fun keepApart(web: WebView, session: Session) {
    hasOpenedOne = true
    if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) WebViewCompat.setProfile(web, session.id)
}

private fun notesOf(context: Context) = context.getSharedPreferences("web apps", Context.MODE_PRIVATE)
/** The boat whose web apps left what an older browser has, which keeps everything in one place. */
private const val LAST = "last"
/** The boats that were removed, and still have an empty place of their own in the browser. */
private const val REMOVED = "removed"

private fun hasWebApps(context: Context, session: Session) = if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE))
    ProfileStore.getInstance().getProfile(session.id) != null
else notesOf(context).getString(LAST, null) == session.id

/** In an older browser, takes out what another boat's web apps left before this one's can read it. */
private suspend fun makeRoom(context: Context, session: Session) {
    if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) return
    val last = notesOf(context).getString(LAST, null)
    if (last == session.id) return
    if (last != null) suspendCancellableCoroutine { waiting -> clear(context, session, andSaved = true) { if (waiting.isActive) waiting.resume(Unit) } }
    notesOf(context).edit { putString(LAST, session.id) }
}

/** Takes out everything the web apps of a boat left, once it was removed. */
fun forgetWebApps(context: Context, session: Session) {
    if (!hasWebApps(context, session)) return
    val notes = notesOf(context)
    // The browser can't delete a place it has used until the app starts again.
    if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) notes.edit { putStringSet(REMOVED, notes.getStringSet(REMOVED, null).orEmpty() + session.id) }
    else notes.edit { remove(LAST) }
    clear(context, session, andSaved = true)
}

/** Deletes the empty places of boats that were removed. Only at the start, before the browser has used any. */
fun deleteRemovedWebApps(context: Context) {
    val removed = notesOf(context).getStringSet(REMOVED, null) ?: return
    notesOf(context).edit { remove(REMOVED) }
    if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) for (id in removed) ProfileStore.getInstance().deleteProfile(id)
}

/** Gives the web apps this boat's sign-in while it is known to be at the address, and takes it away otherwise. */
private fun signIn(session: Session, origin: String) {
    val cookies = cookiesOf(session)
    cookies.withhold(origin)
    val token = session.saved.value.tokenFor(origin)
    if (token == null || session.state.value.url != origin) return
    // With no domain, it goes to this host and no other.
    cookies.setCookie(origin, "$COOKIE=$token; Path=/; HttpOnly; SameSite=Strict${if (origin.startsWith("https:")) "; Secure" else ""}")
}

private fun cookiesOf(session: Session) = if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE))
    ProfileStore.getInstance().getOrCreateProfile(session.id).cookieManager
else CookieManager.getInstance()

private fun storageOf(session: Session) = if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE))
    ProfileStore.getInstance().getOrCreateProfile(session.id).webStorage
else WebStorage.getInstance()

/** One from https also counts for http at the same host, which can neither replace nor remove it. */
private fun CookieManager.withhold(url: String, then: () -> Unit = {}) =
    setCookie(url.replaceFirst("http:", "https:"), "$COOKIE=; Path=/; Max-Age=0; Secure") { then() }

/** Where a page's boat is. It can't be reached while one of the system's screens is in front of the app. */
private enum class Boat { HERE, OUT_OF_REACH, AWAY }

/** Whether a web app can be asking for anything. Finding out from the browser itself would load all of it. */
private var hasOpenedOne = false

/** So a page that was left alone while its sign-in was taken can tell. */
private var timesWithheld = 0

/** Takes the sign-in from every open web app until its boat has been found again. */
fun withholdSignIns(sessions: List<Session>, then: () -> Unit) {
    timesWithheld++
    val all = if (hasOpenedOne) sessions.flatMap { session -> session.saved.value.addresses.map { session to it } } else emptyList()
    if (all.isEmpty()) return then()
    var left = all.size
    for ((session, url) in all) cookiesOf(session).withhold(url) { if (--left == 0) then() }
}

/**
 * Takes the sign-in from a boat's web apps, and what they fetched with it. What a page keeps for its session goes with the
 * page.
 *
 * @param andSaved whether their local storage and databases go too. Some keep a sign-in of their own there.
 */
fun clearWebApps(context: Context, session: Session, andSaved: Boolean) {
    if (hasWebApps(context, session)) clear(context, session, andSaved)
}

private fun clear(context: Context, session: Session, andSaved: Boolean, then: () -> Unit = {}) {
    if (andSaved) storageOf(session).deleteAllData()
    val web = WebView(context)
    if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) WebViewCompat.setProfile(web, session.id)
    web.clearCache(true)
    val workers = if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE))
        ProfileStore.getInstance().getOrCreateProfile(session.id).serviceWorkerController
    else ServiceWorkerController.getInstance()
    val page = if (andSaved) CLEAR_EVERYTHING else CLEAR_FETCHED
    val pages = session.saved.value.addresses.map { "$it/" }
    fun clearing(request: WebResourceRequest) =
        if (request.url.toString() in pages) WebResourceResponse("text/html", "utf-8", page.byteInputStream()) else null
    // A service worker answers for the page's own address, so what it kept has to go before the page can load there. And
    // only a page that loaded there may remove it.
    val left = ArrayDeque(pages.flatMap { url -> listOf({ web.loadDataWithBaseURL(url, page, "text/html", null, null) }, { web.loadUrl(url) }) })
    var isDone = false
    fun finish() {
        if (isDone) return
        isDone = true
        workers.setServiceWorkerClient(null)
        web.destroy()
        then()
    }
    fun next() = left.removeFirstOrNull()?.invoke() ?: finish()
    workers.setServiceWorkerClient(object : ServiceWorkerClient() {
        override fun shouldInterceptRequest(request: WebResourceRequest) = clearing(request)
    })
    web.webViewClient = object : WebViewClient() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) = clearing(request)
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            finish()
            return true
        }
    }
    Handler(Looper.getMainLooper()).postDelayed(::finish, CLEAR_LIMIT_MS)
    @SuppressLint("SetJavaScriptEnabled") // Only the page above runs, and nothing else can clear these and leave the rest.
    web.settings.javaScriptEnabled = true
    web.settings.domStorageEnabled = true
    web.settings.blockNetworkLoads = true
    web.webChromeClient = object : WebChromeClient() {
        override fun onReceivedTitle(view: WebView, title: String?) {
            if (title == CLEARED) next()
        }
    }
    cookiesOf(session).removeAllCookies { next() }
}

private const val CLEARED = "cleared"
private const val CLEAR_LIMIT_MS = 10_000L

/** Runs as the server's own page. Plain http has neither caches nor workers, except on this device. */
private const val CLEAR_FETCHED = """<script>
Promise.allSettled([
  self.saved,
  self.caches?.keys().then(names => Promise.all(names.map(name => caches.delete(name)))),
  navigator.serviceWorker?.getRegistrations().then(all => Promise.all(all.map(one => one.unregister()))),
]).then(() => document.title = "$CLEARED")
</script>"""

/** The browser itself clears what was saved at every address at once, but doesn't say when it has. */
private const val CLEAR_EVERYTHING = """<script>
localStorage.clear()
self.saved = indexedDB.databases?.().then(all => Promise.all(all.map(({ name }) => new Promise(done => {
  const deleting = indexedDB.deleteDatabase(name)
  deleting.onsuccess = deleting.onerror = deleting.onblocked = done
}))))
</script>$CLEAR_FETCHED"""

/** The name the server's own sign-in uses. */
private const val COOKIE = "JAUTHENTICATION"

/** Whether what a link leads to opens in another app. Only something someone touched may start a message or a call. */
internal fun mayLeave(scheme: String?, isTouched: Boolean) = when (scheme) {
    "http", "https" -> true
    "mailto", "tel" -> isTouched
    else -> false
}

private class BoatClient(
    private val session: Session,
    private val origin: String,
    private val onDrawn: () -> Unit,
    private val onLeft: () -> Unit,
    private val onElsewhere: (Intent) -> Unit,
    private val onMoved: (canGoBack: Boolean) -> Unit,
    private val onStop: () -> Unit,
) : WebViewClient() {
    /** Another site opens in the browser, where it has no way to the boat's sign-in. */
    override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
        val url = request.url
        if (url.toString().startsWith("$origin/") || !request.isForMainFrame) return false
        if (mayLeave(url.scheme, request.hasGesture())) onElsewhere(Intent(Intent.ACTION_VIEW, url.toString().toUri()))
        return true
    }

    /** Android stops a web app to get memory back, and takes this one along unless the app opens it again. */
    override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
        onStop()
        return true
    }

    /** Whether someone asked for the page again. */
    var isReloading = false

    /** Whether they agreed to lose what isn't saved, and nothing has changed since. */
    var mayLoseChanges = false

    /** Loading a form's answer again would send the form again, so that leads back to the form. */
    override fun onFormResubmission(view: WebView, dontResend: Message, resend: Message) {
        dontResend.sendToTarget()
        if (isReloading && view.canGoBack()) view.goBack()
        isReloading = false
        mayLoseChanges = false
    }

    override fun onPageCommitVisible(view: WebView, url: String) = onDrawn()

    override fun onPageStarted(view: WebView, url: String, favicon: Bitmap?) {
        isReloading = false
        mayLoseChanges = false
        onLeft()
        onMoved(view.canGoBack())
    }

    override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) = onMoved(view.canGoBack())

    /** The browser trusts what the device does. Beyond that, only the certificate someone agreed to for this address. */
    @SuppressLint("WebViewClientOnReceivedSslError")
    override fun onReceivedSslError(view: WebView, handler: SslErrorHandler, error: SslError) {
        val remembered = session.saved.value.certificates[origin]
        // A live connection has the same address, with wss in place of https.
        val isHere = error.url.toUri().authority == origin.toUri().authority
        if (remembered != null && isHere && error.certificate.x509?.sha256() == remembered) handler.proceed() else handler.cancel()
    }
}

private val SslCertificate.x509: X509Certificate?
    get() = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) x509Certificate
    else SslCertificate.saveState(this)?.getByteArray("x509-certificate")?.let {
        CertificateFactory.getInstance("X.509").generateCertificate(ByteArrayInputStream(it)) as X509Certificate
    }
