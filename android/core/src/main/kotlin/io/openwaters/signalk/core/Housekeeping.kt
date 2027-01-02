package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement
import java.net.URLEncoder

/** One thing in Signal K itself that needs an admin, and the web page where that happens. */
data class Notice(
    val id: String,
    val kind: Kind,
    val title: String,
    val line: String?,
    /** The web UI's address for it. */
    val page: String,
) {
    enum class Kind { INSTALLS, FAILING, UPDATES, HISTORY }

    /** Whether an admin can take it out of sight. The others go once they are dealt with. */
    val canDismiss get() = kind == Kind.INSTALLS || kind == Kind.FAILING
}

/** What Signal K itself needs an admin for, worked out from what the server says. Each part is missing until it has said. */
@ConsistentCopyVisibility
data class Housekeeping private constructor(
    private val listed: List<Listed>?,
    private val webapps: Map<String, Webapp>?,
    private val store: Store?,
    /** The store was asked and couldn't say, so nothing waits for its answer. */
    private val isStoreMissing: Boolean,
    internal val statuses: List<Status>?,
    private val history: History?,
    /** What admins have dismissed, by the names their notices go by. */
    val dismissed: Set<String>?,
    private val watch: FailureWatch?,
    /** Settings saved here that only take effect when Signal K restarts, by the name the web has for each. */
    private val saved: List<String> = emptyList(),
    /** Whether a copy of the last backup that was put back failed, whoever asked for it. */
    private val hasRestoreFailed: Boolean = false,
    /** Whether an earlier backup already waited for a restart when the last one was put back. */
    private val hadRestored: Boolean = false,
) {
    constructor() : this(null, null, null, false, null, null, null, null)

    // What the server says

    fun withPlugins(plugins: JsonElement) = copy(listed = plugins.array.mapNotNull(Listed::from))
    fun withWebapps(webapps: JsonElement) = copy(webapps = webapps.array.mapNotNull(Webapp::from).associateBy { it.id })
    /** The whole store, or nothing when it couldn't be read. */
    fun withStore(store: JsonElement?) = if (store == null) copy(isStoreMissing = true) else copy(store = Store.from(store))
    fun withDismissed(names: Set<String>) = copy(dismissed = names)
    fun dismissing(id: String, isDismissed: Boolean) = copy(dismissed = dismissed.orEmpty().let { if (isDismissed) it + id else it - id })

    /** After an event from the server. */
    fun hear(event: JsonElement): Housekeeping {
        val data = event["data"] ?: return this
        return when (event["type"].string) {
            "PROVIDERSTATUS" -> copy(statuses = data.array.mapNotNull(Status::from))
            "HISTORYPROVIDERS" -> copy(history = History.from(data))
            // It leaves out what can be installed. Before that is known, the answer on its way says all of this too.
            "APP_STORE_CHANGED" -> copy(store = store?.let { Store.from(data, it.names, it.isOffline) })
            "RESTORESTATUS" -> hear(RestoreStatus.of(data))
            else -> this
        }
    }

    /** The server says that a restore is complete before or after it says that it failed. */
    private fun hear(restore: RestoreStatus) = when {
        restore.isCopying -> copy(hasRestoreFailed = false, hadRestored = RESTORED in saved)
        restore.isError -> copy(hasRestoreFailed = true, saved = if (hadRestored) saved else saved - RESTORED)
        restore.isComplete && !hasRestoreFailed -> needsRestart(RESTORED)
        else -> this
    }

    fun needsRestart(name: String) = copy(saved = saved - name + name)

    /** Signal K has started again, which finished every change that waited for it. */
    fun restarted() = copy(store = store?.copy(changing = emptyMap()), saved = emptyList())

    // Failing plugins

    /** Looks at which plugins fail, which is done every few seconds. */
    fun look(now: Long): Housekeeping {
        if (!hasPlugins || statuses == null) return this
        val on = packages.mapNotNullTo(mutableSetOf()) { it.installed?.takeIf { it.isOn }?.plugin }
        return copy(watch = FailureWatch.after(watch, statuses, on::contains, now))
    }

    /** Nobody was watching for a while. */
    fun resume(now: Long) = copy(watch = watch?.resume(now))

    /** What was dismissed and is over, so that the next time is news. */
    fun over(now: Long): Set<String> {
        if (!hasPlugins || dismissed == null) return emptySet()
        val recovered = watch?.recovered(now).orEmpty()
        return dismissed.filterTo(mutableSetOf()) { isOver(it, recovered, hasStore = store?.isOffline == false) }
    }

    internal fun isOver(name: String, recovered: Set<String>, hasStore: Boolean): Boolean {
        val found = packages.find { it.id == name.substringAfter(' ') }
        return when (name.substringBefore(' ')) {
            "error" -> found?.installed == null || found.installed.plugin in recovered
            "cantRun" -> found?.installed?.cantRun != true
            // Only the store knows of installs, and without the internet it can leave them out.
            else -> hasStore && found?.change?.step != Step.FAILED
        }
    }

    /** Whether anything is wrong, dismissed or not, so that a dismissal somewhere else matters here. */
    val hasFailures get() = failures(watch?.failing.orEmpty()).isNotEmpty()

    // What to say

    val notices: List<Notice> by lazy { notices(watch?.failing.orEmpty()) }

    internal fun notices(reported: Set<String>): List<Notice> {
        // Until it is known what was dismissed, it could be all of them.
        val failures = if (dismissed == null) emptyList() else failures(reported).filter { it.id !in dismissed }
        return failures + listOfNotNull(serverUpdate(), updates(), lostHistory())
    }

    private fun failures(reported: Set<String>) = packages.flatMap { found ->
        val (id, name) = found
        val isServer = id == SERVER_PACKAGE
        val page = if (isServer) SERVER_PAGE else "/plugins/${webPart(id)}"
        listOfNotNull(
            found.change?.takeIf { it.step == Step.FAILED }?.let {
                if (isServer) Notice("change $id", Notice.Kind.INSTALLS, "Couldn’t update Signal K", "The server log says why", page)
                else Notice("change $id", Notice.Kind.INSTALLS, "Couldn’t ${it.kind} $name", "Its page says what went wrong", page)
            },
            if (found.installed?.cantRun == true) Notice("cantRun $id", Notice.Kind.FAILING, "$name can’t run", "WebAssembly is disabled", page) else null,
            found.installed?.takeIf { it.isOn && it.plugin in reported }?.let { installed ->
                val status = statuses?.findLast { it.isPlugin && it.id == installed.plugin }
                // Between two tries it says something else.
                val line = if (status?.isError == true) status.message else status?.lastError
                Notice("error $id", Notice.Kind.FAILING, "$name has a problem", line, page)
            },
        )
    }

    private fun serverUpdate() = store?.serverUpdate?.let { Notice("server", Notice.Kind.UPDATES, "Signal K has an update", "Version $it", SERVER_PAGE) }

    /** Whether Signal K itself has an update, or how installing it goes. Missing until its store can say. */
    val serverLine: String? get() {
        if (store == null || store.isOffline) return null
        val next = store.serverUpdate ?: return "Up to date"
        return when (packages.find { it.id == SERVER_PACKAGE }?.change?.step) {
            Step.WAITING, Step.WORKING -> "Updating…"
            Step.DONE -> "Version $next is installed. Restart Signal K to use it."
            Step.FAILED -> "Version $next didn’t install. The server log says why."
            null -> "Version $next is available" + when {
                store.canUpdateServer -> ""
                store.isInDocker -> ". Update the Docker image to get it."
                else -> ". Update it the way it was installed."
            }
        }
    }

    private fun updates(): Notice? {
        // One that failed can be tried again. One on its way, or waiting for a restart, is no longer news.
        val all = packages.filter { it.installed?.hasUpdate == true && (it.change == null || it.change.step == Step.FAILED) }.map { it.name }
        if (all.isEmpty()) return null
        return Notice("updates", Notice.Kind.UPDATES, if (all.size == 1) "1 plugin has an update" else "${all.size} plugins have updates", listNames(all), "/plugins/updates")
    }

    private fun lostHistory(): Notice? {
        val chosen = history?.chosen?.takeIf { !history.isChosenAvailable } ?: return null
        fun nameOf(id: String) = packages.find { it.installed != null && it.installed.plugin == id }?.name
        // One that was uninstalled isn't coming back. Without the list, a warning about one that is beats silence about it.
        val lost = nameOf(chosen) ?: chosen.takeIf { !hasPlugins } ?: return null
        val line = history.inUse?.let { "${nameOf(it) ?: it} is answering for now" } ?: "Nothing else can answer"
        return Notice("history", Notice.Kind.HISTORY, "$lost isn’t keeping history", line, "/settings/history")
    }

    /** What a restart would finish. One would cut off a change on its way, so there is nothing until all of them are over. */
    val waitingForRestart: String? by lazy {
        val names = if (isChanging) emptyList()
        else packages.filter { it.change?.step == Step.DONE }.map { if (it.id == SERVER_PACKAGE) "Signal K" else it.name } + saved
        when {
            names.isEmpty() -> null
            names.size > MOST_NAMES -> listNames(names.take(MOST_NAMES - 1) + "${names.size - MOST_NAMES + 1} more")
            else -> listNames(names)
        }
    }

    /** Whether something is being installed or removed, or waits its turn. */
    val isChanging get() = packages.any { it.change?.step == Step.WORKING || it.change?.step == Step.WAITING }

    private val hasPlugins get() = listed != null && webapps != null

    /** Signal K hasn't said yet what there is. */
    val isPending get() = !hasPlugins || store == null && !isStoreMissing || dismissed == null || watch == null

    /** The plugins that report an error which hasn't lasted long enough to be a notice. */
    val checking: String?
        get() {
            val early = watch?.undecided.orEmpty()
            return packages.filter { it.installed?.isOn == true && it.installed.plugin in early && dismissed?.contains("error ${it.id}") == false }
                .map { it.name }.ifEmpty { null }?.let(::listNames)
        }

    // Packages

    /** What the server knows about each package it has, or that is changing, by name. */
    private val packages: List<Package> by lazy {
        val plugins = listed.orEmpty().associateBy { it.packageName }
        val ids = plugins.keys + webapps.orEmpty().keys + store?.installed.orEmpty().keys + store?.changing.orEmpty().keys - "@signalk/server-admin-ui"
        ids.map { id ->
            val plugin = plugins[id]
            val webapp = webapps?.get(id)
            val isInstalled = !(plugin?.version ?: webapp?.version ?: store?.installed?.get(id)).isNullOrEmpty()
            Package(
                id, BoatApp.nameOf(id, store?.names?.get(id)?.ifEmpty { null } ?: webapp?.displayName, plugin?.name),
                if (isInstalled) Installed(plugin?.id, plugin?.isOn == true, plugin?.cantRun == true, id in store?.updates.orEmpty()) else null,
                store?.changing?.get(id)?.let { Change(if (it.isRemoval) "uninstall" else if (isInstalled) "update" else "install", it.step) },
            )
        }.sortedBy { BoatApp.plain(it.name) }
    }

    private data class Package(val id: String, val name: String, val installed: Installed?, val change: Change?)

    private data class Installed(
        /** The plugin's own ID, which its package doesn't share. Missing for a web app. */
        val plugin: String?,
        val isOn: Boolean,
        /** A WebAssembly plugin on a server with WebAssembly turned off. */
        val cantRun: Boolean,
        val hasUpdate: Boolean,
    )

    private data class Change(val kind: String, val step: Step)
    private enum class Step { WAITING, WORKING, DONE, FAILED }

    private data class Listed(val id: String, val packageName: String, val name: String?, val version: String?, val isOn: Boolean, val cantRun: Boolean) {
        companion object {
            fun from(plugin: JsonElement): Listed? = Listed(
                plugin["id"].string ?: return null, plugin["packageName"].string ?: return null, plugin["name"].string, plugin["version"].string,
                isOn = plugin["data"]["enabled"].bool == true,
                cantRun = plugin["type"].string == "wasm" && plugin["state"].string == "disabled",
            )
        }
    }

    private data class Webapp(val id: String, val version: String?, val displayName: String?) {
        companion object {
            fun from(webapp: JsonElement): Webapp? = Webapp(webapp["name"].string ?: return null, webapp["version"].string, webapp["signalk"]["displayName"].string)
        }
    }

    /** The parts of the store that notices need. The whole of it is over a megabyte. */
    private data class Store(
        /** What each package calls itself. */
        val names: Map<String, String>,
        /** The version of each that is installed, from servers that say. */
        val installed: Map<String, String?>,
        val updates: Set<String>,
        val changing: Map<String, Changing>,
        val serverUpdate: String?,
        /** Whether Signal K can install that itself. */
        val canUpdateServer: Boolean,
        val isInDocker: Boolean,
        /** Without the internet it can leave out what is installing. */
        val isOffline: Boolean,
    ) {
        data class Changing(val isRemoval: Boolean, val step: Step)

        companion object {
            fun from(store: JsonElement, known: Map<String, String> = emptyMap(), isOffline: Boolean = store["storeAvailable"].bool == false): Store {
                fun entries(list: String) = store[list].array.mapNotNull { entry -> entry["name"].string?.let { it to entry } }
                return Store(
                    names = known + listOf("available", "installed", "installing").flatMap(::entries).mapNotNull { (id, entry) -> entry["displayName"].string?.let { id to it } },
                    installed = entries("installed").associate { (id, entry) -> id to entry["installedVersion"].string },
                    updates = entries("updates").filter { (_, entry) -> entry["updateDisabled"].bool != true && !entry["version"].string.isNullOrEmpty() }.mapTo(mutableSetOf()) { it.first },
                    changing = entries("installing").associate { (id, entry) ->
                        fun has(field: String) = entry[field].bool == true
                        id to Changing(
                            isRemoval = has("isRemove") || has("isRemoving"),
                            step = when {
                                has("isWaiting") -> Step.WAITING
                                has("isInstalling") || has("isRemoving") -> Step.WORKING
                                has("installFailed") -> Step.FAILED
                                else -> Step.DONE
                            },
                        )
                    },
                    serverUpdate = store["serverUpdate"].string?.ifEmpty { null },
                    canUpdateServer = store["canUpdateServer"].bool == true,
                    isInDocker = store["isInDocker"].bool == true,
                    isOffline = isOffline,
                )
            }
        }
    }

    internal data class Status(
        val id: String,
        val isPlugin: Boolean,
        val isConnection: Boolean,
        val isError: Boolean,
        val message: String?,
        /** The error before what it says now. */
        val lastError: String?,
    ) {
        companion object {
            fun from(status: JsonElement): Status? = Status(
                status["id"].string ?: return null, status["statusType"].string == "plugin", status["statusType"].string == "provider",
                status["type"].string == "error", status["message"].string, status["lastError"].string,
            )
        }
    }

    private data class History(
        /** The plugin answering now. */
        val inUse: String?,
        /** The one an admin chose, which may not be running. */
        val chosen: String?,
        val isChosenAvailable: Boolean,
    ) {
        companion object {
            fun from(history: JsonElement) = History(
                history["defaultId"].string?.ifEmpty { null }, history["configuredId"].string?.ifEmpty { null }, history["configuredAvailable"].bool == true,
            )
        }
    }

    private companion object {
        const val SERVER_PACKAGE = "signalk-server"

        const val SERVER_PAGE = BoatSettings.VERSION_PAGE
        const val MOST_NAMES = 4
        const val RESTORED = "Restored backup"

        /** "A", "A and B" or "A, B, and C", as the web lists them. */
        fun listNames(names: List<String>) =
            if (names.size < 3) names.joinToString(" and ") else names.dropLast(1).joinToString(", ") + ", and " + names.last()
    }
}

