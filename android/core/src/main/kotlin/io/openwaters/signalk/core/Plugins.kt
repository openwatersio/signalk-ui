package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import java.text.Collator
import java.text.Normalizer

/** What is happening to a plugin's package. Everything after [Step.DONE] needs a restart to take effect. */
data class PluginChange(
    val step: Step,
    val kind: Kind,
    /** What is being installed or was, from servers that say. */
    val version: String? = null,
) {
    enum class Step { WAITING, WORKING, DONE, FAILED }

    enum class Kind(val working: String, val failed: String) {
        INSTALL("Installing", "Install failed"),
        UPDATE("Updating", "Update failed"),
        UNINSTALL("Uninstalling", "Uninstall failed"),
    }
}

/**
 * One installable package, put together from everything the server knows about it: a plugin, a web app or both. The web
 * makes the same of it in src/plugins/model.ts.
 */
data class Plugin(
    /** Its package name. */
    val id: String,
    val name: String,
    /** What it does, or nothing when its description only says its name again. */
    val line: String,
    /** One of [StarterSet.categories], by its place in them. */
    val category: Int?,
    val inStarterSet: Boolean,
    /** Where its icon is, on the server when it starts with a slash. */
    val icon: String?,
    val author: String,
    val about: String,
    val keywords: List<String>,
    /** What its author says about giving it up, which can be nothing. Missing for one that is kept up. */
    val deprecated: String?,
    val installed: Installed?,
    val change: PluginChange?,
) {
    data class Installed(
        val version: String,
        /** Whether it comes with Signal K. */
        val isBundled: Boolean,
        /** What the server says of the plugin in the package. Missing for a web app with nothing to enable. */
        val plugin: JsonObject?,
        /** Only plugins turn on and off. */
        val state: State?,
        /** A WebAssembly plugin on a server with WebAssembly turned off. */
        val cantRun: Boolean,
        val status: Status?,
        /** A newer version. */
        val update: String?,
        /** A newer version the server has been told not to offer. */
        val blockedUpdate: String?,
    ) {
        /** The plugin's own ID, which its package doesn't share. */
        val pluginId: String? get() = plugin["id"].string
    }

    /** [SETUP] is one with settings that has never been set up or turned on. */
    enum class State { ON, OFF, SETUP }

    /** What a plugin says about how it is doing. */
    data class Status(
        val message: String?,
        val isError: Boolean = false,
        /** The error before what it says now, and when it was reported. */
        val lastError: String? = null,
        val lastErrorAt: String? = null,
    )

    /** An install, update or removal that failed, a plugin that can't run here, or an error that it reports. */
    enum class Problem { CHANGE, CANT_RUN, ERROR }

    /** What is wrong with it that someone can do something about. */
    val problems: List<Problem>
        get() = listOfNotNull(
            Problem.CHANGE.takeIf { change?.step == PluginChange.Step.FAILED },
            Problem.CANT_RUN.takeIf { installed?.cantRun == true },
            Problem.ERROR.takeIf { installed?.status?.isError == true },
        )

    val needsAttention get() = problems.isNotEmpty()

    /** Being given up on by its author counts: it is something to know before installing or keeping a plugin. */
    val hasProblem get() = needsAttention || deprecated != null

    /** A newer version that isn't on its way yet. One that failed can be tried again. */
    val hasUpdate get() = installed?.update != null && (change == null || change.step == PluginChange.Step.FAILED)

    /** Words for a row, and whether they say that something is wrong. */
    data class Words(val text: String, val isProblem: Boolean = false, val isBusy: Boolean = false)

    /** What a plugin says about itself matters most when it's a problem. */
    val statusLine: Words
        get() = when {
            installed?.cantRun == true -> Words("WebAssembly is disabled", isProblem = true)
            installed?.status?.isError == true -> Words(installed.status.message.orEmpty(), isProblem = true)
            else -> Words(line)
        }

    /** What ends its row among the installed ones: how a change to it is going, or that it is off. */
    val mark: Words?
        get() = when (change?.step) {
            PluginChange.Step.FAILED -> Words(change.kind.failed, isProblem = true)
            PluginChange.Step.DONE -> Words("Needs restart")
            PluginChange.Step.WAITING -> Words("Waiting", isBusy = true)
            PluginChange.Step.WORKING -> Words(change.kind.working, isBusy = true)
            null -> if (installed?.state == State.OFF) Words("Disabled") else null
        }
}

