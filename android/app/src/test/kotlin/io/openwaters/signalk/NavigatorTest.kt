package io.openwaters.signalk

import androidx.compose.runtime.saveable.SaverScope
import io.openwaters.signalk.pages.Joining
import io.openwaters.signalk.pages.settingsScreen
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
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
        assertEquals(Screen.Form("network"), settingsScreen("/settings/network"))
        assertEquals(Screen.Form("features"), settingsScreen("/settings/features"))
        assertEquals(Screen.Web("/settings/security"), settingsScreen("/settings/security"))
        assertEquals(Screen.Form("boat"), Screen.at(Screen.Form("boat").address))
    }

    @Test fun aPlaceKeepsItsPagesUntilItIsTouchedAgain() {
        inData.go(Place.SETTINGS)
        inData.go(Place.DATA)
        assertEquals(Screen.Data("navigation.speedOverGround"), inData.current)
        inData.go(Place.DATA)
        assertEquals(Screen.Data(""), inData.current)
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
        inData.open(Screen.Web("/settings/security"))
        val restored = Navigator.Saver.restore(with(Navigator.Saver) { SaverScope { true }.save(inData) }!!)!!
        assertEquals(Screen.Web("/settings/security"), restored.current)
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
}
