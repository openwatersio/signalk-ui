package io.openwaters.signalk

import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.NavigationBarDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.SheetValue
import androidx.compose.material3.Text
import androidx.compose.material3.rememberBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlin.math.roundToInt

/** What the pages of a phone have around them in place of a main menu. There is none where the menu is at the side. */
class PhoneFrame(
    /** The way to Notifications, in the corner of every other page. */
    val bell: (@Composable () -> Unit)?,
    /** The way out of a place, which opened over another page. */
    val back: (() -> Unit)?,
    /** An alarm or a lost connection, at the foot of every page. */
    val line: @Composable () -> Unit,
    /** What a dashboard has under it. */
    val row: PhoneRow? = null,
)

/** The row at the bottom of a dashboard: the other places, the dashboard that shows, and search. */
class PhoneRow(
    val dashboards: List<MenuPlace>, val shown: Int, val others: List<MenuPlace>,
    /** The changes to the dashboards, while there are any. Nothing leads away from them then. */
    val editing: DashboardEditing?, val find: () -> Unit,
)

val LocalPhoneFrame = compositionLocalOf<PhoneFrame?> { null }

/** The foot of a page on a phone, which takes no room when there is nothing to show. */
@Composable
fun PhoneFoot() {
    val frame = LocalPhoneFrame.current ?: return
    // Something empty here would take away the room a page leaves for the system's own bar.
    val row = frame.row ?: return frame.line()
    Column {
        frame.line()
        BottomRow(row)
    }
}

@Composable
private fun BottomRow(row: PhoneRow) = Surface(color = NavigationBarDefaults.containerColor) {
    Row(
        Modifier.fillMaxWidth().windowInsetsPadding(WindowInsets.safeDrawing.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom))
            .padding(horizontal = 12.dp, vertical = 8.dp),
        Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally), Alignment.CenterVertically,
    ) {
        Box {
            var isOpen by remember { mutableStateOf(false) }
            IconButton({ isOpen = true }, enabled = row.editing == null) { Icon(painterResource(R.drawable.ic_menu), "Menu") }
            DropdownMenu(isOpen, { isOpen = false }) {
                for (place in row.others) key(place.key) {
                    DropdownMenuItem(
                        { Text(place.label) }, { isOpen = false; place.go() }, leadingIcon = { Icon(painterResource(place.icon), contentDescription = null) },
                    )
                }
            }
        }
        Box(Modifier.weight(1f), Alignment.Center) { Switcher(row.dashboards, row.shown, row.editing) }
        IconButton(row.find, enabled = row.editing == null) { Icon(painterResource(R.drawable.ic_search), "Search") }
    }
}

/** The dashboard that shows. Swiping it goes to the next or the previous one, and touching it lists them all. */
@Composable
private fun Switcher(dashboards: List<MenuPlace>, shown: Int, editing: DashboardEditing?) {
    var isListed by remember { mutableStateOf(false) }
    var pull by remember { mutableFloatStateOf(0f) }
    val density = LocalDensity.current
    // While editing, the list is where another is added.
    val isAlone = dashboards.size < 2 && editing == null
    val isOn = !isAlone && editing?.isSaving != true
    val place = dashboards[shown]
    fun next() = dashboards.getOrNull(if (pull < 0) shown + 1 else shown - 1)
    Surface(
        { isListed = true },
        Modifier.widthIn(max = 320.dp).fillMaxWidth().draggable(
            rememberDraggableState { pull += it }, Orientation.Horizontal, enabled = isOn,
            onDragStopped = { velocity ->
                val (far, fast) = with(density) { 48.dp.toPx() to 400.dp.toPx() }
                // One that was flung back the other way stays.
                val isMeant = if (abs(velocity) > fast) velocity * pull > 0 else abs(pull) > far
                val next = next()
                pull = 0f
                if (isMeant) next?.go()
            },
        ),
        enabled = isOn, shape = CircleShape, color = MaterialTheme.colorScheme.secondaryContainer,
    ) {
        Row(
            // At either end it gives a little, which says there is no more.
            Modifier.heightIn(min = 48.dp).padding(horizontal = 16.dp).offset { IntOffset((pull * if (next() == null) 0.2f else 0.8f).roundToInt(), 0) },
            Arrangement.Center, Alignment.CenterVertically,
        ) {
            Icon(painterResource(place.icon), contentDescription = null)
            Text(
                place.label, Modifier.weight(1f, fill = false).padding(start = 8.dp), maxLines = 1, overflow = TextOverflow.Ellipsis,
                style = MaterialTheme.typography.titleMedium,
            )
            if (!isAlone) Icon(painterResource(R.drawable.ic_expand), contentDescription = null) else Spacer(Modifier.size(8.dp))
        }
    }
    if (isListed) { if (editing == null) DashboardList(dashboards, shown) { isListed = false } else EditedList(dashboards, editing) { isListed = false } }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DashboardList(dashboards: List<MenuPlace>, shown: Int, onClose: () -> Unit) = ModalBottomSheet(onClose) {
    Column(Modifier.verticalScroll(rememberScrollState()).selectableGroup()) {
        dashboards.forEachIndexed { index, each -> key(each.key) { Listed(each, index == shown, onClose = onClose) } }
    }
}

/** Every dashboard while they are changed, each with a handle, and a row to add another. It opens in full, or that row could be out of sight. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun EditedList(dashboards: List<MenuPlace>, editing: DashboardEditing, onClose: () -> Unit) = ModalBottomSheet(
    onClose, sheetState = rememberBottomSheetState(SheetValue.Hidden, enabledValues = setOf(SheetValue.Hidden, SheetValue.Expanded)),
) {
    val order = rememberRowOrder({ editing.dashboards.ids }, gap = 0.dp, editing::move)
    Column(Modifier.verticalScroll(rememberScrollState())) {
        Column(Modifier.selectableGroup()) {
            dashboards.zip(editing.dashboards.ids) { each, id ->
                key(id) {
                    val moves = order.moves(id).map { (label, move) -> CustomAccessibilityAction(label) { move(); true } }
                    val row = with(order) { Modifier.movedAs(id) }.semantics { customActions = moves }
                    Listed(each, id == editing.shown, row, isLifted = order.dragged == id, onClose) { if (editing.count > 1) MoveHandle(order, id) }
                }
            }
        }
        ListItem(
            Modifier.clickable(role = Role.Button) { onClose(); editing.add() },
            leadingContent = { Icon(painterResource(R.drawable.ic_add), contentDescription = null) },
            colors = ListItemDefaults.colors(containerColor = BottomSheetDefaults.ContainerColor),
        ) { Text("Add a dashboard") }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun Listed(
    place: MenuPlace, isShown: Boolean, modifier: Modifier = Modifier, isLifted: Boolean = false, onClose: () -> Unit, handle: (@Composable () -> Unit)? = null,
) = ListItem(
    modifier.selectable(isShown, role = Role.RadioButton) { onClose(); if (!isShown) place.go() },
    leadingContent = { Icon(painterResource(place.icon), contentDescription = null) },
    trailingContent = if (!isShown && handle == null) null else ({
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (isShown) Icon(painterResource(R.drawable.ic_check), contentDescription = null)
            handle?.invoke()
        }
    }),
    colors = ListItemDefaults.colors(containerColor = if (isLifted) MaterialTheme.colorScheme.surfaceContainerHighest else BottomSheetDefaults.ContainerColor),
) { Text(place.label) }
