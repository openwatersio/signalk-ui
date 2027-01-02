package io.openwaters.signalk

import androidx.compose.runtime.saveable.SaverScope
import io.openwaters.signalk.pages.Joining
import io.openwaters.signalk.pages.settingsScreen
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class NavigatorTest {
    private val inData = Navigator().apply {
        go(Place.DATA)
        open(Screen.Data("navigation"))
        open(Screen.Data("navigation.speedOverGround"))
    }

    @Test fun goingBackFromANewBoatChoosesAgain() {
        val navigator = Navigator()
        navigator.show("aurora")
        navigator.arrive("wren", last = "aurora", asks = true)
        navigator.chooseAgain(navigator.last)
        assertEquals(Screen.AddServer, navigator.current)
        navigator.show("aurora")
        assertEquals("The boat behind it is open again", Screen.AddServer, navigator.current)
    }

    @Test fun everyPlaceLeadsBackToHome() {
        assertEquals(
            listOf(Screen.Home, Screen.Data(""), Screen.Data("navigation"), Screen.Data("navigation.speedOverGround")),
            inData.behind,
        )
        repeat(3) { inData.back() }
        assertEquals(listOf<Screen>(Screen.Home), inData.behind)
    }

    @Test fun theAppDrawsSomePagesOfTheBoatsSettings() {
        assertEquals(Screen.Form("boat"), settingsScreen("/settings/boat"))
        assertEquals(Screen.Form("timeouts"), settingsScreen("/settings/timeouts"))
        assertEquals(Screen.Form("data-logs"), settingsScreen("/settings/data-logs"))
        assertEquals(Screen.Web("/settings/network"), settingsScreen("/settings/network"))
        assertEquals(Screen.Form("boat"), Screen.at(Screen.Form("boat").address))
    }

    @Test fun backFromADashboardLeadsToTheFirst() {
        val navigator = Navigator()
        navigator.goToDashboard("sailing")
        assertEquals(listOf(Screen.Home, Screen.Dashboard("sailing")), navigator.behind)
        navigator.open(Screen.App("kip"))
        navigator.go(Place.DATA)
        navigator.goToDashboard("sailing")
        assertEquals("It keeps its pages until it is touched again", Screen.App("kip"), navigator.current)
        navigator.goToDashboard("sailing")
        assertEquals(Screen.Dashboard("sailing"), navigator.current)
        navigator.go(Place.DATA)
        navigator.back()
        assertEquals("Back from another place leads to the first", listOf<Screen>(Screen.Home), navigator.behind)
        assertNull(navigator.dashboard)
    }

    @Test fun anotherDashboardClosesWhatWasOpenOnTheLast() {
        val navigator = Navigator()
        navigator.goToDashboard("sailing")
        navigator.open(Screen.App("kip"))
        navigator.goToDashboard("tanks")
        assertEquals(listOf(Screen.Home, Screen.Dashboard("tanks")), navigator.behind)
        val restored = Navigator.Saver.restore(with(Navigator.Saver) { SaverScope { true }.save(navigator) }!!)!!
        assertEquals("tanks", restored.dashboard)
        restored.go(Place.HOME)
        assertEquals(listOf<Screen>(Screen.Home), restored.behind)
    }

    @Test fun onAPhoneAPlaceOpensOverWhatIsShowing() {
        val navigator = Navigator().apply { opensOver = true }
        navigator.goToDashboard("sailing")
        navigator.open(Screen.App("kip"))
        navigator.go(Place.DATA)
        navigator.open(Screen.Data("navigation"))
        navigator.go(Place.NOTIFICATIONS)
        navigator.open(Screen.Alarm("mob"))
        val all = listOf(Screen.Home, Screen.Dashboard("sailing"), Screen.App("kip"), Screen.Data(""), Screen.Data("navigation"), Screen.Notifications, Screen.Alarm("mob"))
        assertEquals(all, navigator.behind)
        val restored = Navigator.Saver.restore(with(Navigator.Saver) { SaverScope { true }.save(navigator) }!!)!!
        assertEquals(all, restored.behind)
        for (left in all.size - 1 downTo 1) {
            restored.back()
            assertEquals(all.take(left), restored.behind)
        }
        // A place is open once, so going there again closes what was over it.
        navigator.go(Place.DATA)
        assertEquals(all.take(5), navigator.behind)
        navigator.goToDashboard("tanks")
        assertEquals(listOf(Screen.Home, Screen.Dashboard("tanks")), navigator.behind)
        navigator.go(Place.DATA)
        assertEquals("It starts over", Screen.Data(""), navigator.current)
        navigator.showNotifications("wren", "mob")
        assertEquals(listOf(Screen.Home, Screen.Dashboard("tanks"), Screen.Data(""), Screen.Notifications, Screen.Alarm("mob")), navigator.behind)
        navigator.show("aurora")
        assertEquals("Another boat has none of it", listOf(Screen.Home, Screen.Notifications), navigator.behind)
    }

    @Test fun aPlaceKeepsItsPagesUntilItIsTouchedAgain() {
        inData.go(Place.SETTINGS)
        inData.go(Place.DATA)
        assertEquals(Screen.Data("navigation.speedOverGround"), inData.current)
        inData.go(Place.DATA)
        assertEquals(Screen.Data(""), inData.current)
    }

    @Test fun aConnectionAndItsDeviceAreStillOpenLater() {
        val pages = listOf(Screen.Boat, Screen.Connections, Screen.Connection("two words"), Screen.Device("a b.GP"), Screen.DeviceData("a b.GP"))
        inData.go(Place.SETTINGS)
        pages.forEach(inData::open)
        val restored = Navigator.Saver.restore(with(Navigator.Saver) { SaverScope { true }.save(inData) }!!)!!
        assertEquals(pages, restored.behind.takeLast(5))
    }

    @Test fun signingOutLeavesTheOpenApp() {
        inData.go(Place.HOME)
        inData.open(Screen.App("@signalk/freeboard-sk"))
        inData.go(Place.SETTINGS)
        inData.closeApps()
        assertEquals(Screen.Settings, inData.current)
        inData.go(Place.HOME)
        assertEquals(Screen.Home, inData.current)
    }

    @Test fun signingOutLeavesThePagesOfTheBoatsSettings() {
        inData.go(Place.SETTINGS)
        inData.open(Screen.Boat)
        inData.open(Screen.Web("/settings/network"))
        val restored = Navigator.Saver.restore(with(Navigator.Saver) { SaverScope { true }.save(inData) }!!)!!
        assertEquals(Screen.Web("/settings/network"), restored.current)
        restored.closeApps()
        assertEquals(Screen.Boat, restored.current)
    }

    /** An update can come while the app is away. */
    @Test fun startsAtHomeAfterARelease() {
        val kept = listOf("ACCOUNT", "aurora ", "HOME home", "DATA data ", "NOTIFICATIONS notifications", "ACCOUNT account", "ACCOUNT settings")
        assertNull(Navigator.Saver.restore(kept))
    }

    @Test fun anotherBoatStartsOver() {
        val kept = with(Navigator.Saver) { SaverScope { true }.save(inData.apply { show("aurora") }) }
        val restored = Navigator.Saver.restore(kept!!)!!
        restored.show("aurora")
        assertEquals(Screen.Data("navigation.speedOverGround"), restored.current)
        restored.go(Place.SETTINGS)
        restored.open(Screen.Servers)
        restored.show("wren")
        assertEquals(Screen.Settings, restored.current)
        restored.go(Place.DATA)
        assertEquals(Screen.Data(""), restored.current)
    }

    @Test fun aBoatThatWasAddedAsksHowToGoOn() {
        val navigator = Navigator().apply { show("aurora"); go(Place.SETTINGS); open(Screen.Servers); open(Screen.AddServer) }
        navigator.arrive("wren", last = "aurora", asks = true)
        assertEquals(listOf(Screen.Home, Screen.Join(Joining.ADDED)), navigator.behind)
        val kept = with(Navigator.Saver) { SaverScope { true }.save(navigator) }
        val restored = Navigator.Saver.restore(kept!!)!!
        assertEquals(navigator.behind, restored.behind)
        assertEquals("aurora", restored.last)
        navigator.arrive("demo", last = null, asks = false)
        assertEquals(listOf<Screen>(Screen.Home), navigator.behind)
    }

    /** A release can be put back over a later one that kept a page it doesn't have. */
    @Test fun startsAtHomeAfterAPageItDoesNotHave() {
        val kept = listOf("HOME", "aurora ", "HOME home", "HOME chart 4", "DATA data ", "NOTIFICATIONS notifications", "SETTINGS settings")
        assertNull(Navigator.Saver.restore(kept))
    }

    @Test fun aDashboardThatIsGoneLeavesTheFirst() {
        val navigator = Navigator().apply { show("aurora"); goToDashboard("sailing"); open(Screen.App("a")) }
        navigator.leaveDashboard()
        assertEquals(listOf(Screen.Home, Screen.App("a")), navigator.behind)
        assertNull(navigator.dashboard)
    }

    @Test fun leavingTheWaysInClosesThem() {
        val navigator = Navigator().apply { show("aurora"); go(Place.SETTINGS); open(Screen.Join(Joining.ASKED)) }
        navigator.go(Place.HOME)
        navigator.go(Place.SETTINGS)
        assertEquals(Screen.Settings, navigator.current)
    }

    /** The alert can be another boat's, and its pages start over when it opens. */
    @Test fun anAlertOpensItsAlarm() {
        val navigator = Navigator().apply { show("aurora"); go(Place.NOTIFICATIONS); open(Screen.Request("1")) }
        navigator.showNotifications("wren", "notifications.mob gps.1 2")
        navigator.show("wren")
        assertEquals(listOf(Screen.Home, Screen.Notifications, Screen.Alarm("notifications.mob gps.1 2")), navigator.behind)
        val kept = with(Navigator.Saver) { SaverScope { true }.save(navigator) }
        assertEquals(navigator.behind, Navigator.Saver.restore(kept!!)!!.behind)
        navigator.showNotifications("wren")
        assertEquals(Screen.Notifications, navigator.current)
    }

    @Test fun comesBackAsItWas() {
        inData.go(Place.HOME)
        inData.open(Screen.App("@signalk/freeboard-sk"))
        val kept = with(Navigator.Saver) { SaverScope { true }.save(inData) }
        val restored = Navigator.Saver.restore(kept!!)!!
        assertEquals(inData.behind, restored.behind)
        restored.go(Place.DATA)
        assertEquals(Screen.Data("navigation.speedOverGround"), restored.current)
    }

    @Test fun theBoatsSettingsComeBackAsTheyWere() {
        for (screen in listOf(Screen.Users, Screen.NewUser, Screen.User("anna of the galley"), Screen.AccessDevices, Screen.AccessDevice("1234 5678"), Screen.SourcePriority, Screen.UnitPresets, Screen.UnitPreset("nautical-metric")))
            assertEquals(screen, Screen.at(screen.address))
    }

    /** A form takes the main menu's place as a web app does, but has nothing of its own to say that the boat can't be reached. */
    @Test fun aFormLeavesItToTheNoticeToSayTheBoatIsLost() {
        for (form in listOf(Screen.NewUser, Screen.User("anna"), Screen.AccessDevice("1234"), Screen.SourcePriority, Screen.UnitPreset("ours"), Screen.PluginSettings("signalk-tides"))) {
            assertTrue(form.isFullScreen)
            assertFalse(form.saysWhenLost)
        }
        assertEquals(Screen.PluginSettings("@signalk/tides"), Screen.at(Screen.PluginSettings("@signalk/tides").address))
        assertEquals(Screen.PluginLog("@signalk/tides"), Screen.at(Screen.PluginLog("@signalk/tides").address))
        for (store in listOf(Screen.AddPlugin(), Screen.AddPlugin("anchor alarm"), Screen.PluginCategory(3), Screen.AllPlugins, Screen.PluginUpdates, Screen.PluginVersions("@scope/signalk-tides"), Screen.PluginChecks("signalk-tides"), Screen.PluginAbout("@scope/signalk-tides"))) assertEquals(store, Screen.at(store.address))
        assertFalse(Screen.Users.saysWhenLost)
        assertTrue(Screen.StandardAdmin.saysWhenLost)
        assertTrue(Screen.AddServer.saysWhenLost)
    }
}
