package io.openwaters.signalk.core

/** The boat's settings, as an admin sees them listed. The web's `settingsGroups` lists the same ones, and the contract compares them. */
object BoatSettings {
    /** @param hasVersion starts with Signal K's version. Restarting it comes after every group. */
    data class Group(val title: String?, val pages: List<Page>, val hasVersion: Boolean = false)

    /** A page the web UI has. The app opens it there, unless it draws the page itself. */
    data class Page(val title: String, val address: String)

    /** Where the web UI has Signal K's version and its update. */
    const val VERSION_PAGE = "/settings/server?setting=version"

    /**
     * @param version Signal K's, once it is known.
     * @param installed what is installed, in the order it is listed. A web app without a plugin has no settings on the boat.
     */
    fun groups(isSecure: Boolean, version: String?, installed: List<Plugin> = emptyList()): List<Group> {
        fun page(title: String, name: String) = Page(title, "/settings/$name")
        val plugins = installed.filter { it.installed?.plugin != null }.map { Page(it.name, pluginPage(it.id)) }
        return listOfNotNull(
            Group(null, listOfNotNull(page("Boat", "boat"), page("GPS antennas", "antennas"), page("Background", "background").takeIf { isSecure })),
            Group("People and devices", listOfNotNull(
                page("Users", "users").takeIf { isSecure }, page("Devices", "devices").takeIf { isSecure }, page("Security", "security"),
            )),
            Group("Data", listOfNotNull(
                page("Connections", "connections"), page("Source priority", "priority"), page("Data timeouts", "timeouts"), page("Units", "units"),
                page("History", "history").takeIf { saysWhoKeepsHistory(version) },
            )),
            Group("Server", listOf(
                page("Network", "network"), page("Server log", "server-log"), page("Data logs", "data-logs"), page("Backups", "backups"),
                page("Server features", "features"),
            ), hasVersion = true),
            Group("Plugins", plugins).takeIf { plugins.isNotEmpty() },
        )
    }

    /** Signal K says which plugins keep history since 2.31, its test versions included. */
    private fun saysWhoKeepsHistory(version: String?): Boolean {
        val (major, minor) = version.orEmpty().split('.').take(2).mapNotNull { it.toIntOrNull() }.takeIf { it.size == 2 } ?: return true
        return major > 2 || major == 2 && minor >= 31
    }
}
