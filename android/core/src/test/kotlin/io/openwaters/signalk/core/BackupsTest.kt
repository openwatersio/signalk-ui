package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BackupsTest {
    private fun status(data: String) = RestoreStatus.of(Json.parseToJsonElement(data))

    @Test fun describesWhatPeopleWillRecognize() {
        assertEquals("Server options and connections", Backups.describe("settings.json"))
        assertEquals("Plugin settings", Backups.describe("plugin-config-data/"))
        assertEquals("Plugin settings", Backups.describe("plugin-config-data"))
        assertNull(Backups.describe("charts/"))
    }

    @Test fun knowsTheNamesTheServerReads() {
        for (name in listOf("signalk-Jan-02-2027-10T30.backup", "signalk-Jan-02-2027-10T30.backup.zip", "signalk-Jan-02-2027-10T30 (1).backup")) assertTrue(name, Backups.isName(name))
        for (name in listOf("", "Jan-02-2027.backup", "signalk-Jan-02-2027.zip", "signalk-Jan-02-2027.backup.txt")) assertFalse(name, Backups.isName(name))
    }

    @Test fun asksForEachByItsWholeName() {
        assertEquals("""{"settings.json":true,"plugin-config-data/":true}""", Backups.request(listOf("settings.json", "plugin-config-data/")).text)
    }

    @Test fun saysHowFarARestoreIs() {
        assertEquals("Starting", null.progress)
        // The server writes a dash before there is any.
        assertEquals("Copying Files", status("""{"state":"Copying Files","message":"Copying settings.json","percentComplete":"-"}""").progress)
        assertEquals("Copying Files · 67%", status("""{"state":"Copying Files","percentComplete":66.6667}""").progress)
        assertEquals("Installing Plugins · 100%", status("""{"state":"Installing Plugins","message":"","percentComplete":100}""").progress)
        assertEquals("Installing Plugins", status("""{"state":"Installing Plugins","percentComplete":null}""").progress)
    }

    @Test fun tellsTheEndFromAFailure() {
        val error = status("""{"state":"error","message":"Disk full","percentComplete":"-"}""")
        assertTrue(error.isError && !error.isComplete)
        assertEquals("Disk full", error.message)
        val done = status("""{"state":"Complete","message":"Please restart","percentComplete":100}""")
        assertTrue(done.isComplete && !done.isError)
    }

    @Test fun aRestoredBackupWaitsForARestart() {
        fun heard(state: String) = Housekeeping().hear(Json.parseToJsonElement("""{"type":"RESTORESTATUS","data":{"state":"$state"}}"""))
        assertNull(heard("Installing Plugins").waitingForRestart)
        assertEquals("Restored backup", heard("Complete").waitingForRestart)
        assertNull(heard("Complete").restarted().waitingForRestart)
    }
}
