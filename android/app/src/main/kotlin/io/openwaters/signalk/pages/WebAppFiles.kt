package io.openwaters.signalk.pages

import android.annotation.SuppressLint
import android.app.Activity
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.SystemClock
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import android.webkit.MimeTypeMap
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient.FileChooserParams
import android.webkit.WebView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.content.FileProvider
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import io.openwaters.signalk.core.bool
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.number
import io.openwaters.signalk.core.string
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import java.io.File
import java.io.IOException
import java.io.InputStream

/**
 * What passes between a web app and the files on the device, always through the system's own screens.
 *
 * @param say tells someone how saving a file went.
 */
@Composable
fun rememberWebAppFiles(origin: String, say: (String) -> Unit): WebAppFiles {
    val context = LocalContext.current
    val files = remember(origin) { WebAppFiles(origin, context) }
    val chooser = rememberLauncherForActivityResult(StartActivityForResult()) {
        files.back()
        files.answered(it.resultCode == Activity.RESULT_OK, it.data?.files())
    }
    val saver = rememberLauncherForActivityResult(StartActivityForResult()) {
        files.back()
        val place = if (it.resultCode == Activity.RESULT_OK) it.data?.files()?.firstOrNull() else null
        // The page is gone when Android has started the app again meanwhile, and the system may have made a file for it.
        if (!files.placed(place) && place != null) {
            context.discardEmpty(place)
            say(NOT_SAVED)
        } else if (place == null && it.resultCode == Activity.RESULT_OK) say(NOT_SAVED)
    }
    fun show(launch: () -> Unit): Boolean {
        files.out++
        return try {
            launch()
            true
        } catch (_: RuntimeException) {
            // There is no such screen, or the page asked for more than Android can pass on, which it reports as this.
            files.back()
            false
        }
    }
    files.showChooser = { show { chooser.launch(it) } }
    files.showSaver = { show { saver.launch(it) } }
    files.showElsewhere = {
        try {
            context.startActivity(it)
            files.leftAt = SystemClock.uptimeMillis()
        } catch (_: RuntimeException) {
            // There is no app for it, or the page made an address longer than Android can pass on, which it reports as this.
        }
    }
    // Another app says nothing when someone comes back from it.
    LifecycleEventEffect(Lifecycle.Event.ON_PAUSE) { files.wentAway() }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { files.cameBack() }
    LaunchedEffect(files) { files.save(say) }
    DisposableEffect(files) { onDispose(files::forgetTaken) }
    return files
}

/** Android puts this app behind the other one well within this. */
private const val LEAVING_MS = 3_000L

class WebAppFiles internal constructor(private val origin: String, private val context: Context) {
    /**
     * Whether one of the system's screens, or an app a link led to, is in front. Android counts this app as closed then, and soon takes its network
     * away. A page that loaded again for that would lose the file someone is choosing for it, and whatever else they were at.
     */
    val isOut get() = out > 0

    /** How many are, since a download can come while someone is choosing a file. */
    internal var out by mutableIntStateOf(0)

    /** An answer can be to a question from before Android started the app again, which this one never asked. */
    internal fun back() {
        out = (out - 1).coerceAtLeast(0)
    }

    internal fun wentAway() {
        val isDue = leftAt?.let { SystemClock.uptimeMillis() - it < LEAVING_MS } == true
        leftAt = null
        if (!isDue) return
        isVisiting = true
        out++
    }

    internal fun cameBack() {
        if (isVisiting) back()
        isVisiting = false
        leftAt = null
    }

