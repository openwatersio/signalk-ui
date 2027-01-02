package io.openwaters.signalk

import android.content.Intent
import android.content.res.Configuration
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.calculateEndPadding
import androidx.compose.foundation.layout.calculateStartPadding
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.displayCutout
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.union
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.wrapContentHeight
import androidx.compose.foundation.layout.wrapContentSize
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LargeFlexibleTopAppBar
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.LocalTextStyle
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.adaptive.WindowAdaptiveInfo
import androidx.compose.material3.adaptive.currentWindowAdaptiveInfoV2
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.window.core.layout.WindowSizeClass
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/** Whether there is too little height for a large title or a menu along the bottom, such as on a phone on its side. */
val WindowAdaptiveInfo.isShort get() = !windowSizeClass.isHeightAtLeastBreakpoint(WindowSizeClass.HEIGHT_DP_MEDIUM_LOWER_BOUND)

/** Where the system or the camera covers the screen. */
internal val covered @Composable get() = WindowInsets.systemBars.union(WindowInsets.displayCutout)

/** A page with a large title that shrinks as it scrolls, or a small one on a dashboard of a phone and where there is little height. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun Page(
    title: @Composable () -> Unit,
    onBack: (() -> Unit)? = null,
    floatingButton: (@Composable () -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {},
    /** A large title is drawn twice, which a field in it can't be. */
    hasField: Boolean = false,
    subtitle: String? = null,
    content: @Composable (PaddingValues) -> Unit,
) {
    val isShort = currentWindowAdaptiveInfoV2().isShort
    val frame = LocalPhoneFrame.current
    val isSmall = isShort || frame?.row != null || hasField
    val scroll = if (isSmall) TopAppBarDefaults.pinnedScrollBehavior() else TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    val leave = onBack ?: frame?.back
    val back = @Composable { if (leave != null) BackButton(leave) }
    val buttons: @Composable RowScope.() -> Unit = {
        actions()
        frame?.bell?.invoke()
    }
    val beside = covered.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)
    Scaffold(
        modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
        topBar = {
            // With a keyboard up as well, a title would leave no room for the field someone is typing in.
            if (isShort && WindowInsets.isImeVisible && !hasField) Unit
            else if (isSmall) TopAppBar({ Titled(title, subtitle) }, navigationIcon = back, actions = buttons, windowInsets = beside, scrollBehavior = scroll)
            else LargeFlexibleTopAppBar(title, subtitle = subtitle?.let { { Subtitle(it) } }, navigationIcon = back, actions = buttons, windowInsets = beside, scrollBehavior = scroll)
        },
        bottomBar = { PhoneFoot() },
        floatingActionButton = floatingButton ?: {},
        contentWindowInsets = covered,
        content = content,
    )
}

@Composable
private fun Titled(title: @Composable () -> Unit, subtitle: String?) = if (subtitle == null) title() else Column {
    title()
    Subtitle(subtitle, MaterialTheme.typography.labelMedium)
}

@Composable
private fun Subtitle(words: String, style: TextStyle = LocalTextStyle.current) =
    Text(words, style = style, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)

/**
 * A page with one thing to decide, in the middle of the screen.
 *
 * @param below what stays at the bottom of the screen.
 */
@Composable
fun CenteredPage(
    title: String,
    text: String? = null,
    onBack: (() -> Unit)? = null,
    picture: (@Composable () -> Unit)? = null,
    below: @Composable ColumnScope.() -> Unit = {},
    content: @Composable ColumnScope.() -> Unit,
) = Scaffold(
    topBar = { TopAppBar({}, navigationIcon = { (onBack ?: LocalPhoneFrame.current?.back)?.let { BackButton(it) } }, actions = { LocalPhoneFrame.current?.bell?.invoke() }) },
    bottomBar = { PhoneFoot() },
    contentWindowInsets = covered,
) { inside ->
    Column(Modifier.fillMaxSize().padding(inside).padding(bottom = 16.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp).wrapContentHeight().widthIn(max = 400.dp).fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            picture?.invoke()
            Text(title, Modifier.semantics { heading() }, style = MaterialTheme.typography.headlineLarge, textAlign = TextAlign.Center)
            if (text != null) Text(text, Modifier.padding(top = 8.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
            Spacer(Modifier.height(24.dp))
            content()
        }
        below()
    }
}

/** The one or two buttons a page is about. */
@Composable
fun MainButton(words: String, onClick: () -> Unit, isBusy: Boolean = false, enabled: Boolean = !isBusy) = Button(onClick, Modifier.fillMaxWidth().heightIn(min = 48.dp), enabled = enabled) {
    if (isBusy) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp) else Text(words)
}

