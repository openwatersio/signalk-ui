package io.openwaters.signalk

import androidx.annotation.DrawableRes
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshots.SnapshotStateList
import io.openwaters.signalk.pages.Joining

/** A page. Its [address] is what is kept while the app is away. */
sealed class Screen(val address: String) {
    /** The first dashboard. */
    data object Home : Screen("home")
    /** Any other dashboard, by its id. */
    data class Dashboard(val id: String) : Screen("dashboard $id")
    /** A web app on the boat, by its package name. */
    data class App(val id: String) : Screen("app $id")
    /** A level of the boat's data, or a value. An empty path is the top. */
    data class Data(val path: String) : Screen("data $path")
    /** What is installed on the boat, for an admin. */
    data object Plugins : Screen("plugins")
    /** One plugin or web app, by its package name. */
    data class Plugin(val id: String) : Screen("plugin $id")
    /** A plugin's settings, by its package name. */
    data class PluginSettings(val id: String) : Screen("plugin-settings $id")
    /** What the server logs about a plugin, by its package name. */
    data class PluginLog(val id: String) : Screen("plugin-log $id")
    /** Where a plugin is found to install, with what is searched for when it opens. */
    data class AddPlugin(val query: String = "") : Screen("plugin-add $query".trim())
    /** The plugins of one of the store's categories, by its place among them. */
    data class PluginCategory(val index: Int) : Screen("plugin-category $index")
    /** Everything the store offers. */
    data object AllPlugins : Screen("plugin-all")
    /** Any version of a plugin, to install in place of the one it has. */
    data class PluginVersions(val id: String) : Screen("plugin-versions $id")
    /** What automatic tests found out about a plugin. */
    data class PluginChecks(val id: String) : Screen("plugin-checks $id")
    data class PluginAbout(val id: String) : Screen("plugin-about $id")
    /** The installed plugins that have a newer version. */
    data object PluginUpdates : Screen("plugin-updates")
    data object Notifications : Screen("notifications")
    /** One of the boat's notifications, by its key. */
    data class Alarm(val key: String) : Screen("alarm $key")
    /** Someone or something asking for access. */
    data class Request(val id: String) : Screen("request $id")
    /** One of Signal K's own notices, by its ID. */
    data class Notice(val id: String) : Screen("notice $id")
    /** The boat that is open, and what is set for this device. */
    data object Settings : Screen("settings")
    /** Who is signed in to the boat that is open, and its settings. */
    data object Boat : Screen("boat")
    data object Appearance : Screen("appearance")
    data object Servers : Screen("servers")
    data object AddServer : Screen("add")
    data object SignIn : Screen("sign-in")
    /** The ways into a boat. */
    data class Join(val how: Joining) : Screen("join ${how.name}")
    data object Alerts : Screen("alerts")
    data object Units : Screen("units")
    /** What is behind Home. */
    data object Background : Screen("background")
    /** What is behind it for everyone who hasn't chosen their own, for an admin. */
    data object DefaultBackground : Screen("default-background")
    /** All the photos to choose one from. */
    data object Photos : Screen("photos")
    data object DefaultPhotos : Screen("default-photos")
    /** The ways instruments reach Signal K. */
    data object Connections : Screen("connections")
    /** One of them, by its ID. */
    data class Connection(val id: String) : Screen("connection $id")
    /** A device on a connection, by the source its data has. */
    data class Device(val source: String) : Screen("device $source")
    /** What a device sends. */
    data class DeviceData(val source: String) : Screen("device-data $source")
    /** The boat's sets of units, for an admin. */
    data object UnitPresets : Screen("unit-presets")
    /** One of them, by its ID. */
    data class UnitPreset(val id: String) : Screen("unit-preset $id")
    /** Who can sign in to the boat. */
    data object Users : Screen("users")
    data object NewUser : Screen("new-user")
    /** One of them, by their user name. */
    data class User(val id: String) : Screen("user $id")
    /** What an admin gave access, which is not what a connection finds on the boat's network. */
    data object AccessDevices : Screen("access-devices")
    data class AccessDevice(val id: String) : Screen("access-device $id")
    /** Which source Signal K prefers when several report the same thing. */
    data object SourcePriority : Screen("source-priority")
    /** Where the boat's settings are without the web UI. */
    data object StandardAdmin : Screen("admin")
    /** Signal K's documentation. */
    data object Help : Screen("help")

    /** A page of the web UI, by its address there, for what the app has no page of its own for. */
    data class Web(val page: String) : Screen("web $page")

    /** A page of the boat's settings that is a file, by its name. */
    data class Form(val name: String) : Screen("form $name")

    val isDashboard get() = this == Home || this is Dashboard

    /** Whether it is a page from the boat. */
    val isWeb get() = this is App || this is Web || this == StandardAdmin || this == Help