    /** Whether a file is being written. */
    var isSaving by mutableStateOf(false)
        private set
    /** They say whether the device has such a screen. */
    internal var showChooser: (Intent) -> Boolean = { false }
    internal var showSaver: (Intent) -> Boolean = { false }
    /** Opens what a link leads to in the app for it. Without one, nothing happens. */
    internal var showElsewhere: (Intent) -> Unit = {}
    /** When a link last led to one. It can open beside this app, which then stays in front, and leaving later is another matter. */
    internal var leftAt: Long? = null
    private var isVisiting = false
    private var asking: ValueCallback<Array<Uri>>? = null
    private var placing: CompletableDeferred<Uri?>? = null
    private val downloads = Channel<Download>(Channel.UNLIMITED)
    /** The ones the page is still sending, by number. */
    private val sending = mutableMapOf<Int, Download>()
    private var count = 0

    /** Asks for the files a page wants. The page can't ask again until it has an answer, even an empty one. */
    fun choose(params: FileChooserParams, answer: ValueCallback<Array<Uri>>) {
        if (asking != null || placing != null) return answer.onReceiveValue(null)
        asking = answer
        val accept = params.acceptTypes.orEmpty().toList()
        val chooser = chooserFor(accept, params.mode == FileChooserParams.MODE_OPEN_MULTIPLE)
        val cameras = camerasFor(accept).mapNotNull(::camera)
        // A page can want the camera itself. A device without one still has files, and for either a picture or a video there is a choice to make.
        if (params.isCaptureEnabled && cameras.size == 1 && showChooser(cameras.single())) return
        val all = if (cameras.isEmpty()) chooser else Intent.createChooser(chooser, null).putExtra(Intent.EXTRA_INITIAL_INTENTS, cameras.toTypedArray())
        if (!showChooser(all)) answered(false, null)
    }

    /** Where the camera would put what it takes for the question that is open. */
    private val places = mutableMapOf<File, Uri>()
    /** What the page was given. It reads that when it likes, so it stays as long as the page. */
    private val given = mutableListOf<File>()

    /** Nothing when the device is too full for it. */
    private fun camera(action: String): Intent? {
        val file = try {
            val folder = File(context.cacheDir, CAMERA).apply { mkdirs() }
            File.createTempFile("camera", if (action == MediaStore.ACTION_VIDEO_CAPTURE) ".mp4" else ".jpg", folder)
        } catch (_: IOException) {
            return null
        }
        val place = FileProvider.getUriForFile(context, "${context.packageName}.camera", file)
        places[file] = place
        return Intent(action).putExtra(MediaStore.EXTRA_OUTPUT, place).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            .apply { clipData = ClipData.newRawUri(null, place) }
    }

    /** A camera can leave a picture that someone decided against, so only an answer that says yes counts. */
    internal fun answered(isChosen: Boolean, files: Array<Uri>?) {
        val taken = if (isChosen) places.filterKeys { it.length() > 0 } else emptyMap()
        (places.keys - taken.keys).forEach(File::delete)
        places.clear()
        given += taken.keys
        chose(if (!isChosen) null else taken.values.toTypedArray().ifEmpty { files })
    }

    internal fun forgetTaken() {
        (places.keys + given).forEach(File::delete)
        places.clear()
        given.clear()
    }

    private fun chose(files: Array<Uri>?) {
        asking?.onReceiveValue(files)
        asking = null
    }

    /** @return whether anything was waiting for the place. */
    internal fun placed(place: Uri?): Boolean = (placing?.complete(place) == true).also { placing = null }

