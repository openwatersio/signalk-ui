package io.openwaters.signalk

import android.content.Context
import android.provider.Settings
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.core.content.edit
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.repeatOnLifecycle
import coil3.ImageLoader
import coil3.compose.AsyncImage
import coil3.network.HttpException
import coil3.request.ImageRequest
import coil3.request.crossfade
import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Photo
import io.openwaters.signalk.server.Connection
import io.openwaters.signalk.server.PhotosState
import io.openwaters.signalk.server.Session
import kotlinx.coroutines.launch
import java.io.IOException

/** The photo behind the dashboards, and the way to the next one. */
class PhotoBehind(
    val shown: PhotosState.Shown,
    /** The one on the screen, which is the one before while the next is on its way. None until the first has come. */
    val drawn: Photo? = null,
    /** How much black is over that, from 0 to 1. */
    val dim: Double = shown.dim,
    val onDrawn: (Photo) -> Unit = {},
    val onNext: () -> Unit = {},
)

/** None on the plain page. An open page only reads this, since it is made just once. */
val LocalPhoto = compositionLocalOf<PhotoBehind?> { null }

private const val SKIPPED = "photosSkipped"

/** @param isShown whether a dashboard is open, and the photo worth keeping up with the weather. */
@Composable
fun photoBehind(session: Session, isShown: Boolean): PhotoBehind? {
    val kept = LocalContext.current.getSharedPreferences("device", Context.MODE_PRIVATE)
    // How many photos someone moved on past on this device.
    var skipped by remember { mutableIntStateOf(kept.getInt(SKIPPED, 0)) }
    var drawn by remember(session) { mutableStateOf<Photo?>(null) }
    val look = MaterialTheme.look
    val home by session.home.collectAsStateWithLifecycle()
    val state by session.state.collectAsStateWithLifecycle()
    val photos by session.photos.collectAsStateWithLifecycle()
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(session, state.url, isShown, look == Look.NIGHT) {
        if (isShown && state.url != null && look != Look.NIGHT) lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) { session.followScene() }
    }
    if (home.home == null || state.trouble != null || state.connection == Connection.LOCKED) return null
    val shown = remember(photos, home.background, look, skipped) { photos.shown(home.background, look, skipped) } ?: return null
    return PhotoBehind(shown, drawn, drawn?.let { photos.dim(it, look) } ?: shown.dim, onDrawn = { drawn = it }) {
        skipped++
        kept.edit { putInt(SKIPPED, skipped) }
    }
}

/** A dashboard with the photo behind it, or as it is without one. It is the same page either way, so a switch that waits for the boat still does when a photo comes. */
@Composable
fun OverPhoto(backdrop: @Composable (PhotoBehind) -> Unit, content: @Composable () -> Unit) {
    val photo = LocalPhoto.current
    Box(Modifier.fillMaxSize()) {
        if (photo != null) backdrop(photo)
        PhotoTheme(isOn = photo != null, content)
    }
}

private val SHADE = Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.45f), Color.Black.copy(alpha = 0.05f), Color.Black.copy(alpha = 0.4f)))

/** The photo, as large as the screen, over its average color until it has come. The last one stays until then. */
@Composable
fun Backdrop(session: Session, behind: PhotoBehind, pictures: ImageLoader) {
    val photo = behind.shown.photo
    val saved by session.saved.collectAsStateWithLifecycle()
    val state by session.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val isStill = remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    fun keyOf(photo: Photo) = "${session.id} ${photo.id}"
    val key = keyOf(photo)
    val address = state.url ?: saved.addresses.first()
    // One that couldn't load while the boat was away is asked for again once it is back.
    var isWaiting by remember(key) { mutableStateOf(false) }
    val request = remember(key, address) {
        ImageRequest.Builder(context).data(address + photo.path).memoryCacheKey(key).placeholderMemoryCacheKey(behind.drawn?.let(::keyOf))
            .crossfade(if (isStill) 0 else 1000).build()
    }
    val before = behind.drawn?.takeIf { it.id != photo.id }
    Box(Modifier.fillMaxSize().background(remember(photo) { colorOf(photo.color) })) {
        // One that fails leaves nothing of its own to see, and the last one stays on.
        if (before != null) key(before.id) { AsyncImage(
            remember(address) { ImageRequest.Builder(context).data(address + before.path).memoryCacheKey(keyOf(before)).build() },
            contentDescription = null, pictures, Modifier.fillMaxSize(), contentScale = ContentScale.Crop,
        ) }
        key(isWaiting && state.url != null) { AsyncImage(
            request, contentDescription = null, pictures, Modifier.fillMaxSize(), contentScale = ContentScale.Crop,
            onSuccess = { behind.onDrawn(photo) },
            onError = { failure ->
                val why = failure.result.throwable
                val status = if (why is HttpException) why.response.code else if (why is IOException) null else 200
                // Without the boat nothing is known of the photo.
                if (state.url == null) isWaiting = true else scope.launch { session.failed(photo, status) }
            },
        ) }
        Box(Modifier.fillMaxSize().background(SHADE).background(Color.Black.copy(alpha = behind.dim.toFloat())))
    }
}

/** From "#5C5045". */
private fun colorOf(text: String) = text.removePrefix("#").toIntOrNull(16)?.let { Color(0xFF000000 or it.toLong()) } ?: Color.Black

/** Words that sit straight on the photo, if there is one. */
@Composable
fun OnPhoto(content: @Composable () -> Unit) =
    ProvideTextStyle(if (LocalPhoto.current == null) LocalTextStyle.current else LocalTextStyle.current.copy(shadow = onPhoto), content)

/** How tall the credit is. */
val CREDIT = 48.dp

/** Who took the photo, which Pexels asks to be shown with it, and a way to the next one. */
@Composable
fun PhotoCredit(modifier: Modifier = Modifier) {
    val photo = LocalPhoto.current ?: return
    val browser = LocalUriHandler.current
    // As tall before there is one, so nothing moves when it comes.
    Row(modifier.heightIn(min = CREDIT), verticalAlignment = Alignment.CenterVertically) {
        val drawn = photo.drawn ?: return@Row
        val page = drawn.page
        val quiet = MaterialTheme.colorScheme.onSurfaceVariant
        Text(
            "Photo by ${drawn.by}",
            (if (page == null) Modifier else Modifier.clickable(role = Role.Button) { runCatching { browser.openUri(page) } }).heightIn(min = 48.dp).wrapContentHeight(),
            color = quiet, style = MaterialTheme.typography.labelMedium.copy(shadow = onPhoto),
        )
        // One someone picked stays until they pick another.
        if (!photo.shown.isChosen) IconButton(photo.onNext) { Icon(painterResource(R.drawable.ic_next), "Next photo", tint = quiet) }
    }
}
