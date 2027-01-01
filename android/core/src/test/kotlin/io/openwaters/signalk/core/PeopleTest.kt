package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant

/** The web's cases for the same rules are in src/settings/security.test.ts. */
class PeopleTest {
    private val admin = BoatUser("admin", "admin")
    private val crew = BoatUser("crew", "readwrite")
    private val other = BoatUser("b", "admin")

    @Test fun keepsYouFromRemovingYourself() {
        assertEquals("This is you. Sign in as another admin to change it.", admin.whyKeep(listOf(admin, other), "admin"))
    }

    @Test fun keepsTheOnlyAdmin() {
        assertEquals("This is the only admin. Make someone else an admin first.", admin.whyKeep(listOf(admin, crew), "crew"))
    }

    @Test fun letsAnyoneElseGo() {
        assertNull(crew.whyKeep(listOf(admin, crew), "admin"))
        assertNull(admin.whyKeep(listOf(admin, other), "b"))
    }

    @Test fun saysWhenAccessEndsOrEnded() {
        val now = Instant.ofEpochSecond(1_780_272_000)
        fun device(expiry: Double?) = AccessDevice("x", "readonly", expiry = expiry)
        assertEquals("Never expires", device(null).accessUntil(now))
        assertEquals("Never expires", device(0.0).accessUntil(now))
        assertTrue(device(now.epochSecond + 86_400.0 * 30).accessUntil(now).startsWith("Expires "))
        assertTrue(device(now.epochSecond - 60.0).accessUntil(now).startsWith("Expired "))
        assertEquals("Read only · Never expires", device(null).line(now))
    }

    @Test fun readsTheUsersByName() {
        val users = BoatUser.all(Json.parseToJsonElement("""[{"userId":"crew","type":"readwrite"},{"userId":"Anna","type":"captain"},{"type":"admin"}]"""))!!
        assertEquals(listOf("Anna", "crew"), users.map { it.id })
        assertEquals(listOf("captain", "Read and write"), users.map { permissionTitle(it.type) })
        assertEquals("crew (you)", users[1].title("crew"))
        assertEquals("Anna", users[0].title("crew"))
        assertNull(BoatUser.all(JsonPrimitive("Security disabled")))
    }

    /** A device can describe itself with anything, and the server keeps it. */
    @Test fun namesADeviceByWhatItSaysOrItsID() {
        val devices = AccessDevice.all(
            Json.parseToJsonElement(
                """[{"clientId":"b-2","permissions":"readonly","description":7},{"clientId":"a-1","permissions":"admin","description":" Galley tablet ","tokenExpiry":1},{"clientId":"c-3","permissions":"readwrite","description":"  "}]""",
            ),
        )!!
        assertEquals(listOf("b-2", "c-3", "Galley tablet"), devices.map { it.name })
        assertNull(devices[0].description)
        assertEquals(1.0, devices[2].expiry)
    }

    @Test fun checksANewUser() {
        assertEquals("Enter a username", BoatUser.problemWithName(""))
        for (name in listOf("new", "NEW", "a/b", """a\b""")) assertEquals("Use a name other than “new”, without slashes", BoatUser.problemWithName(name))
        for (name in listOf("anna", "newer", "Anna Maria")) assertNull(BoatUser.problemWithName(name))
        assertEquals("Enter a password", BoatUser.problemWithPassword(""))
        assertNull(BoatUser.problemWithPassword(" "))
    }
}