    /** Lets a web app's downloads be saved. Has to come before its first page. */
    @SuppressLint("RequiresFeature") // Lint can't follow the check through a value.
    fun attach(web: WebView) {
        val canSave = WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) &&
            WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)
        if (canSave) {
            WebViewCompat.addWebMessageListener(web, "signalkFiles", setOf(origin)) { _, message, _, _, reply ->
                if (message.type == WebMessageCompat.TYPE_STRING) message.data?.let { received(it, reply) }
            }
            WebViewCompat.addDocumentStartJavaScript(web, SENDER, setOf(origin))
        }
        web.setDownloadListener { url, _, disposition, type, _ ->
            // Another site's is left alone, since a page could send someone away with one that nobody touched.
            if (!isHere(url)) return@setDownloadListener
            val download = Download(++count, url, disposition.orEmpty(), type.orEmpty())
            downloads.trySend(download)
            if (!canSave) return@setDownloadListener download.fail()
            sending[download.id] = download
            web.evaluateJavascript("signalkSend(${download.id}, ${JsonPrimitive(url)}, ${JsonPrimitive(download.type)}); true") {
                if (it != "true") sending.remove(download.id)?.fail()
            }
        }
    }

    private fun isHere(url: String) = url.startsWith("$origin/") || url.startsWith("blob:$origin/") || url.startsWith("data:")

    /** Another page took this one's place, and what it was sending went with it. */
    fun left() {
        sending.values.forEach(Download::fail)
        sending.clear()
    }

    /** Any script on the page can send one, so it can say anything. It reaches only a file the page is sending already. */
    private fun received(text: String, page: JavaScriptReplyProxy) {
        val message = parse(text)
        val id = message["id"].number?.toInt()
        val download = sending[id] ?: return
        val name = message["name"].string
        val part = message["part"].string
        when {
            name != null -> download.started.complete(Started(name, page))
            part != null -> try {
                download.parts.trySend(Base64.decode(part, Base64.DEFAULT))
            } catch (_: IllegalArgumentException) {
                download.fail()
            }
            else -> {
                sending.remove(id)
                if (message["isDone"].bool == true && download.started.isCompleted) download.parts.close() else download.fail()
            }
        }
    }

    /** One at a time, since each asks where it goes. */
    internal suspend fun save(say: (String) -> Unit) {
        for (download in downloads) try {
            save(download)?.let { say("Saved $it") }
        } catch (_: IOException) {
            say(NOT_SAVED)
        } finally {
            sending.remove(download.id)
        }
    }

    /** @return its name, or nothing when someone decided against it. */
    private suspend fun save(download: Download): String? {
        val (given, page) = download.started.await()
        val name = nameFor(download.url, download.disposition, download.type, given)
        val answer = CompletableDeferred<Uri?>()
        placing = answer
        try {
            if (!showSaver(saverFor(name))) throw IOException("Nowhere to save a file.")
            val place = answer.await() ?: return null
            isSaving = true
            write(download, page, place)
            return withContext(Dispatchers.IO) { context.nameOf(place) } ?: name
        } finally {
            placing = null
            isSaving = false
            // It does nothing once everything has arrived.
            page.tell("stop", download)
        }
    }

    /** Someone can choose to replace a file they have, so nothing touches it before all of the new one is here. */
    private suspend fun write(download: Download, page: JavaScriptReplyProxy, place: Uri) {
        var kept: File? = null
        var isHere = false
        try {
            val all = withContext(Dispatchers.IO) { File.createTempFile(KEPT, null, context.cacheDir) }
            kept = all
            page.tell("next", download)
            for (part in download.parts) {
                withContext(Dispatchers.IO) { all.appendBytes(part) }
                page.tell("next", download)
            }
            withContext(Dispatchers.IO) {
                isHere = true
                all.inputStream().use { context.fill(place, it) }
            }
        } finally {
            withContext(NonCancellable + Dispatchers.IO) {
                kept?.delete()
                if (!isHere) context.discardEmpty(place)
            }
        }
    }
}

/** What the names of downloads still on their way start with. */
private const val KEPT = "web-app"

/** Where the camera puts what someone takes for a web app, which res/xml/camera.xml lets it write to. */
private const val CAMERA = "$KEPT-camera"

/** Removes downloads that were cut short when the app ended, and what the camera took. */
fun clearKeptDownloads(context: Context) {
    context.cacheDir.listFiles { file -> file.name.startsWith(KEPT) }?.forEach(File::deleteRecursively)
}

