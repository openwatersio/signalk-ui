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

    private val copying = RestoreStatus("Copying Files")
    private val complete = RestoreStatus("Complete")
    private val sent = Restoring(1).sent(isLost = false)

    @Test fun aRestoreThatFailedStaysFailedThoughTheServerSaysItIsComplete() {
        val failed = sent.hear(copying).hear(RestoreStatus("error"))
        assertTrue(failed.hasFailed && !failed.isWorking)
        assertNull(failed.message)
        val end = failed.hear(RestoreStatus("Installing Plugins")).hear(complete)
        assertTrue(end.hasFailed && !end.isDone)
        assertEquals("Disk full", sent.accepted().hear(RestoreStatus("error", "Disk full")).message)
    }

    @Test fun whatIsHeardBeforeItIsSentIsAnEarlierOnes() {
        assertEquals(Restoring(1), Restoring(1).hear(complete).hear(RestoreStatus("error")))
        // What is said of this one can overtake the answer to it.
        assertTrue(sent.hear(copying).hear(complete).isDone)
    }

    @Test fun anEndThatComesAloneBeforeTheAnswerIsAnEarlierOnes() {
        for (end in listOf(complete, RestoreStatus("error"))) assertEquals(sent, sent.hear(end))
        assertTrue(sent.hear(complete).hear(copying).hear(RestoreStatus("error")).hasFailed)
    }

    /** The server says that it is complete without waiting for the copies. */
    @Test fun aCopyCanStillFailAfterTheEnd() {
        val late = sent.hear(copying).hear(complete).hear(RestoreStatus("error", "Disk full"))
        assertTrue(late.hasFailed && !late.isDone)
        assertEquals("Disk full", late.message)
    }

    @Test fun anotherRestoreChangesNothingOfOneThatIsDone() {
        val done = sent.hear(copying).hear(complete)
        assertTrue(done.hear(copying).isDone)
        assertTrue(done.hear(copying).hear(RestoreStatus("error")).isDone)
    }

    @Test fun onlyARestoreThatWorkedWaitsForARestart() {
        fun Housekeeping.after(vararg states: String) = states.fold(this) { house, state -> house.hear(Json.parseToJsonElement("""{"type":"RESTORESTATUS","data":{"state":"$state"}}""")) }
        assertNull(Housekeeping().after("Copying Files", "error", "Installing Plugins", "Complete").waitingForRestart)
        val late = Housekeeping().after("Copying Files", "Complete", "error")
        assertNull(late.waitingForRestart)
        val next = late.after("Copying Files", "Complete")
        assertEquals("Restored backup", next.waitingForRestart)
        assertEquals("The one before it still waits", "Restored backup", next.after("Copying Files", "Complete", "error").waitingForRestart)
    }

    @Test fun aLostConnectionEndsTheWait() {
        val lost = sent.hear(copying).lost()
        assertTrue(lost.isLost && !lost.isWorking)
        // A new connection repeats only the last status, and a failure may have come before it.
        assertEquals(lost, lost.hear(complete))
        val done = sent.hear(copying).hear(complete)
        assertEquals("One that is over loses nothing", done, done.lost())
    }
}