@Composable
fun BackButton(onBack: () -> Unit) = IconButton(onBack) { Icon(painterResource(R.drawable.ic_back), contentDescription = "Back") }

/**
 * A page that is one list.
 *
 * @param onRefresh what pulling the list down does, which shows as busy until it is done.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ListPage(
    title: String,
    onBack: (() -> Unit)? = null,
    floatingButton: (@Composable () -> Unit)? = null,
    actions: @Composable RowScope.() -> Unit = {},
    onRefresh: (suspend () -> Unit)? = null,
    content: LazyListScope.() -> Unit,
) = Page({ Text(title) }, onBack, floatingButton = floatingButton, actions = actions) { inside ->
    val direction = LocalLayoutDirection.current
    val list = @Composable { top: Dp ->
        LazyColumn(
            // A line at the foot of the page has made room for the keyboard already.
            Modifier.fillMaxSize().consumeWindowInsets(PaddingValues(bottom = inside.calculateBottomPadding())).imePadding(),
            contentPadding = PaddingValues(
                start = inside.calculateStartPadding(direction) + 16.dp, end = inside.calculateEndPadding(direction) + 16.dp,
                top = top + 8.dp,
                // The last row can be scrolled clear of the button.
                bottom = inside.calculateBottomPadding() + if (floatingButton == null) 24.dp else FLOATING_BUTTON,
            ),
            verticalArrangement = Arrangement.spacedBy(ListItemDefaults.SegmentedGap),
            content = content,
        )
    }
    if (onRefresh == null) list(inside.calculateTopPadding()) else {
        val scope = rememberCoroutineScope()
        var isRefreshing by remember { mutableStateOf(false) }
        val refresh: () -> Unit = {
            scope.launch {
                isRefreshing = true
                try { onRefresh() } finally { isRefreshing = false }
            }
        }
        // The spinner comes down from under the bar.
        PullToRefreshBox(isRefreshing, refresh, Modifier.padding(top = inside.calculateTopPadding())) { list(0.dp) }
    }
}

/** The height of a floating button, and the space above and below it. */
private val FLOATING_BUTTON = 88.dp

/** A form's fields and buttons are no wider than this, or they stretch across a tablet. */
val FORM_WIDTH = 480.dp

/** Rows that belong together, with a heading above and what explains them below. */
fun <T> LazyListScope.group(
    rows: List<T>,
    title: String? = null,
    footer: String? = null,
    key: ((T) -> Any)? = null,
    row: @Composable (item: T, index: Int) -> Unit,
) {
    if (rows.isEmpty()) return
    item { if (title == null) SpaceBetweenGroups() else Heading(title) }
    items(rows.size, key?.let { { index -> it(rows[index]) } }) { index -> row(rows[index], index) }
    if (footer != null) item { Footer(footer) }
}

/** A group of its own, for one thing. */
fun LazyListScope.single(title: String? = null, footer: String? = null, row: @Composable () -> Unit) =
    group(listOf(Unit), title, footer) { _, _ -> row() }

@Composable
private fun SpaceBetweenGroups() = Text("", Modifier.padding(top = 4.dp), style = TextStyle(fontSize = MaterialTheme.typography.labelSmall.fontSize))

@Composable
fun Heading(text: String) = Text(
    text,
    Modifier.padding(start = 16.dp, end = 16.dp, top = 20.dp, bottom = 6.dp).semantics { heading() },
    style = MaterialTheme.typography.titleMedium,
)

@Composable
fun Footer(text: String) = Text(
    text,
    Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
    color = MaterialTheme.colorScheme.onSurfaceVariant,
    style = MaterialTheme.typography.bodyMedium,
)