/** Half a file looks like a whole one, so what didn't fit is removed, unless something of someone's was there before. */
internal fun Context.fill(place: Uri, from: InputStream) {
    val isNew = isEmpty(place)
    var isDone = false
    try {
        (contentResolver.openOutputStream(place, "wt") ?: throw IOException("No such place.")).use(from::copyTo)
        isDone = true
    } catch (error: SecurityException) {
        throw IOException(error)
    } finally {
        if (!isDone && isNew) discard(place)
    }
}

private class Download(val id: Int, val url: String, val disposition: String, val type: String) {
    val started = CompletableDeferred<Started>()
    val parts = Channel<ByteArray>(Channel.UNLIMITED)

    fun fail() {
        val error = IOException("The page stopped sending it.")
        started.completeExceptionally(error)
        parts.close(error)
    }
}

/** @property name what the link to it says it's called, if anything. */
private data class Started(val name: String, val page: JavaScriptReplyProxy)

@SuppressLint("RequiresFeature") // There is one only where the feature is.
private fun JavaScriptReplyProxy.tell(what: String, download: Download) = postMessage("$what ${download.id}")

private const val NOT_SAVED = "Couldn’t save the file"

private fun parse(text: String): JsonElement? = try {
    Json.parseToJsonElement(text)
} catch (_: SerializationException) {
    null
}

/** Removes the file the system made for a download that didn't come. One with something in it is someone's own. */
internal fun Context.discardEmpty(file: Uri) {
    if (isEmpty(file)) discard(file)
}

private fun Context.discard(file: Uri) {
    try {
        DocumentsContract.deleteDocument(contentResolver, file)
    } catch (_: Exception) {
        // Not every place lets a file be deleted.
    }
}

/** Not every place says how much is in a file. One that doesn't is taken for someone's own. */
private fun Context.isEmpty(file: Uri): Boolean = try {
    val size = contentResolver.openFileDescriptor(file, "r")?.use { it.statSize }?.takeIf { it >= 0 }
    (size ?: read(file, OpenableColumns.SIZE)?.toLongOrNull()) == 0L
} catch (_: Exception) {
    false
}

/** What someone called it, which can differ from the name they were offered. */
internal fun Context.nameOf(file: Uri): String? = try {
    read(file, OpenableColumns.DISPLAY_NAME)
} catch (_: RuntimeException) {
    null
}

private fun Context.read(file: Uri, column: String): String? =
    contentResolver.query(file, arrayOf(column), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }

/** The files someone chose. Another app can answer with anything, and only what it shares itself may reach the page. */
private fun Intent.files(): Array<Uri>? {
    val several = clipData?.let { clip -> List(clip.itemCount) { clip.getItemAt(it).uri } }
    return (several ?: listOf(data)).filterNotNull().filter { it.scheme == "content" }.toTypedArray().takeIf { it.isNotEmpty() }
}

/**
 * The system's screen for choosing files.
 *
 * @param accept what the page takes, as types such as `text/csv` or endings such as `.gpx`.
 */
internal fun chooserFor(accept: List<String>, isForSeveral: Boolean): Intent {
    val types = typesOf(accept)
    return Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, isForSeveral).apply {
        type = types.singleOrNull() ?: "*/*"
        // Android knows files by type alone. With an ending it has no type for, such as .gpx, it has to offer everything.
        if (types.size > 1 && null !in types) putExtra(Intent.EXTRA_MIME_TYPES, types.toTypedArray())
    }
}

/** The types a page takes, with nothing for an ending that Android has no type for. */
private fun typesOf(accept: List<String>): List<String?> = accept.flatMap { it.split(",") }.map { it.trim().lowercase() }.filter { it.isNotEmpty() }
    .map { if (it.startsWith(".")) MimeTypeMap.getSingleton().getMimeTypeFromExtension(it.drop(1)) else it }.distinct()

/** What the camera can take for a page that asks for pictures or videos. One that takes any file gets the files alone. */
internal fun camerasFor(accept: List<String>): List<String> {
    val types = typesOf(accept).filterNotNull()
    return listOfNotNull(
        MediaStore.ACTION_IMAGE_CAPTURE.takeIf { types.any { it == "image/*" || it == "image/jpeg" } },
        MediaStore.ACTION_VIDEO_CAPTURE.takeIf { types.any { it == "video/*" || it == "video/mp4" } },
    )
}