/** Which of the installed plugins a list shows. */
enum class PluginFilter(val label: String, /** What the list says when it leaves nothing. */ val empty: String) {
    ALL("All plugins", ""),
    ON("Enabled", "Nothing is enabled"),
    OFF("Disabled", "Nothing is disabled"),
    PROBLEMS("With problems", "No problems");

    fun matches(plugin: Plugin) = when (this) {
        ALL -> true
        // A plugin with nothing to enable is always working.
        ON -> plugin.installed != null && (plugin.installed.state ?: Plugin.State.ON) == Plugin.State.ON
        OFF -> plugin.installed?.state != null && plugin.installed.state != Plugin.State.ON
        PROBLEMS -> plugin.hasProblem
    }
}

/**
 * The packages on a server, worked out from what it says. The lists are missing until it has said.
 *
 * It keeps what the store says about the packages that are installed or changing, and leaves the rest of the store out.
 */
@ConsistentCopyVisibility
data class Plugins private constructor(private val packages: Packages, private val statuses: List<JsonElement>) {
    constructor() : this(Packages(null, null, null), emptyList())

    /** The answers to /skServer/plugins and /skServer/webapps. */
    fun withLists(plugins: JsonElement, webapps: JsonElement) = copy(packages = Packages(plugins.array, webapps.array, packages.store))

    /** The answer to /skServer/appstore/available. */
    fun withStore(store: JsonElement) = copy(packages = Packages(packages.plugins, packages.webapps, Store.from(store, before = null)))

    /** A plugin's options once they are saved, until the server lists its plugins again. */
    fun withOptions(pluginId: String, options: JsonObject) = copy(packages = Packages(
        packages.plugins?.map { if (it["id"].string == pluginId && it is JsonObject) JsonObject(it + ("data" to options)) else it },
        packages.webapps, packages.store,
    ))

    /** After an event from the server. */
    fun hear(event: JsonElement): Plugins {
        val data = event["data"] ?: return this
        return when (event["type"].string) {
            "PROVIDERSTATUS" -> copy(statuses = data.array)
            // It leaves out what can be installed, so what was known about a package stays.
            "APP_STORE_CHANGED" -> copy(packages = Packages(packages.plugins, packages.webapps, Store.from(data, before = packages.store)))
            else -> this
        }
    }

    /** The server hasn't said yet what is installed. */
    val isPending get() = packages.plugins == null

    /** Every package that is installed or changing, by name, with what each plugin says now. */
    val all: List<Plugin> by lazy {
        val statusOf = statuses.filter { it["statusType"].string == "plugin" }.associateBy { it["id"].string }
        packages.list.map { found ->
            val status = found.installed?.pluginId?.let(statusOf::get) ?: return@map found
            found.copy(installed = found.installed.copy(status = Plugin.Status(
                status["message"].string, status["type"].string == "error", status["lastError"].string, status["lastErrorTimeStamp"].string,
            )))
        }
    }

    val installed: List<Plugin> by lazy { all.filter { it.installed != null } }

    /** Those being installed, updated or removed, and those that were until Signal K restarts. */
    val changed: List<Plugin> by lazy { all.filter { it.change != null } }

    /** Finds among the installed ones and the ones on their way, by name, short line, description, keywords and author. */
    val search: TextSearch<Plugin> by lazy {
        TextSearch(
            installed + changed.filter { it.installed == null },
            { SearchText(it.name, it.line, (listOf(it.id, it.about, it.author) + it.keywords + it.category?.let(StarterSet.categories::getOrNull).orEmpty()).joinToString(" "), it.id) },
            { if (it.inStarterSet) 1.0 else 0.0 },
        )
    }

    /** Plugins under one heading of the installed list. */
    data class Group(val title: String, val plugins: List<Plugin>, /** Whether each row says how its plugin is doing, in place of what it does. */ val saysStatus: Boolean)

