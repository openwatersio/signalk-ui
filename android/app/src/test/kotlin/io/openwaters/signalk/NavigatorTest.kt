package io.openwaters.signalk

import androidx.compose.runtime.saveable.SaverScope
import io.openwaters.signalk.pages.Joining
import org.junit.Assert.assertEquals
import org.junit.Test

class NavigatorTest {
    private val inData = Navigator().apply {
        go(Place.DATA)
        open(Screen.Data("navigation"))
        open(Screen.Data("navigation.speedOverGround"))
    }

    @Test fun everyPlaceLeadsBackToHome() {
        assertEquals(
            listOf(Screen.Home, Screen.Data(""), Screen.Data("navigation"), Screen.Data("navigation.speedOverGround")),
            inData.behind,
        )
        repeat(3) { inData.back() }
        assertEquals(listOf<Screen>(Screen.Home), inData.behind)
    }

    @Test fun aPlaceKeepsItsPagesUntilItIsTouchedAgain() {
        inData.go(Place.ACCOUNT)
        inData.go(Place.DATA)
        assertEquals(Screen.Data("navigation.speedOverGround"), inData.current)
        inData.go(Place.DATA)
        assertEquals(Screen.Data(""), inData.current)
    }

    @Test fun signingOutLeavesTheOpenApp() {
        inData.go(Place.HOME)
        inData.open(Screen.App("@signalk/freeboard-sk"))
        inData.go(Place.ACCOUNT)
        inData.closeApps()
        assertEquals(Screen.Account, inData.current)
        inData.go(Place.HOME)
        assertEquals(Screen.Home, inData.current)
    }

    @Test fun anotherBoatStartsOver() {
        val kept = with(Navigator.Saver) { SaverScope { true }.save(inData.apply { show("aurora") }) }
        val restored = Navigator.Saver.restore(kept!!)!!
        restored.show("aurora")
        assertEquals(Screen.Data("navigation.speedOverGround"), restored.current)
        restored.go(Place.ACCOUNT)
        restored.open(Screen.Servers)
        restored.show("wren")
        assertEquals(Screen.Account, restored.current)
        restored.go(Place.DATA)
        assertEquals(Screen.Data(""), restored.current)
    }

    @Test fun aBoatThatWasAddedAsksHowToGoOn() {
        val navigator = Navigator().apply { show("aurora"); go(Place.ACCOUNT); open(Screen.Servers); open(Screen.AddServer) }
        navigator.arrive("wren", asks = true)
        assertEquals(listOf(Screen.Home, Screen.Join(Joining.ADDED)), navigator.behind)
        val kept = with(Navigator.Saver) { SaverScope { true }.save(navigator) }
        assertEquals(navigator.behind, Navigator.Saver.restore(kept!!)!!.behind)
        navigator.arrive("demo", asks = false)
        assertEquals(listOf<Screen>(Screen.Home), navigator.behind)
    }

    @Test fun leavingTheWaysInClosesThem() {
        val navigator = Navigator().apply { show("aurora"); go(Place.ACCOUNT); open(Screen.Join(Joining.ASKED)) }
        navigator.go(Place.HOME)
        navigator.go(Place.ACCOUNT)
        assertEquals(Screen.Account, navigator.current)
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
