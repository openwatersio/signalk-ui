package io.openwaters.signalk.pages

import android.graphics.ColorMatrixColorFilter
import android.graphics.Paint
import android.view.View
import android.view.ViewGroup
import android.webkit.WebChromeClient.CustomViewCallback
import androidx.activity.compose.BackHandler
import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/** What a web app fills the screen with, such as a video. */
class FullScreen {
    var view by mutableStateOf<View?>(null)
        private set
    private var page: CustomViewCallback? = null

    fun show(view: View, page: CustomViewCallback) {
        if (this.view != null) return page.onCustomViewHidden()
        this.view = view
        this.page = page
    }

    /** The page gave it up, or is gone. */
    fun hide() {
        view = null
        page = null
    }

    /** Someone gave it up, which the page has to hear. */
    fun leave() {
        val page = page
        hide()
        page?.onCustomViewHidden()
    }
}

/** Draws [view] over the whole page, without the system's bars. A swipe from the edge shows those, and Back leaves. */
@Composable
fun FilledScreen(view: View, filter: ColorMatrix?, onLeave: () -> Unit) {
    val window = LocalActivity.current?.window
    val here = LocalView.current
    DisposableEffect(window) {
        val bars = window?.let { WindowCompat.getInsetsController(it, here) }
        bars?.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        bars?.hide(WindowInsetsCompat.Type.systemBars())
        onDispose { bars?.show(WindowInsetsCompat.Type.systemBars()) }
    }
    BackHandler(onBack = onLeave)
    AndroidView({ view }, Modifier.fillMaxSize().background(Color.Black).imePadding(), onRelease = { (it.parent as? ViewGroup)?.removeView(it) }) { it.redden(filter) }
}

/** At night a page's own colors go through our filter. */
internal fun View.redden(filter: ColorMatrix?) = setLayerType(
    if (filter == null) View.LAYER_TYPE_NONE else View.LAYER_TYPE_HARDWARE,
    filter?.let { Paint().apply { colorFilter = ColorMatrixColorFilter(it.values) } },
)