    /** The installed list for a search and a filter, without the headings that have nothing under them. */
    fun groups(query: String, filter: PluginFilter): List<Group> {
        val found = search.find(query).filter(filter::matches)
        val (new, rest) = found.partition { it.installed == null }
        val (needSetup, others) = rest.partition { it.installed?.state == Plugin.State.SETUP }
        return listOf(Group("New", new, saysStatus = false), Group("Needs setup", needSetup, saysStatus = true), Group("Installed", others, saysStatus = true))
            .filter { it.plugins.isNotEmpty() }
    }

    /** What the server last said, with the list made of it once and kept. */
    private class Packages(val plugins: List<JsonElement>?, val webapps: List<JsonElement>?, val store: Store?) {
        val list: List<Plugin> by lazy {
            fun named(list: List<JsonElement>?, key: String) = list.orEmpty().mapNotNull { one -> (one as? JsonObject)?.let { found -> found[key].string?.let { it to found } } }.toMap()
            val pluginOf = named(plugins, "packageName")
            val webappOf = named(webapps, "name")
            val names = Collator.getInstance().apply { strength = Collator.PRIMARY }
            (pluginOf.keys + webappOf.keys + store?.entries?.keys.orEmpty() - HIDDEN)
                .map { plugin(it, store?.entries?.get(it), pluginOf[it], webappOf[it]) }
                .sortedWith { a, b -> names.compare(a.name, b.name) }
        }

        private fun plugin(id: String, entry: JsonObject?, plugin: JsonObject?, webapp: JsonObject?): Plugin {
            val starter = StarterSet.entries[id]
            val about = entry["description"].words ?: plugin["description"].words ?: webapp["description"].words ?: ""
            val name = BoatApp.nameOf(id, entry["displayName"].words ?: webapp["signalk"]["displayName"].words, plugin["name"].string)
            // An empty version is one the server has, and still says that nothing is installed.
            val version = (plugin["version"].string ?: webapp["version"].string ?: store?.installed?.get(id))?.ifEmpty { null }
            val update = store?.updates?.get(id)
            val isBlocked = update["updateDisabled"].bool == true
            return Plugin(
                id, name,
                line = starter?.line ?: lineOf(about, name),
                category = starter?.category ?: entry["categories"].array.firstNotNullOfOrNull { CATALOG_CATEGORIES[it.string] },
                inStarterSet = starter != null,
                // The server only serves a plugin's own files once it has started with it.
                icon = entry["installedIconUrl"].words?.takeIf { version != null } ?: iconOf(webapp) ?: entry["appIcon"].words,
                author = entry["author"].string.orEmpty().replace(Regex("\\s*[<(].*$"), ""),
                about = about,
                keywords = entry["keywords"].array.mapNotNull { it.string }.filter { !it.startsWith("signalk-") },
                deprecated = if (entry["deprecated"].bool == true) entry["deprecationMessage"].string.orEmpty() else null,
                installed = version?.let {
                    Plugin.Installed(
                        version,
                        isBundled = plugin["bundled"].bool ?: (id in BUNDLED_WEBAPPS),
                        plugin = plugin,
                        state = plugin?.let(::stateOf),
                        cantRun = plugin["type"].string == "wasm" && plugin["state"].string == "disabled",
                        status = plugin["statusMessage"].words?.let { Plugin.Status(it) },
                        update = update["version"].words.takeIf { !isBlocked },
                        blockedUpdate = update["version"].words.takeIf { isBlocked },
                    )
                },
                change = store?.changing?.get(id)?.let { changeOf(it, isInstalled = version != null) },
            )
        }
    }

    /** What the store says about the packages that are installed or changing. All of it is over a megabyte. */
    private class Store(
        /** Everything it says about each package, by name. */
        val entries: Map<String, JsonObject>,
        /** The version of each that is installed, from servers that say. */
        val installed: Map<String, String?>,
        val updates: Map<String, JsonObject>,
        val changing: Map<String, JsonObject>,
    ) {
        companion object {
            fun from(store: JsonElement, before: Store?): Store {
                fun list(name: String) = store[name].array.mapNotNull { one -> (one as? JsonObject)?.let { entry -> entry["name"].string?.let { it to entry } } }
                val installed = list("installed")
                val changing = list("installing")
                val kept = (installed + changing).mapTo(mutableSetOf()) { it.first }
                val entries = before?.entries.orEmpty().filterKeys { it in kept }.toMutableMap()
                for ((id, entry) in list("available").filter { it.first in kept } + installed + changing) entries[id] = JsonObject(entries[id].orEmpty() + entry)
                return Store(entries, installed.associate { (id, entry) -> id to entry["installedVersion"].string }, list("updates").toMap(), changing.toMap())
            }
        }
    }