/** As the web writes it in an address. */
fun webPart(text: String) = URLEncoder.encode(text, "UTF-8").replace("+", "%20").replace("%21", "!").replace("%27", "'")
    .replace("%28", "(").replace("%29", ")").replace("%7E", "~")

/**
 * Which plugins have failed for long enough to tell someone. The server doesn't say when a failure began, so both that and how
 * long one has worked are timed from when this device first saw it.
 */
internal data class FailureWatch(private val plugins: Map<String, Watched>) {
    internal data class Watched(
        /** When it was first seen failing. Missing once it has worked for a while. */
        val failingSince: Long?,
        val isFailing: Boolean,
        /** When it was first seen working since it last failed. */
        val workingSince: Long? = null,
    )

    /** Nobody was watching, so the times start again. What was failing still counts. */
    fun resume(now: Long) = FailureWatch(plugins.mapValues { (_, one) -> one.copy(failingSince = one.failingSince?.let { now }, workingSince = one.workingSince?.let { now }) })

    val failing get() = plugins.filterValues { it.isFailing }.keys
    /** Those that reported an error too recently to say whether it lasts, or whether it is over. */
    val undecided get() = plugins.filterValues { !it.isFailing && it.failingSince != null }.keys
    fun recovered(now: Long) = plugins.filterValues { it.workingSince != null && now - it.workingSince >= RECOVERED_MS }.keys

    companion object {
        /** Starting up and a dropped connection both look like a failure for a moment. */
        private const val FAILING_MS = 60_000L
        /** How long it has to work before failing again is news to someone who dismissed it. */
        private const val RECOVERED_MS = 600_000L

        /** One that is off is neither failing nor working. */
        fun after(before: FailureWatch?, statuses: List<Housekeeping.Status>, isOn: (String) -> Boolean, now: Long) =
            FailureWatch(statuses.filter { it.isPlugin && isOn(it.id) }.associate { status ->
                val last = before?.plugins?.get(status.id)
                status.id to if (status.isError) {
                    val since = last?.failingSince ?: now
                    Watched(since, last?.isFailing == true || now - since >= FAILING_MS)
                } else {
                    val since = last?.workingSince ?: now
                    // One that keeps trying says it is connecting between failures.
                    val isBrief = now - since < FAILING_MS
                    Watched(last?.failingSince.takeIf { isBrief }, isBrief && last?.isFailing == true, since)
                }
            })
    }
}