/** The system's screen for choosing where a file goes. It adds an ending of its own to a name that doesn't match the type. */
internal fun saverFor(name: String): Intent = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
    .setType(MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase()) ?: "application/octet-stream")
    .putExtra(Intent.EXTRA_TITLE, name)

/**
 * What to call a download, chosen as a browser does.
 *
 * @param disposition what the server says about it, which can have a name.
 * @param given the name on the link to it.
 */
internal fun nameFor(url: String, disposition: String, type: String, given: String): String {
    val isNamed = disposition.contains("filename", ignoreCase = true)
    if (!isNamed && given.isNotEmpty()) return given.takeLast(LONGEST_NAME)
    // With a type, Android changes an ending that doesn't match it.
    val hasEnding = isNamed || URLUtil.isNetworkUrl(url) && url.toUri().lastPathSegment.orEmpty().contains('.')
    return URLUtil.guessFileName(url, disposition, type.takeIf { !hasEnding }).takeLast(LONGEST_NAME)
}

/** Most file systems take 255 bytes. The end is kept, which says what kind of file it is. */
private const val LONGEST_NAME = 120

/**
 * Sends a file from inside the page, a part at a time, and each only when the last is written. Only the page can read a file
 * it made itself, and it has the sign-in and the certificate for one on the boat. That one is asked for once someone has
 * chosen a place, since Android takes the network away while they do.
 *
 * It also notes the name on a link, which Android doesn't pass on, and keeps a file the page made for a while after the page
 * lets go of it. Many do that right after offering it.
 */
private const val SENDER = """(() => {
  const names = new Map(), turns = new Map()
  const note = (link) => {
    if (link?.hasAttribute('download') || link?.href.startsWith('blob:')) names.set(link.href, link.download)
  }
  addEventListener('click', (event) => note(event.composedPath().find((each) => each instanceof HTMLAnchorElement)), true)
  // A link that isn't in the page has no click to hear.
  for (const how of ['click', 'dispatchEvent']) {
    const real = HTMLAnchorElement.prototype[how]
    HTMLAnchorElement.prototype[how] = function (...all) {
      note(this)
      return real.apply(this, all)
    }
  }
  const letGo = URL.revokeObjectURL.bind(URL)
  URL.revokeObjectURL = (url) => { names.has(url) ? setTimeout(letGo, 60000, url) : letGo(url) }
  signalkFiles.onmessage = ({ data }) => {
    const [what, id] = data.split(' ')
    turns.get(+id)?.(what === 'next')
  }
  window.signalkSend = async (id, url, type) => {
    const say = (message) => signalkFiles.postMessage(JSON.stringify({ id, ...message }))
    const turn = () => new Promise((go) => turns.set(id, go))
    try {
      const made = url.startsWith('http') ? undefined : await fetch(url)
      let next = turn()
      say({ name: names.get(url) ?? '' })
      names.delete(url)
      let reader
      while (await next) {
        if (!reader) {
          const response = made ?? (await fetch(url))
          // Asked a second time, a server can answer with a page instead, such as one to sign in on.
          const isPage = !made && response.headers.get('Content-Type')?.startsWith('text/html') && type !== 'text/html'
          if (!response.ok || isPage) throw new Error(response.statusText)
          reader = response.body.getReader()
        }
        const { done, value } = await reader.read()
        if (done) {
          say({ isDone: true })
          break
        }
        const part = await new Promise((read, fail) => {
          const file = new FileReader()
          file.onload = () => read(file.result.split(',')[1] ?? '')
          file.onerror = fail
          file.readAsDataURL(new Blob([value]))
        })
        next = turn()
        say({ part })
      }
      reader?.cancel()
    } catch {
      say({})
    }
    turns.delete(id)
  }
})()"""