    /** Whether it is an app with a bar of ours, whose menu has what the main menu does. The web UI's pages keep the main menu. */
    val isApp get() = isWeb && this !is Web

    /** Whether the main menu makes room for it. */
    val isFullScreen get() = isApp || this == AddServer || this == Join(Joining.ADDED) || isForm

    /** Whether it says by itself that the boat can't be reached. A web page keeps its own connection, and a form has none to show. */
    val saysWhenLost get() = isWeb || isFullScreen && !isForm

    /** Whether it has fields to save together, which leaving halfway would lose. */
    private val isForm get() = this is Form || this == NewUser || this is User || this is AccessDevice || this == SourcePriority || this is UnitPreset || this is PluginSettings

    companion object {
        fun at(address: String): Screen = when (address.substringBefore(' ')) {
            "app" -> App(address.substringAfter(' '))
            "dashboard" -> Dashboard(address.substringAfter(' '))
            "data" -> Data(address.substringAfter(' ', ""))
            "alarm" -> Alarm(address.substringAfter(' '))
            "request" -> Request(address.substringAfter(' '))
            "notice" -> Notice(address.substringAfter(' '))
            "form" -> Form(address.substringAfter(' '))
            "user" -> User(address.substringAfter(' '))
            "access-device" -> AccessDevice(address.substringAfter(' '))
            "unit-preset" -> UnitPreset(address.substringAfter(' '))
            "web" -> Web(address.substringAfter(' '))
            "plugin" -> Plugin(address.substringAfter(' '))
            "plugin-settings" -> PluginSettings(address.substringAfter(' '))
            "plugin-log" -> PluginLog(address.substringAfter(' '))
            "plugin-add" -> AddPlugin(address.substringAfter(' ', ""))
            "plugin-category" -> PluginCategory(address.substringAfter(' ').toIntOrNull() ?: 0)
            "plugin-all" -> AllPlugins
            "plugin-updates" -> PluginUpdates
            "plugin-versions" -> PluginVersions(address.substringAfter(' '))
            "plugin-checks" -> PluginChecks(address.substringAfter(' '))
            "plugin-about" -> PluginAbout(address.substringAfter(' '))
            "connection" -> Connection(address.substringAfter(' '))
            "device" -> Device(address.substringAfter(' '))
            "device-data" -> DeviceData(address.substringAfter(' '))
            "join" -> Join(Joining.valueOf(address.substringAfter(' ')))
            else -> listOf(Home, Plugins, Notifications, Settings, Boat, Servers, AddServer, SignIn, Appearance, Alerts, Units, Background, DefaultBackground, Photos, DefaultPhotos, UnitPresets, Users, NewUser, AccessDevices, SourcePriority, Connections, StandardAdmin, Help).first { it.address == address }
        }
    }
}

/** What the main menu leads to. */
enum class Place(val label: String, @param:DrawableRes val icon: Int, val start: Screen) {
    HOME("Home", R.drawable.ic_home, Screen.Home),
    DATA("Data", R.drawable.ic_data, Screen.Data("")),
    /** For admins. */
    PLUGINS("Plugins", R.drawable.ic_plugin, Screen.Plugins),
    NOTIFICATIONS("Notifications", R.drawable.ic_notifications, Screen.Notifications),
    SETTINGS("Settings", R.drawable.ic_settings, Screen.Settings),
}

/**
 * Where someone is in the app. Beside a main menu each place keeps its own way back, and Home is behind all of them. On a phone
 * a place opens over whatever is showing, and Back leads there.
 */
class Navigator private constructor(place: Place, stacks: Map<Place, List<Screen>>, private var boat: String? = null, under: List<Place> = emptyList()) {
    constructor() : this(Place.HOME, Place.entries.associateWith { listOf(it.start) })

    var place by mutableStateOf(place)
        private set
    private val stacks: Map<Place, SnapshotStateList<Screen>> =
        stacks.mapValues { (_, screens) -> mutableStateListOf<Screen>().apply { addAll(screens) } }

    /** Whether a place opens over the page that is showing, as it does without a main menu. */
    var opensOver = false
    /** The places the current one was opened over, from the first. */
    private val under = mutableStateListOf<Place>().apply { addAll(under) }

    val current: Screen get() = stacks.getValue(place).last()

    /** Every page from Home to the current one. */
    val behind: List<Screen>
        get() = when {
            under.isNotEmpty() -> (under + place).flatMap(stacks::getValue)
            place == Place.HOME -> stacks.getValue(place).toList()
            else -> listOf(Screen.Home) + stacks.getValue(place)
        }

    /** The dashboard that is open or was last, or none for the first. It is on top of the first, so Back leads there. */
    val dashboard: String? get() = (stacks.getValue(Place.HOME).getOrNull(1) as? Screen.Dashboard)?.id

