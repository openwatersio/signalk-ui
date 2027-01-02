package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** What is installed in a package, which is only a web app without a [plugin]. */
internal fun installed(id: String, name: String, plugin: JsonObject? = JsonObject(emptyMap())) = Plugin(
    id, name, line = "", category = null, inStarterSet = false, icon = null, author = "", about = "", keywords = emptyList(), deprecated = null,
    installed = Plugin.Installed("1.0.0", isBundled = false, plugin, state = null, cantRun = false, status = null, update = null, blockedUpdate = null), change = null,
)

class SettingsTest {
    /** Releases before the boat had a page of its own have the version on the first page, and later ones send it on. */
    @Test fun opensTheVersionInAnyRelease() =
        assertEquals("/ui/#/settings?setting=version", BoatApp.page(BoatSettings.VERSION_PAGE, "Settings", hasWebUI = true).open)

    @Test fun saysWhetherSignalKIsCurrent() {
        fun line(store: String) = Housekeeping().withStore(Json.parseToJsonElement(store)).serverLine
        assertNull(Housekeeping().serverLine)
        assertNull(line("""{"installing":[],"storeAvailable":false}"""))
        assertEquals("Up to date", line("""{"installing":[]}"""))
        fun offered(how: String) = line("""{"installing":[],"serverUpdate":"2.40.0",$how}""")
        assertEquals("Version 2.40.0 is available", offered(""""canUpdateServer":true"""))
        assertEquals("Version 2.40.0 is available. Update the Docker image to get it.", offered(""""canUpdateServer":false,"isInDocker":true"""))
        assertEquals("Version 2.40.0 is available. Update it the way it was installed.", offered(""""canUpdateServer":false"""))
        fun during(step: String) = line("""{"installing":[{"name":"signalk-server"$step}],"serverUpdate":"2.40.0"}""")
        assertEquals("Updating…", during(""","isInstalling":true"""))
        assertEquals("Version 2.40.0 is installed. Restart Signal K to use it.", during(""))
        assertEquals("Version 2.40.0 didn’t install. The server log says why.", during(""","installFailed":true"""))
    }

    @Test fun listsThePluginsWithoutTheWebApps() {
        val all = listOf(installed("@x/b", "Bilge"), installed("an-app", "An app", plugin = null))
        assertEquals(BoatSettings.Group("Plugins", listOf(BoatSettings.Page("Bilge", "/plugins/%40x%2Fb"))), BoatSettings.groups(isSecure = true, null, all).last())
        assertEquals("Server", BoatSettings.groups(isSecure = true, null, all.drop(1)).last().title)
    }

    @Test fun opensOnePageOfTheWebUI() {
        assertEquals("/ui/#/settings/history", BoatApp.page("/settings/history", "Settings", hasWebUI = true).open)
        assertEquals("/admin/", BoatApp.page("/settings/history", "Settings", hasWebUI = false).open)
    }

    /** Every release of the web UI has plugins under this address, or sends it on. */
    @Test fun opensPluginsInAnyRelease() {
        assertEquals("/ui/#/addons/updates", BoatApp.page("/plugins/updates", "Plugins", hasWebUI = true).open)
        assertEquals("/ui/#/addons/%40a%2Fb", BoatApp.page("/plugins/%40a%2Fb", "Plugins", hasWebUI = true).open)
    }
}