/**
 * One row in a group.
 *
 * @param value what it is set to or reads, at its end, or under the title when the text is large.
 * @param end what someone touches or looks for at its end, which stays there.
 * @param isAction whether touching it does something at once, on a page where the rows beside it are choices.
 * @param isSelected for one of several to choose from, whether it is the one chosen.
 * @param isOn for a switch, whether it is on.
 */
@Composable
fun Row(
    title: String,
    index: Int = 0,
    count: Int = 1,
    onClick: (() -> Unit)? = null,
    icon: Int? = null,
    line: (@Composable () -> Unit)? = null,
    leading: (@Composable () -> Unit)? = icon?.let { { RowIcon(it) } },
    value: (@Composable () -> Unit)? = null,
    end: (@Composable () -> Unit)? = null,
    stacks: Boolean = false,
    isSelected: Boolean? = null,
    isAction: Boolean = false,
    isOn: Boolean? = null,
) {
    val isStacked = value != null && (stacks || end != null || LocalDensity.current.fontScale >= LARGE_TEXT)
    val under: (@Composable () -> Unit)? = if (!isStacked) line else { { Column { value(); line?.invoke() } } }
    val trailing = end ?: value.takeIf { !isStacked }
    val shapes = ListItemDefaults.segmentedShapes(index, count)
    val headline: @Composable () -> Unit = { Text(title, color = if (isAction) MaterialTheme.colorScheme.primary else Color.Unspecified) }
    val colors = ListItemDefaults.segmentedColors(containerColor = MaterialTheme.colorScheme.surfaceContainer)
    val states = when {
        isSelected != null -> Modifier.semantics { role = Role.RadioButton; selected = isSelected }
        isOn != null -> Modifier.semantics { role = Role.Switch; toggleableState = ToggleableState(isOn) }
        else -> Modifier
    }
    if (onClick == null) SegmentedListItem(
        shapes, colors = colors, leadingContent = leading, trailingContent = trailing, supportingContent = under, content = headline,
    ) else SegmentedListItem(
        onClick, shapes, states, colors = colors, leadingContent = leading, trailingContent = trailing, supportingContent = under, content = headline,
    )
}

/**
 * What someone turned down, and the way to Android's setting for it. Android stops asking after the second time, so the
 * setting can be the only way left.
 */
@Composable
fun NotAllowed(why: String, setting: Intent) {
    val context = LocalContext.current
    Row("Open Android’s settings", onClick = { context.startActivity(setting) }, icon = R.drawable.ic_warning, line = { Text(why) })
}

/** From here on a value under its title is easier to read than one squeezed in beside it. */
const val LARGE_TEXT = 1.3f

@Composable
fun RowIcon(icon: Int, label: String? = null) = Icon(painterResource(icon), contentDescription = label, tint = MaterialTheme.colorScheme.onSurfaceVariant)

/** What to call this device. */
val Configuration.deviceName get() = if (smallestScreenWidthDp >= 600) "tablet" else "phone"

/** Digits of equal width, so a value that changes doesn't jitter. */
val TextStyle.steady get() = copy(fontFeatureSettings = "tnum")

/** What a page says when it has nothing else to show. */
@Composable
fun Message(title: String, text: String?, modifier: Modifier = Modifier, actions: @Composable () -> Unit = {}) = Column(
    modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(32.dp).wrapContentSize(Alignment.Center).widthIn(max = 420.dp),
    horizontalAlignment = Alignment.CenterHorizontally,
    verticalArrangement = Arrangement.spacedBy(8.dp),
) {
    Text(title, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge, textAlign = TextAlign.Center)
    if (text != null) Text(text, Modifier.padding(bottom = 8.dp), color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
    actions()
}

/** Waits a moment before it shows, since most answers come sooner. */
@Composable
fun Loading(modifier: Modifier = Modifier) {
    val isSlow = produceState(false) {
        delay(0.4.seconds)
        value = true
    }
    if (isSlow.value) CircularProgressIndicator(modifier.fillMaxWidth().padding(48.dp).wrapContentSize())
}

/** The time in milliseconds, for saying how long ago something was. It stands still while nobody looks. */
@Composable
fun rememberNow(every: Duration = 1.seconds): State<Long> {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    return produceState(System.currentTimeMillis(), every) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED) {
            while (true) {
                value = System.currentTimeMillis()
                delay(every)
            }
        }
    }
}
