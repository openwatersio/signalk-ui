package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SecurityTest {
    private fun json(text: String) = Json.parseToJsonElement(text)
    private val users = BoatUser.all(json("""[{"userId":"skipper","type":"admin"},{"userId":"anna","type":"readonly"},{"userId":"bo","type":"admin","isOIDC":true}]"""))!!
    private fun enabled(me: String?, config: String = "{}", canDisable: Boolean = true) = Security.enabled(users, me, json(config), canDisable)

    @Test fun onlyAnAdminWithAPasswordCanDisableIt() {
        assertEquals(Security.Enabled("skipper"), enabled("skipper"))
        assertEquals("Not an admin", Security.Enabled(null), enabled("anna"))
        assertEquals("Signs in through another site", Security.Enabled(null), enabled("bo"))
        assertEquals("An approved device", Security.Enabled(null), enabled("6f1c"))
        assertEquals(Security.Enabled(null), enabled(null))
        assertEquals("The server didn’t say if it can", Security.Enabled(null), enabled("skipper", canDisable = false))
    }

    @Test fun settingsSetFromOutsideAreFixed() {
        assertEquals(Security.Fixed, enabled("skipper", """{"immutableConfig":true}"""))
        assertEquals(Security.Enabled("skipper"), enabled("skipper", """{"immutableConfig":false}"""))
    }

    @Test fun knowsThatItWasEnabled() {
        assertTrue(Security.isTurningOn(json("""{"authenticationRequired":false,"securityWasEnabled":true}""")))
        assertFalse(Security.isTurningOn(json("""{"authenticationRequired":false}""")))
    }

    @Test fun writesWhatTheServerIsSent() {
        assertEquals("""{"userId":"anna","password":"secret","allow_readonly":false}""", Security.firstAdmin("anna", "secret", letsAnyoneRead = false).text)
        assertEquals("""{"restore":true,"username":"anna","password":"secret"}""", Security.earlierAdmin("anna", "secret").text)
        assertEquals("""{"username":"anna","password":"secret"}""", Security.signIn("anna", "secret").text)
    }

    @Test fun saysThatOnlyThePasswordIsWrong() {
        assertEquals("That password isn’t right.", Security.whyNotDisabled("Invalid username or password"))
        assertEquals("Unable to save.", Security.whyNotDisabled("Unable to save."))
    }
}
