package io.openwaters.signalk.core

import org.junit.Assert.assertEquals
import org.junit.Test

class SettingsTest {
    @Test fun openInTheWebUI() = assertEquals("/ui/#/settings", BoatApp.settings(hasWebUI = true).open)

    @Test fun openInTheStockUIWithoutIt() = assertEquals("/admin/", BoatApp.settings(hasWebUI = false).open)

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
