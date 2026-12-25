package io.openwaters.signalk.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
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
    companion object {
        /** Where the web UI answers while it is on. */
        const val WEB_UI = "/ui/"

        /** The web UI, and the one it stands in for. */
        private val HIDDEN = setOf("signalk-ui", "@signalk/server-admin-ui")

        /** The web's Settings, which stand in until the app has its own. Without the web UI, they are in the stock one. */
        fun settings(hasWebUI: Boolean) =
            BoatApp("settings", "Settings", icon = null, open = if (hasWebUI) "$WEB_UI#/settings" else "/admin/")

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

        private fun plain(text: String) = Normalizer.normalize(text, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase()

        private fun nameOf(id: String, displayName: String?) =
            appNames[id]
                ?: displayName?.trim()?.replace(Regex("\\s+"), " ")?.replace(PREFIX, "")?.ifEmpty { null }
                ?: id.replace(Regex("^@[^/]+/"), "").removePrefix("signalk-").replace(Regex("-(plugin|signalk)$"), "")
                    .replace(Regex("[-_]+"), " ").replaceFirstChar { it.uppercase() }

        /**
         * The apps on Home, in order: this person's arrangement, the boat's, or every app until someone arranges them. Several
         * pages can be saved, and this has the apps of all of them, from first to last.
         *
         * @param own and [boat] what each keeps under `home` in the server's application data.
         */
        fun shown(installed: List<BoatApp>, own: JsonElement?, boat: JsonElement?): List<BoatApp> {
            val pages = own["pages"] as? JsonArray ?: boat["pages"] as? JsonArray ?: return installed
            // An ID belongs to the first thing that has it, whatever its kind and page.
            return pages.flatMap { it["items"].array }.filter { it["id"].string != null && it["type"].string != null }.distinctBy { it["id"].string }
                // The web can show an app in place on a page. Here that is its icon.
                .mapNotNull { if (it["type"].string == "app") it["id"].string else if (it["type"].string == "frame") it["app"].string else null }
                .distinct().mapNotNull { id -> installed.find { it.id == id } }
        }
    }
}
