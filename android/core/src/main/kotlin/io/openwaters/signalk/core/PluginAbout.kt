package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import java.net.URI

/** What the store says about one plugin beyond its entry in the list. The web's is src/plugins/About.tsx. */
class PluginAbout(detail: JsonElement?) {
    val checks = PluginChecks(detail)
    /** Whether its author wrote a description longer than the one line the list has. */
    val hasReadme = !detail["readme"].string.isNullOrEmpty()
    /** Whether its author wrote release notes. Without them the server lists version numbers, which Versions shows. */
    val hasChanges = detail["changelogFormat"].string == "markdown" && !detail["changelog"].string.isNullOrBlank()
    val website = PluginChecks.webAddress(detail["githubUrl"].string)
    /**
     * Pictures of it, which the list's entry may not have: the ones the boat serves itself where it has them. Signal K
     * 2.39.0 (its interfaces/appstore.js) names those in `installedScreenshotUrls` when the installed version is the
     * store's newest.
     */
    val screenshots: List<String>? = ((detail["installedScreenshotUrls"] as? JsonArray)?.takeIf { it.isNotEmpty() } ?: detail["screenshots"] as? JsonArray)?.mapNotNull { it.string }?.distinct()
    /** The packages it requires and the ones its author suggests, which the list's entry only names for a while after a search. */
    val requires = named(detail["requires"])
    val recommends = named(detail["recommends"])

    /** One line of the details: what it is and what it says, with where it leads when that is a web page. */
    data class Fact(val label: String, val value: String, val url: String? = null, val isProblem: Boolean = false)

    companion object {
        /** How the registry's tests went, in the words the list and the details share. */
        fun tests(plugin: Plugin) = plugin.starts?.let { if (it) "Installs and starts" else "Problems found" }

        /**
         * The details of a plugin, in the order of the web's page.
         *
         * @param about what the store says of it, when it has answered.
         * @param isPending whether the store is still being asked, when the list's word on the tests is held back.
         * @param date writes a day the way the person reads one.
         */
        fun facts(plugin: Plugin, about: PluginAbout?, isPending: Boolean, date: (String) -> String?): List<Fact> {
            val website = about?.website ?: plugin.website
            return listOfNotNull(
                // The list still knows how the registry's tests went when the details can't be loaded.
                tests(plugin)?.takeIf { about?.checks?.hasAny != true && !isPending }?.let { Fact("Checks", it, isProblem = plugin.starts == false) },
                plugin.author.takeIf { it.isNotEmpty() }?.let { Fact("Author", it) },
                plugin.updated?.let(date)?.let { Fact("Updated", it) },
                Fact("Version", plugin.installed?.version ?: plugin.version),
                plugin.installed?.blockedUpdate?.let { Fact("Newest version", "$it, but updates are disabled on this server") },
                plugin.kind?.let { Fact("Type", it.words + if (plugin.isWasm) ", built as WebAssembly" else "") },
                plugin.categories.takeIf { it.isNotEmpty() }?.let { Fact("Categories", it.joinToString(", ")) },
                Fact("Package", plugin.id, plugin.npm),
                website?.let { address -> hostOf(address)?.let { Fact("Website", it, address) } },
            )
        }

        /** The name of the computer an address is on, without the `www.` that says nothing. */
        fun hostOf(address: String) = runCatching { URI(address).host }.getOrNull()?.lowercase()?.removePrefix("www.")

        /** Packages as the store names them: each by its name, or as something that has one. */
        private fun named(list: JsonElement?) = list.array.orEmpty().mapNotNull { it.string ?: it["name"].string }

        /** What [plugin] names of one kind, by the list and by the store's answer about it, once each. */
        fun others(listed: List<String>, detailed: List<String>?) = (listed + detailed.orEmpty()).distinct()

        /** The pictures the boat itself serves, which are the ones the app can show: it asks nobody else for pictures. */
        fun onBoat(addresses: List<String>) = addresses.filter { it.startsWith("/") && !it.startsWith("//") }.distinct()
    }
}
