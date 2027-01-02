package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import java.text.Normalizer

/** An app on the boat's server that opens as a page of its own. */
data class BoatApp(
    /** Its package name. */
    val id: String,
    val name: String,
    /** Where its icon and its page are on the server. */
    val icon: String?,
    val open: String,
) {
    /** Whether it is a page of the web UI. */
    val isWebUI get() = open.startsWith(WEB_UI)

    companion object {
        /** Where the web UI answers while it is on. */
        const val WEB_UI = "/ui/"

        /** The web UI, and the one it stands in for. */
        private val HIDDEN = setOf("signalk-ui", "@signalk/server-admin-ui")

        /** One of the web UI's pages, for what the app has no page of its own for. Without the web UI, the stock one stands in. */
        fun page(address: String, name: String, hasWebUI: Boolean): BoatApp {
            // Version 0.1.0 of the web UI has plugins under another address, which later ones send on to theirs.
            // Version 0.2.0 has Signal K's version on the first page of Settings.
            val known = if (address == BoatSettings.VERSION_PAGE) "/settings?setting=version" else address.replace(Regex("^/plugins(?=/|$)"), "/addons")
            return BoatApp(address, name, icon = null, open = if (hasWebUI) "$WEB_UI#$known" else "/admin/")
        }

        /** Signal K's documentation. */
        val HELP = BoatApp("help", "Help", icon = null, open = "/documentation/")

        /** Where the boat's settings are without the web UI. */
        val STANDARD_ADMIN = BoatApp("admin", "Standard admin UI", icon = null, open = "/admin/")

        /** A prefix is only one when a name follows: "SignalK to SeaTalk" is a name of its own. */
        private val PREFIX = Regex("^(?i:signal ?k)[- ]+(?=[A-Z0-9])")

        /** The apps in the answer to /skServer/webapps, by name. */
        fun from(webapps: JsonElement): List<BoatApp> = webapps.array.mapNotNull { app ->
            val id = app["name"].string?.takeIf { it !in HIDDEN } ?: return@mapNotNull null
            BoatApp(
                id, nameOf(id, app["signalk"]["displayName"].string),
                icon = app["signalk"]["appIcon"].string?.ifEmpty { null }?.let { "/$id/${it.removePrefix("./").removePrefix("/")}" },
                // One made to live inside the stock UI has no page of its own.
                open = if (JsonPrimitive("signalk-webapp") in app["keywords"].array) "/$id/"
                else "/admin/#/e/${id.replace(Regex("[-@/]"), "_")}",
            )
        }.sortedBy { plain(it.name) }

        /** The ones whose name has every word of [search], in any order and without minding capitals or accents. */
        fun matching(apps: List<BoatApp>, search: String) = apps.filter { isMatch(it.name, search) }

        fun isMatch(name: String, search: String) = plain(search).split(' ').all { it in plain(name) }

        internal fun plain(text: String) = Normalizer.normalize(text, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase()

        /** "Signal K Tides" becomes "Tides". */
        internal fun withoutPrefix(name: String) = name.trim().replace(Regex("\\s+"), " ").replace(PREFIX, "")

        /** The name we wrote, then its own, then one made from the package name. */
        internal fun nameOf(id: String, displayName: String?, fallback: String? = null) =
            appNames[id]
                ?: displayName?.let(::withoutPrefix)?.ifEmpty { null }
                ?: fallback?.ifEmpty { null }
                ?: id.replace(Regex("^@[^/]+/"), "").removePrefix("signalk-").replace(Regex("-(plugin|signalk)$"), "")
                    .replace(Regex("[-_]+"), " ").replaceFirstChar { it.uppercase() }
    }
}

/** One of the dashboards someone made on the web: a place in the main menu, with what is on it in the order of its list. */
data class Dashboard(
    /** What tells it from the others, and stays when it is renamed or moved. */
    val id: String,
    val name: String,
    /** One of [ICONS], or none for a plain one. */
    val icon: String?,
    val items: List<Home.Item>,
    /** Whether more may be on it once the boat's data has been read. */
    val isWaiting: Boolean = false,
    /** What is on it as the web would save it, and the apps that decide which icons show. */
    private val page: JsonElement? = null,
    private val installed: List<BoatApp> = emptyList(),
) {
    /** How much space is around everything on it. Loose where none is saved: versions 0.1 and 0.2 had more space, and save none. */
    val spacing = Spacing.entries.find { it.id == page["spacing"].string } ?: Spacing.LOOSE

    /** By the name the web saves. */
    enum class Spacing(val id: String) { NONE("none"), TIGHT("tight"), LOOSE("loose") }

    /** Something in its place on a dashboard. */
    data class Placed(val id: String, val content: Content, val place: DashboardPlace)

    sealed interface Content {
        data class Item(val item: Home.Item) : Content

        /** An app that someone put there to run in place. [app] is missing when it is no longer on the boat. */
        data class Pane(val app: BoatApp?, val name: String) : Content
    }

    /** Everything on it as a list in columns, as a screen without room for the whole dashboard has it. A later thing moves up into a gap it fits. */
    fun listed(columns: Int) = items.zip(placesOf(items.map { it.size }, columns)) { item, cell ->
        Placed(item.id, Content.Item(item), DashboardPlace(cell.column, cell.row, minOf(item.size.columns, columns), item.size.rows))
    }

    /** Everything on it where the web has it on this grid, in reading order. */
    fun placed(grid: DashboardGrid): List<Placed> {
        val places = Arrangement.of(JsonArray(listOfNotNull(page)), 0, installed, grid)
        return page["items"].array.mapNotNull { item ->
            val id = item["id"].string ?: return@mapNotNull null
            val place = places[id] ?: return@mapNotNull null
            val content = when (item["type"].string) {
                "app" -> Content.Item(Home.Item.App(installed.find { it.id == id } ?: return@mapNotNull null))
                "frame" -> item["app"].string.orEmpty().let { app ->
                    val found = installed.find { it.id == app }
                    Content.Pane(found, found?.name ?: BoatApp.nameOf(app, null))
                }
                "widget" -> Content.Item(Home.Item.Tile(Widget(id, item).filling(place)))
                else -> return@mapNotNull null
            }
            Placed(id, content, place)
        }.sortedWith(compareBy({ it.place.row }, { it.place.column }))
    }

    companion object {
        /** The icons a dashboard can have, by the name saved with it. */
        val ICONS = listOf(
            "home", "sailboat", "wind", "compass", "map", "anchor", "gauge", "battery", "droplet", "engine", "thermometer", "cloud",
            "lightbulb", "fish", "wrench", "star",
        )
    }
}

/** What is on Home: the web apps on the server, and the dashboards someone arranged them on among widgets. */
class Home private constructor(
    /** Every app the server has, by name, whether or not a dashboard shows it. */
    val installed: List<BoatApp>,
    /** This person's dashboards, else the boat's, as they were saved. Missing until someone arranges Home. */
    val saved: SavedDashboards?,
    /** When this person last opened each app, in the web UI. */
    private val lastUsed: JsonElement?,
) {
    /** Whether what the boat reports decides what is on it: nobody has arranged it, or a dashboard was saved by the name of its template. */
    val followsBoat = saved == null || saved.pages.any { Template.of(it) != null }

    private val arranged = saved?.let { read(it) }

    /** @param data missing while it isn't known what the boat has, which leaves out what templates find. */
    private fun read(saved: SavedDashboards, data: BoatData? = null) = saved.pages.mapIndexed { index, page ->
        val id = saved.ids[index]
        val whole = if (data == null) page else Template.asOrdinary(page, id, data)
        val shown = whole["items"].array.mapNotNull { item ->
            val own = item["id"].string!!
            when (item["type"].string) {
                "app" -> installed.find { it.id == own }?.let { Item.App(it) }
                // The web can show an app in place on a dashboard. Here that is its icon.
                "frame" -> installed.find { it.id == item["app"].string }?.let { Item.App(it) }
                "widget" -> Item.Tile(Widget(own, item))
                else -> null
            }
        }.distinctBy { it.id }
        // The one everybody starts with has a house until it is given another, wherever it is moved.
        val icon = page["icon"].string?.takeIf { it in Dashboard.ICONS } ?: FIRST.takeIf { id == FIRST }
        Dashboard(id, saved.nameAt(index), icon, shown, isWaiting = data == null && Template.of(page) != null, whole, installed)
    }

    /** The same apps with other dashboards, such as the ones someone is changing. */
    fun showing(saved: SavedDashboards) = Home(installed, saved, lastUsed)

    /** The same apps with other dashboards for this person, or the boat's when they have none. When they opened each app stays. */
    fun replacing(own: JsonArray?, boat: JsonElement?) =
        of(installed, JsonObject(listOfNotNull(own?.let { "pages" to it }, lastUsed?.let { "lastUsed" to it }).toMap()), boat)

    /** One thing on a dashboard. */
    sealed interface Item {
        val id: String
        val size: CellSize

        data class App(val app: BoatApp) : Item {
            override val id get() = app.id
            override val size get() = CellSize.SMALL
        }

        data class Tile(val widget: Widget) : Item {
            override val id get() = widget.id
            override val size get() = widget.size
        }
    }

    /** Whether someone arranged it. Until then, which dashboards there are depends on what the boat reports. */
    val isArranged get() = arranged != null

    /** Whether it shows anything of the boat's data, or would if the boat reports it. */
    val readsData get() = followsBoat || arranged.orEmpty().any { dashboard -> dashboard.items.any { it is Item.Tile } }

    /**
     * The dashboards, in the order of the main menu. There is always one. Until someone arranges Home that starts with a few of
     * the numbers the boat reports, and after it comes one for each kind of thing the boat has.
     *
     * @param data missing until the boat's data has been read. Until then only the first is there, or what was saved.
     */
    fun dashboards(data: BoatData?): List<Dashboard> {
        if (arranged != null) return if (followsBoat && data != null) read(saved!!, data) else arranged
        val numbers = starters(data ?: BoatData()).map { path ->
            JsonObject(mapOf(
                "type" to JsonPrimitive("widget"), "id" to JsonPrimitive("start:$path"), "widget" to JsonPrimitive("number"), "paths" to Template.valueAt(path),
            ))
        }
        val apps = installed.map { JsonObject(mapOf("type" to JsonPrimitive("app"), "id" to JsonPrimitive(it.id))) }
        val first = JsonObject(mapOf("items" to JsonArray(numbers + apps), "spacing" to JsonPrimitive(Dashboard.Spacing.TIGHT.id)))
        return read(SavedDashboards.of(JsonArray(listOf(first) + data?.let { Template.startPages(it, chart) }.orEmpty())))
    }

    /** The chart app opened last, or the first there is when none has been. */
    internal val chart: BoatApp? get() = CHARTS.mapNotNull { id -> installed.find { it.id == id } }.maxByOrNull { lastUsed[it.id].number ?: 0.0 }

    /** Everything on every dashboard as one list, each thing once. */
    fun items(data: BoatData?): List<Item> = dashboards(data).flatMap { it.items }.distinctBy { it.id }

    companion object {
        private const val FIRST = SavedDashboards.FIRST

        /**
         * An app that was uninstalled keeps its place in what is saved, for when it comes back.
         *
         * @param own and [boat] what each keeps under `home` in the server's application data.
         */
        fun of(installed: List<BoatApp>, own: JsonElement?, boat: JsonElement?): Home {
            val pages = own["pages"] as? JsonArray ?: boat["pages"] as? JsonArray
            return Home(installed, pages?.let(SavedDashboards::of), own["lastUsed"])
        }

        /**
         * The apps that are a chart to steer by. Signal K's own category for chart plotters can't tell, since apps that manage
         * charts and symbols are in it too.
         */
        private val CHARTS = listOf("@signalk/freeboard-sk", "signalk-binnacle", "caveman-chartplotter")

        /** The numbers it starts with, until someone arranges it. */
        internal fun starters(data: BoatData) = Template.ESSENTIALS.mapNotNull(data::firstReported)
    }
}
