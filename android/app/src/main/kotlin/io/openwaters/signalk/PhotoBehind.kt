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
class PhotoBehind(val shown: PhotosState.Shown, val onNext: () -> Unit)

/** None on the plain page. An open page only reads this, since it is made just once. */
val LocalPhoto = compositionLocalOf<PhotoBehind?> { null }

private const val SKIPPED = "photosSkipped"

/** @param isShown whether a dashboard is open, and the photo worth keeping up with the weather. */
@Composable
fun photoBehind(session: Session, isShown: Boolean): PhotoBehind? {
    val kept = LocalContext.current.getSharedPreferences("device", Context.MODE_PRIVATE)
    // How many photos someone moved on past on this device.
    var skipped by remember { mutableIntStateOf(kept.getInt(SKIPPED, 0)) }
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
    return PhotoBehind(shown) {
        skipped++
        kept.edit { putInt(SKIPPED, skipped) }
    }
}

/** A dashboard with the photo behind it, or as it is without one. */
@Composable
fun OverPhoto(session: Session, pictures: ImageLoader, content: @Composable () -> Unit) {
    val photo = LocalPhoto.current ?: return content()
    Box(Modifier.fillMaxSize()) {
        Backdrop(session, photo.shown.photo, photo.shown.dim, pictures)
        OnPhotoTheme(content)
    }
}

private val SHADE = Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.45f), Color.Black.copy(alpha = 0.05f), Color.Black.copy(alpha = 0.4f)))

/** The photo, as large as the screen, over its average color until it has come. The last one stays until then. */
@Composable
private fun Backdrop(session: Session, photo: Photo, dim: Double, pictures: ImageLoader) {
    val saved by session.saved.collectAsStateWithLifecycle()
    val state by session.state.collectAsStateWithLifecycle()
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val isStill = remember { Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f }
    var last by remember { mutableStateOf<String?>(null) }
    val key = "${session.id} ${photo.id}"
    // One that couldn't load while the boat was away is asked for again once it is back.
    val isConnected = state.url != null
    val request = remember(key, isConnected) {
        ImageRequest.Builder(context).data(saved.addresses.first() + photo.path).memoryCacheKey(key).placeholderMemoryCacheKey(last)
            .crossfade(if (isStill) 0 else 1000).build()
    }
    Box(Modifier.fillMaxSize().background(remember(photo) { colorOf(photo.color) })) {
        AsyncImage(
            request, contentDescription = null, pictures, Modifier.fillMaxSize(), contentScale = ContentScale.Crop,
            onSuccess = { last = key },
            onError = { failure ->
                val why = failure.result.throwable
                val status = if (why is HttpException) why.response.code else if (why is IOException) null else 200
                // Without the boat nothing is known of the photo.
                if (state.url != null) scope.launch { session.failed(photo, status) }
            },
        )
        Box(Modifier.fillMaxSize().background(SHADE).background(Color.Black.copy(alpha = dim.toFloat())))
    }
}

/** From "#5C5045". */
private fun colorOf(text: String) = text.removePrefix("#").toIntOrNull(16)?.let { Color(0xFF000000 or it.toLong()) } ?: Color.Black

/** Words that sit straight on the photo, if there is one. */
@Composable
fun OnPhoto(content: @Composable () -> Unit) =
    if (LocalPhoto.current == null) content() else ProvideTextStyle(LocalTextStyle.current.copy(shadow = onPhoto), content)

/** Who took the photo, which Pexels asks to be shown with it, and a way to the next one. */
@Composable
fun PhotoCredit(modifier: Modifier = Modifier) {
    val photo = LocalPhoto.current ?: return
    val page = photo.shown.photo.page
    val browser = LocalUriHandler.current
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        val quiet = MaterialTheme.colorScheme.onSurfaceVariant
        Text(
            "Photo by ${photo.shown.photo.by}",
            (if (page == null) Modifier else Modifier.clickable(role = Role.Button) { runCatching { browser.openUri(page) } }).heightIn(min = 48.dp).wrapContentHeight(),
            color = quiet, style = MaterialTheme.typography.labelMedium.copy(shadow = onPhoto),
        )
        // One someone picked stays until they pick another.
        if (!photo.shown.isChosen) IconButton(photo.onNext) { Icon(painterResource(R.drawable.ic_next), "Next photo", tint = quiet) }
    }
}
