package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AccessTest {
    private fun access(more: String) =
        Access.of(Json.parseToJsonElement("""{"authenticationRequired":true,"allowDeviceAccessRequests":true,$more}"""))

    /** Signal K takes a request for access there, and nobody can ever approve it. */
    @Test fun aBoatWithoutAnyoneNeedsAnAdminFirst() {
        val empty = access(""""status":"notLoggedIn","noUsers":true""")
        assertTrue(empty.needsFirstAdmin && empty.canSignIn)
        assertFalse(empty.canAsk || empty.needsSetupCode)
        assertTrue(access(""""status":"notLoggedIn","noUsers":true,"securitySetupCodeRequired":true""").needsSetupCode)
        // A device that was let in before the last user went is still in.
        assertFalse(access(""""status":"loggedIn","noUsers":true""").needsFirstAdmin)
        val usual = access(""""status":"notLoggedIn"""")
        assertTrue(usual.canAsk && !usual.needsFirstAdmin)
    }
}
