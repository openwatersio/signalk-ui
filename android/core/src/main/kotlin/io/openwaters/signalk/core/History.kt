package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonElement

/** Which plugins can answer questions about the past, as the server says it. They go by the plugins' own IDs. */
data class HistoryProviders(
    val ids: List<String>,
    /** The one answering now. */
    val inUse: String?,
    /** The one an admin chose, which may not be running. */
    val chosen: String?,
    val isChosenAvailable: Boolean,
    /** How many times the server has said so, this one included. A page that misses one still sees that there was one. */
    val events: Int,
) {
    companion object {
        /**
         * @param data what comes with the server's event about them.
         * @param before what the server said last.
         */
        fun from(data: JsonElement, before: HistoryProviders?) = HistoryProviders(
            data["ids"].array.mapNotNull { it.string }, data["defaultId"].string?.ifEmpty { null }, data["configuredId"].string?.ifEmpty { null }, data["configuredAvailable"].bool == true,
            events = (before?.events ?: 0) + 1,
        )
    }
}

/**
 * The page where an admin chooses which plugin keeps history, in the words of the web's src/pages/HistoryPage.tsx.
 *
 * @param isListKnown whether [installed] is what the server has. Without it, a warning about a plugin that is installed beats silence about it.
 */
class HistoryChoice(val said: HistoryProviders, installed: List<Plugin>, isListKnown: Boolean) {
    /** @param plugin what is known of it, for the way to its page. */
    data class Provider(val id: String, val name: String, val isInstalled: Boolean, val plugin: Plugin?) {
        val isDisabled get() = plugin?.installed?.state == Plugin.State.OFF
        /** One that is enabled can be running and still not keep history. */
        val away get() = if (isDisabled) "isn’t running" else "isn’t keeping history"
    }

    private val named = { id: String ->
        val plugin = installed.find { it.installed?.pluginId == id }
        Provider(id, plugin?.name ?: id, isInstalled = plugin != null || !isListKnown, plugin)
    }

    val providers = said.ids.map(named)
    val inUse = said.inUse?.let(named)
    /** The one chosen, when it isn't there. It may not be installed any more. */
    val missing = said.chosen?.takeIf { !said.isChosenAvailable }?.let(named)

    /** The one chosen has just started, or is about to, and the server gives it a moment before it counts as missing. */
    val isStarting get() = said.chosen != null && said.isChosenAvailable && providers.isEmpty()

    /** With one to choose from there is nothing to change, unless it is standing in for another. */
    val canChange get() = providers.size > 1 || missing != null

    /** What the page says when nothing keeps history. */
    val noneTitle get() = if (missing?.isInstalled == true) "${missing.name} ${missing.away}" else "Nothing is keeping history"
    val noneText
        get() = when {
            missing?.isInstalled != true -> "Install a plugin that keeps history, and enable it."
            missing.isDisabled -> "Enable it to get history back. $NO_OTHER"
            else -> NO_OTHER
        }

    /** What the page says while another stands in for the one chosen. It starts with the name of one that is installed. */
    val standIn: String?
        get() {
            if (missing == null || inUse == null) return null
            if (!missing.isInstalled) return "The chosen plugin isn’t installed, so ${inUse.name} is in use for now. Choose one to keep."
            return "${missing.name} ${missing.away}, so ${inUse.name} is in use for now." + if (missing.isDisabled) " ${missing.name} takes over when it’s enabled." else ""
        }

    private companion object {
        const val NO_OTHER = "No other installed plugin keeps history."
    }
}