    /** Touching the place that is already open goes back to its start. [Place.HOME] is the first dashboard. */
    fun go(to: Place) {
        if (to == Place.HOME) return goToDashboard(null)
        if (to == place) return startOver(to)
        closeJoin()
        if (!opensOver) under.clear()
        // It is open once, so going there again closes what was over it.
        else if (to in under) while (place != to) closeTop()
        else {
            under += place
            startOver(to)
        }
        place = to
    }

    /** Closes the current place, and shows the one it was opened over. */
    private fun closeTop() {
        startOver(place)
        place = under.removeAt(under.lastIndex)
    }

    /** Goes to a dashboard, by its id, or to the first with none. Touching the open one again goes back to its start. */
    fun goToDashboard(id: String?) {
        val stack = stacks.getValue(Place.HOME)
        if (place != Place.HOME) closeJoin()
        under.clear()
        // What was open on another dashboard closes with it.
        val kept = if (id == dashboard && place != Place.HOME) stack.toList() else listOfNotNull(Screen.Home, id?.let(Screen::Dashboard))
        if (stack.toList() != kept) {
            stack.clear()
            stack.addAll(kept)
        }
        place = Place.HOME
    }

    fun open(screen: Screen) {
        val stack = stacks.getValue(place)
        if (stack.last() != screen) stack += screen
    }

    fun back() {
        val stack = stacks.getValue(place)
        if (stack.size > 1) return stack.removeAt(stack.lastIndex).let { }
        if (under.isNotEmpty()) return closeTop()
        // Back from another place leads to the first dashboard, whichever was open before.
        if (dashboard != null) startOver(Place.HOME)
        place = Place.HOME
    }

    /** Forgets a dashboard that is gone, or is the first now, so Back doesn't lead from the first to the first. */
    fun leaveDashboard() = stacks.getValue(Place.HOME).removeAll { it is Screen.Dashboard }.let { }

    /** Leaves any web app, wherever someone is now. */
    fun closeApps() = stacks.values.forEach { stack -> stack.removeAll { it.isWeb } }

    /** Leaving the ways into a boat closes them, or coming back would send the request for access again. */
    private fun closeJoin() = stacks.getValue(place).removeAll { it is Screen.Join }

    /** Goes to a boat's Notifications, and on to the one someone touched, by its key. */
    fun showNotifications(boat: String, key: String? = null) {
        show(boat)
        go(Place.NOTIFICATIONS)
        startOver(Place.NOTIFICATIONS)
        if (key != null) open(Screen.Alarm(key))
    }

    /** Another boat has other pages, so nothing of the last one's stays open, whatever opened it. */
    fun show(boat: String) {
        if (this.boat != null && boat != this.boat) startOver()
        this.boat = boat
    }

    /** Goes on with a boat that was just added. */
    fun arrive(boat: String, last: String?, asks: Boolean) {
        this.last = last
        show(boat)
        startOver()
        place = Place.HOME
        if (asks) open(Screen.Join(Joining.ADDED))
    }

    /** The boat that was open before the one just added. */
    var last: String? = null
        private set

    /** Goes back to choosing a boat, with this one open behind it when there is one. */
    fun chooseAgain(boat: String?) {
        boat?.let(::show)
        startOver()
        place = Place.HOME
        if (boat == null) return
        place = Place.SETTINGS
        open(Screen.Servers)
        open(Screen.AddServer)
    }

    fun startOver() {
        under.clear()
        Place.entries.forEach(::startOver)
    }

    private fun startOver(place: Place) {
        val stack = stacks.getValue(place)
        while (stack.size > 1) stack.removeAt(stack.lastIndex)
    }

    companion object {
        val Saver = listSaver<Navigator, String>(
            save = { navigator ->
                listOf((navigator.under + navigator.place).joinToString(" ") { it.name }, "${navigator.boat.orEmpty()} ${navigator.last.orEmpty()}") + navigator.stacks.flatMap { (place, screens) -> screens.map { "${place.name} ${it.address}" } }
            },
            restore = { kept ->
                // What a release with other places kept can be handed to this one, which then starts at Home.
                if (kept.drop(2).mapTo(mutableSetOf()) { it.substringBefore(' ') } != Place.entries.mapTo(mutableSetOf()) { it.name }) return@listSaver null
                // So can a page this release doesn't have.
                val screens = runCatching {
                    kept.drop(2).groupBy({ Place.valueOf(it.substringBefore(' ')) }, { Screen.at(it.substringAfter(' ')) })
                }.getOrNull() ?: return@listSaver null
                val open = kept.first().split(' ').map { name -> Place.entries.find { it.name == name } ?: return@listSaver null }
                Navigator(open.last(), screens, kept[1].substringBefore(' ').ifEmpty { null }, open.dropLast(1))
                    .apply { last = kept[1].substringAfter(' ', "").ifEmpty { null } }
            },
        )
    }
}

@Composable
fun rememberNavigator() = rememberSaveable(saver = Navigator.Saver) { Navigator() }
