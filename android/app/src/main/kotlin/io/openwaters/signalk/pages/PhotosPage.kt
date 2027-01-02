package io.openwaters.signalk.pages

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.clickable
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyGridItemSpanScope
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.ImageLoader
import coil3.compose.AsyncImage
import io.openwaters.signalk.Page
import io.openwaters.signalk.R
import io.openwaters.signalk.colorOf
import io.openwaters.signalk.core.Background
import io.openwaters.signalk.core.Photo
import io.openwaters.signalk.core.PhotoKind
import io.openwaters.signalk.core.Photos
import io.openwaters.signalk.pictureFilter
import io.openwaters.signalk.server.Session

/**
 * All the photos to choose one from, which can be narrowed to a kind of scene. Choosing one saves it.
 *
 * @param isDefault whether it is for everyone who hasn't chosen their own, which only an admin chooses.
 */
@Composable
fun PhotosPage(session: Session, isDefault: Boolean, pictures: ImageLoader, onBack: () -> Unit) {
    val home by session.home.collectAsStateWithLifecycle()
    val state by session.state.collectAsStateWithLifecycle()
    val saved by session.saved.collectAsStateWithLifecycle()
    val photos by session.photos.collectAsStateWithLifecycle()
    if (isDefault) LeaveUnlessAdmin(session, onBack)
    LaunchedEffect(session, state.url) { session.loadPhotos() }
    val save by session.backgroundSave.collectAsStateWithLifecycle()
    val background = home.background?.takeIf { !isDefault || it.isBoatKnown && it.isBoatCurrent }
    val last = save?.takeIf { it.isDefault == isDefault }
    val chosen = (if (last?.isUnderWay == true) last.choice else if (isDefault) background?.boat else background?.own) as? Background.Chosen
    last?.problem?.let { why ->
        AlertDialog(
            onDismissRequest = session::forgetBackgroundProblem, title = { Text(failure(isDefault)) }, text = { Text(why) },
            confirmButton = { TextButton(session::forgetBackgroundProblem) { Text("Close") } },
        )
    }
    PhotoGrid(photos.photos, chosen?.photo, canChoose = background != null && save?.isUnderWay != true, onBack, { session.chooseBackground(it, isDefault) }) { photo ->
        // One that couldn't load while the boat was away is asked for again once it is back.
        key(state.url != null) { AsyncImage(
            (state.url ?: saved.addresses.first()) + photo.smallPath, contentDescription = null, pictures, Modifier.fillMaxSize(),
            contentScale = ContentScale.Crop, colorFilter = MaterialTheme.pictureFilter?.let(ColorFilter::colorMatrix),
        ) }
    }
}

/** Enough to fill the screen a few times over. Each one shown is a photo the boat fetches and keeps. */
private const val STEP = 48

private val whole: LazyGridItemSpanScope.() -> GridItemSpan = { GridItemSpan(maxLineSpan) }

@Composable
internal fun PhotoGrid(
    photos: Photos, chosen: Long?, canChoose: Boolean, onBack: () -> Unit, onChoose: (Background) -> Unit,
    picture: @Composable (Photo) -> Unit,
) {
    val browser = LocalUriHandler.current
    var kind by rememberSaveable { mutableStateOf(PhotoKind.ALL) }
    var shown by rememberSaveable { mutableIntStateOf(STEP) }
    val matching = remember(photos.all, kind) { photos.all.filter(kind::has) }

    Page({ Text("Photos") }, onBack) { inside ->
        val direction = LocalLayoutDirection.current
        LazyVerticalGrid(
            GridCells.Adaptive(150.dp), Modifier.fillMaxSize(),
            contentPadding = PaddingValues(
                start = inside.calculateStartPadding(direction) + 16.dp, end = inside.calculateEndPadding(direction) + 16.dp,
                top = inside.calculateTopPadding(), bottom = inside.calculateBottomPadding() + 24.dp,
            ),
            horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            item(span = whole) {
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    items(PhotoKind.entries) { each ->
                        FilterChip(each == kind, { kind = each; shown = STEP }, { Text(each.label) })
                    }
                }
            }
            items(matching.take(shown), key = { it.id }) { photo -> Choice(photo, photo.id == chosen, canChoose, { if (photo.id != chosen) onChoose(Background.Chosen(photo.id)) }) { picture(photo) } }
            if (matching.size > shown) item(span = whole) { FilledTonalButton({ shown += STEP }, Modifier.fillMaxWidth().heightIn(min = 48.dp)) { Text("Show more") } }
            if (matching.isNotEmpty()) item(span = whole) {
                Text(
                    "Photos provided by Pexels.",
                    Modifier.clickable(role = Role.Button) { runCatching { browser.openUri("https://www.pexels.com") } }.heightIn(min = 48.dp).wrapContentHeight(),
                    color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.bodyMedium,
                )
            }
        }
    }
}

/** One of the photos, over its average color, which stands in when the boat can't get it. */
@Composable
private fun Choice(photo: Photo, isPicked: Boolean, enabled: Boolean, onClick: () -> Unit, picture: @Composable () -> Unit) {
    val colors = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.medium
    val stand = remember(photo) { colorOf(photo.color) }
    Box(
        Modifier.aspectRatio(1.6f).clip(shape).background(if (MaterialTheme.pictureFilter == null) stand else colors.surfaceContainer)
            .selectable(isPicked, enabled, Role.RadioButton, onClick = onClick).semantics { contentDescription = "Photo by ${photo.by}" }
            .then(if (isPicked) Modifier.border(3.dp, colors.primary, shape) else Modifier),
    ) {
        picture()
        if (isPicked) Icon(
            painterResource(R.drawable.ic_check), contentDescription = null,
            Modifier.align(Alignment.BottomEnd).padding(8.dp).size(24.dp).background(colors.primary, CircleShape).padding(4.dp), tint = colors.onPrimary,
        )
    }
}