    private companion object {
        /** Not plugins: the standard admin UI, which this app stands in for, and Signal K itself, which the store lists among what is changing while it updates. */
        val HIDDEN = setOf("@signalk/server-admin-ui", "signalk-server")
        /** The server reports which plugins it comes with, but not web apps. */
        val BUNDLED_WEBAPPS = setOf("@signalk/instrumentpanel")

        /** Only the catalog's specific categories match one of ours. The rest, such as "Utility", say nothing useful. */
        val CATALOG_CATEGORIES = mapOf(
            "Chart Plotters" to 0, "Plotter Extensions" to 0, "AIS" to 2, "Weather" to 3, "Instruments" to 4, "Cloud" to 7, "Notifications" to 8,
            "Digital Switching" to 8, "NMEA 2000" to 9, "NMEA 0183" to 9, "Database & History" to 9,
        )

        /** Text that says something. */
        val JsonElement?.words get() = string?.ifEmpty { null }

        fun stateOf(plugin: JsonObject): Plugin.State {
            if (plugin["data"]["enabled"].bool == true) return Plugin.State.ON
            val hasSettings = plugin["schema"]["properties"].fields.isNotEmpty()
            // What comes with the server is there whether or not anyone means to use it.
            val isNew = hasSettings && plugin["bundled"].bool != true && plugin["data"]["configuration"].let { it == null || it is JsonNull }
            return if (isNew) Plugin.State.SETUP else Plugin.State.OFF
        }

        fun changeOf(entry: JsonObject, isInstalled: Boolean): PluginChange {
            fun has(field: String) = entry[field].bool == true
            val kind = when {
                has("isRemove") || has("isRemoving") -> PluginChange.Kind.UNINSTALL
                isInstalled -> PluginChange.Kind.UPDATE
                else -> PluginChange.Kind.INSTALL
            }
            val step = when {
                has("isWaiting") -> PluginChange.Step.WAITING
                has("isInstalling") || has("isRemoving") -> PluginChange.Step.WORKING
                has("installFailed") -> PluginChange.Step.FAILED
                else -> PluginChange.Step.DONE
            }
            return PluginChange(step, kind, entry["pendingVersion"].string)
        }

        fun iconOf(webapp: JsonObject?) = webapp["signalk"]["appIcon"].words?.let { "/${webapp["name"].string}/${it.replace(Regex("^\\.?/"), "")}" }

        val START = Regex("^(an? |the )?(signal ?k )?(node )?(server )?(plugin|webapp)( (that|to|which))[:\\s-]+", RegexOption.IGNORE_CASE)

        fun capital(text: String) = text.replaceFirstChar { it.uppercase() }

        /** "Signal K plugin that logs trips" becomes "Logs trips". Anything that wouldn't read as a sentence is left alone. */
        fun shorten(about: String) = capital(BoatApp.withoutPrefix(about.trim().replace(Regex("\\s+"), " ").replace(START, "")))

        /** Without case, accents, spaces or punctuation, so that "Node-RED" and "Node red." are the same. */
        fun bare(text: String) = Normalizer.normalize(text, Normalizer.Form.NFD).replace(Regex("[^\\p{L}\\p{N}]"), "").lowercase()

        /** What a plugin does, in a line under its name. One that only says the name again says nothing. */
        fun lineOf(about: String, name: String) = shorten(about).let { if (bare(it) == bare(name)) "" else it }
    }
}

/** Where the web UI has a plugin's page, or one of the pages under it. */
fun pluginPage(id: String, page: String? = null) = "/plugins/${webPart(id)}" + page?.let { "/$it" }.orEmpty()
