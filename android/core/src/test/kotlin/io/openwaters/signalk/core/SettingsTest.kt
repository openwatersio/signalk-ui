package io.openwaters.signalk.core

import org.junit.Assert.assertEquals
import org.junit.Test

class SettingsTest {
    @Test fun openInTheWebUI() = assertEquals("/ui/#/settings", BoatApp.settings(hasWebUI = true).open)

    @Test fun openInTheStockUIWithoutIt() = assertEquals("/admin/", BoatApp.settings(hasWebUI = false).open)
}
