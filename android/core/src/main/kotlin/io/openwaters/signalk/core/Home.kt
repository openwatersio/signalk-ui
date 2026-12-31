package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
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
        fun matching(apps: List<BoatApp>, search: String): List<BoatApp> {
            val words = plain(search).split(' ').filter { it.isNotEmpty() }
            return apps.filter { app -> words.all { it in plain(app.name) } }
        }

        internal fun plain(text: String) = Normalizer.normalize(text, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase()

        /** The name we wrote, then its own, then one made from the package name. */
        internal fun nameOf(id: String, displayName: String?, fallback: String? = null) =
            appNames[id]
                ?: displayName?.trim()?.replace(Regex("\\s+"), " ")?.replace(PREFIX, "")?.ifEmpty { null }
                ?: fallback?.ifEmpty { null }
                ?: id.replace(Regex("^@[^/]+/"), "").removePrefix("signalk-").replace(Regex("-(plugin|signalk)$"), "")
                    .replace(Regex("[-_]+"), " ").replaceFirstChar { it.uppercase() }
    }
}

/** One of the dashboards someone made on the web: a place in the main menu, with what is on it in the order of its list. */
class Dashboard(
    /** What tells it from the others, and stays when it is renamed or moved. */
    val id: String,
    val name: String,
    /** One of [ICONS], or none for a plain one. */
    val icon: String?,
    val items: List<Home.Item>,
) {
    companion object {
        /** The icons a dashboard can have, by the name saved with it. */
        val ICONS = listOf(
            "home", "sailboat", "wind", "compass", "map", "anchor", "gauge", "battery", "droplet", "engine", "thermometer", "cloud",
            "lightbulb", "fish", "wrench", "star",
        )
    }
}

/** What a phone's bar has room for of the main menu. */
object MainMenu {
    /** A phone's bar has room for five places. */
    private const val MOST = 5

    /**
     * How many of the places before Notifications a phone's bar shows. With more than five in all, the last two are
     * Notifications and More, which has the rest.
     */
    fun countInBar(before: Int) = if (before + 2 <= MOST) before else MOST - 2
}

/** What is on Home: the web apps on the server, and the dashboards someone arranged them on among widgets. */
class Home private constructor(
    /** Every app the server has, by name, whether or not a dashboard shows it. */
    val installed: List<BoatApp>,
    /** This person's dashboards, else the boat's. Missing until someone arranges Home. */
    private val arranged: List<Dashboard>?,
) {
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

    /** Whether someone arranged it. Until then, what is on it depends on what the boat reports. */
    val isArranged get() = arranged != null

    /** Whether it shows anything of the boat's data, or would if the boat reports it. */
    val readsData get() = arranged == null || arranged.any { dashboard -> dashboard.items.any { it is Item.Tile } }

    /**
     * The dashboards, in the order of the main menu. There is always one. Until someone arranges Home it is the only one,
     * and starts with a few of the numbers the boat reports.
     */
    fun dashboards(data: BoatData?): List<Dashboard> {
        if (arranged != null) return arranged
        val reported = data?.items.orEmpty()
        val live = reported.filterValues { it.value != JsonNull }
        val items = starters(reported.keys, live.keys).map { Item.Tile(Widget.number(it)) } + installed.map { Item.App(it) }
        return listOf(Dashboard(FIRST, FIRST_NAME, FIRST, items))
    }

    /** Everything on every dashboard as one list, each thing once. */
    fun items(data: BoatData?): List<Item> = dashboards(data).flatMap { it.items }.distinctBy { it.id }

    companion object {
        /** What the first dashboard is, until someone names it or gives it another icon. */
        private const val FIRST = "home"
        private const val FIRST_NAME = "Home"

        /**
         * An app that was uninstalled keeps its place in what is saved, for when it comes back.
         *
         * @param own and [boat] what each keeps under `home` in the server's application data.
         */
        fun of(installed: List<BoatApp>, own: JsonElement?, boat: JsonElement?): Home {
            val pages = own["pages"] as? JsonArray ?: boat["pages"] as? JsonArray ?: return Home(installed, null)
            val saved = Arrangement.dashboards(pages)
            if (saved.isEmpty()) return Home(installed, listOf(Dashboard(FIRST, FIRST_NAME, FIRST, emptyList())))
            val ids = idsOf(saved.map { it.first })
            return Home(installed, saved.mapIndexed { index, (page, items) ->
                val shown = items.mapNotNull { item ->
                    val id = item["id"].string!!
                    when (item["type"].string) {
                        "app" -> installed.find { it.id == id }?.let { Item.App(it) }
                        // The web can show an app in place on a dashboard. Here that is its icon.
                        "frame" -> installed.find { it.id == item["app"].string }?.let { Item.App(it) }
                        "widget" -> Item.Tile(Widget(id, item))
                        else -> null
                    }
                }.distinctBy { it.id }
                val name = text(page["name"]) ?: if (index == 0) FIRST_NAME else "Dashboard ${index + 1}"
                // The one everybody starts with has a house until it is given another, wherever it is moved. It has no id
                // before it is first changed.
                val icon = page["icon"].string?.takeIf { it in Dashboard.ICONS }
                    ?: FIRST.takeIf { page["id"].string == FIRST || (index == 0 && isUnset(page["id"])) }
                Dashboard(ids[index], name, icon, shown)
            })
        }

        private fun text(value: JsonElement?) = value.string?.trim()?.ifEmpty { null }

        /** Whether the web would take a saved value for none. */
        private fun isUnset(value: JsonElement?) =
            value == null || value is JsonNull || value.string == "" || value.number == 0.0 || value.bool == false

        /**
         * What tells each dashboard apart, in order. One saved without an id, or with one another already has, is called by
         * where it is, as the web's addresses call it.
         */
        private fun idsOf(pages: List<JsonElement>): List<String> {
            // Every id that was saved is spoken for first, so one called by its place never takes another's own.
            val seen = mutableSetOf<String>()
            val own = pages.map { page -> text(page["id"])?.takeIf(seen::add) }
            return own.mapIndexed { index, id ->
                if (id != null) return@mapIndexed id
                val place = "page-${index + 1}"
                var made = if (index == 0 && FIRST !in seen) FIRST else place
                var more = 2
                while (made in seen) made = "$place-${more++}"
                seen += made
                made
            }
        }

        /**
         * What most boats report and most people look for first. Each line is one number, from the first of its paths with
         * a value, or else the first the boat reports.
         */
        private val STARTERS = listOf(
            listOf("navigation.speedOverGround", "navigation.speedThroughWater"),
            listOf("navigation.courseOverGroundTrue", "navigation.headingTrue", "navigation.headingMagnetic"),
            listOf("environment.wind.speedApparent", "environment.wind.speedTrue"),
            listOf("environment.depth.belowTransducer", "environment.depth.belowKeel", "environment.depth.belowSurface"),
        )

        internal fun starters(reported: Set<String>, live: Set<String> = emptySet()) =
            STARTERS.mapNotNull { paths -> paths.find { it in live } ?: paths.find { it in reported } }
    }
}
