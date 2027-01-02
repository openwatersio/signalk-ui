package io.openwaters.signalk.server

import io.openwaters.signalk.core.LogLine
import io.openwaters.signalk.core.Plugin
import io.openwaters.signalk.core.ServerLog
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import kotlin.time.Duration.Companion.seconds

private const val LIST = "/skServer/plugins"
private const val STORE = "/skServer/appstore/available/"

class PluginsTest {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val store = object : ServerStore {
        override fun load() = emptyList<SavedServer>()
        override fun save(servers: List<SavedServer>) = Unit
        override var openId: String? = null
    }
    private val servers = Servers(store, Clients(), scope).apply { isRunning = true }
    private val boat = FakeBoat("urn:mrn:imo:mmsi:230099999")
    private val settings = """"schema":{"type":"object","properties":{"port":{"type":"number","default":10110}}}"""
    private fun plugin(id: String, data: String, more: String = settings) = """{"id":"$id","packageName":"signalk-$id","name":"$id","version":"1.0.0","data":$data,$more}"""

    @After fun close() {
        scope.cancel()
        boat.close()
    }

    private fun answer(path: String, body: String, status: Int = 200) { boat.instead[path] = { boat.json(body, status) } }

    /** Signed in, with someone looking at what Signal K needs, which is when the plugins are read. */
    private suspend fun CoroutineScope.looking(): Session {
        val session = servers.add(servers.reach(listOf(boat.url)) as Reached.Boat, "boat")!!
        withTimeout(20.seconds) { session.state.first { it.connection == Connection.LOCKED } }
        session.signIn(session.state.value.url!!, "skipper", "right")
        withTimeout(20.seconds) { session.state.first { it.connection == Connection.OPEN } }
        launch { session.housekeeping.collect {} }
        return session
    }

    private suspend fun Session.until(condition: (PluginsState) -> Boolean) = withTimeout(20.seconds) { plugins.first(condition) }
    private fun Session.shown() = plugins.value.plugins.installed.map { it.name to it.installed?.state }

    @Test fun listsWhatIsInstalledWithWhatEachPluginSaysAndHowAChangeIsGoing() = runBlocking<Unit> {
        answer(LIST, "[${plugin("tides", """{"enabled":true}""")},${plugin("wind", "null")}]")
        answer(STORE, """{"available":[],"installed":[{"name":"signalk-tides","version":"1.0.0","displayName":"Tides"}],"updates":[],
            "installing":[{"name":"signalk-new","version":"1.0.0","isInstalling":true}]}""")
        boat.events += """{"type":"PROVIDERSTATUS","data":[{"id":"tides","statusType":"plugin","type":"error","message":"No position"}]}"""
        val session = looking()
        val state = session.until { it.plugins.changed.isNotEmpty() && it.plugins.installed.any { found -> found.installed?.status != null } }
        assertEquals(listOf("Tides" to Plugin.State.ON, "wind" to Plugin.State.SETUP), session.shown())
        assertEquals(Plugin.Words("No position", isProblem = true), state.plugins.installed.single { it.name == "Tides" }.statusLine)
        assertEquals(listOf("New" to Plugin.Words("Installing", isBusy = true)), state.plugins.changed.map { it.name to it.mark })
        assertNull(state.error)
        // The server says when a change is over.
        boat.eventSocket!!.send("""{"type":"APP_STORE_CHANGED","data":{"installed":[],"updates":[],"installing":[{"name":"signalk-new","version":"1.0.0"}]}}""")
        assertEquals(Plugin.Words("Needs restart"), session.until { it.plugins.changed.singleOrNull()?.mark?.isBusy == false }.plugins.changed.single().mark)
        coroutineContext.cancelChildren()
    }

    @Test fun disablesAPluginWithItsOptionsAsTheyAreByNow() = runBlocking<Unit> {
        answer(LIST, "[${plugin("tides", """{"enabled":true,"configuration":{"port":1}}""")}]")
        val session = looking()
        session.until { !it.plugins.isPending }
        // Someone else changes its port, which disabling it leaves alone.
        answer(LIST, "[${plugin("tides", """{"enabled":true,"enableLogging":true,"configuration":{"port":2}}""")}]")
        session.setPluginEnabled("tides", false)
        val (sent, body) = boat.answers.single().split("/tides/config ")
        assertEquals("POST $LIST", sent)
        assertEquals(Json.parseToJsonElement("""{"enabled":false,"enableLogging":true,"configuration":{"port":2}}"""), Json.parseToJsonElement(body))
        coroutineContext.cancelChildren()
    }

    @Test fun aPluginEnabledForTheFirstTimeStartsWithItsDefaults() = runBlocking<Unit> {
        answer(LIST, "[${plugin("tides", "null")}]")
        val session = looking()
        session.until { !it.plugins.isPending }
        session.setPluginEnabled("tides", true)
        assertEquals("""POST $LIST/tides/config {"enabled":true,"configuration":{"port":10110}}""", boat.answers.single())
        coroutineContext.cancelChildren()
    }

    @Test fun aPluginThatNeedsSettingsIsNotStartedWithoutThem() = runBlocking<Unit> {
        answer(LIST, "[${plugin("tides", "null", """"schema":{"type":"object","required":["host"],"properties":{"host":{"type":"string"}}}""")}]")
        val session = looking()
        session.until { !it.plugins.isPending }
        assertTrue(runCatching { session.setPluginEnabled("tides", true) }.exceptionOrNull() is NeedsSettings)
        // Disabling it needs none.
        session.setPluginEnabled("tides", false)
        assertEquals("""POST $LIST/tides/config {"enabled":false}""", boat.answers.single())
        coroutineContext.cancelChildren()
    }

    @Test fun aSaveThatFailsSaysWhyAndLeavesItAsItWas() = runBlocking<Unit> {
        answer(LIST, "[${plugin("tides", """{"enabled":true,"configuration":{}}""")}]")
        answer("$LIST/tides/config", """{"message":"Disk full"}""", 500)
        val session = looking()
        session.until { !it.plugins.isPending }
        assertEquals("Disk full", runCatching { session.setPluginEnabled("tides", false) }.exceptionOrNull()?.message)
        assertEquals(Plugin.State.ON, session.plugins.value.plugins.installed.single().installed?.state)
        coroutineContext.cancelChildren()
    }

    @Test fun aListThatCannotBeReadSaysWhyAndIsGoneOnceSignedOut() = runBlocking<Unit> {
        answer(LIST, """{"message":"Disk full"}""", 500)
        val session = looking()
        assertEquals("Disk full", session.until { it.error != null }.error)
        assertTrue(session.plugins.value.plugins.isPending)
        answer(LIST, "[${plugin("tides", "null")}]")
        session.reloadHousekeeping()
        assertNull(session.until { !it.plugins.isPending }.error)
        session.signOut()
        assertTrue(session.plugins.value.plugins.isPending)
        coroutineContext.cancelChildren()
    }

    @Test fun checkingForUpdatesHasSignalKAskAgainAndReadsWhatItFound() = runBlocking<Unit> {
        answer(LIST, "[${plugin("tides", """{"enabled":true}""")}]")
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[]}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        answer(STORE, """{"available":[],"installed":[],"updates":[{"name":"signalk-tides","version":"2.0.0"}],"installing":[]}""")
        session.checkForUpdates()
        assertEquals("POST /skServer/appstore/refresh", boat.answers.single())
        assertEquals("2.0.0", session.until { it.plugins.installed.any { found -> found.hasUpdate } }.plugins.installed.single { it.hasUpdate }.installed?.update)
        coroutineContext.cancelChildren()
    }

    @Test fun nothingIsSavedForAPluginThatIsGoneOrWhoseOptionsCannotBeRead() = runBlocking<Unit> {
        answer(LIST, "[${plugin("tides", """{"enabled":true,"configuration":{"port":1}}""")}]")
        val session = looking()
        session.until { !it.plugins.isPending }
        answer(LIST, "[]")
        assertEquals("There’s nothing called tides.", runCatching { session.setPluginEnabled("tides", false) }.exceptionOrNull()?.message)
        answer(LIST, "[${plugin("tides", "\"nonsense\"")}]")
        assertTrue(runCatching { session.setPluginEnabled("tides", true) }.exceptionOrNull() is ServerError)
        assertEquals(emptyList<String>(), boat.answers)
        coroutineContext.cancelChildren()
    }

    @Test fun settingsOfNullAreNoSettings() = runBlocking<Unit> {
        answer(LIST, "[${plugin("tides", """{"enabled":false,"configuration":null}""", """"schema":{"type":"object","required":["host"],"properties":{"host":{"type":"string"}}}""")}]")
        val session = looking()
        session.until { !it.plugins.isPending }
        assertTrue(runCatching { session.setPluginEnabled("tides", true) }.exceptionOrNull() is NeedsSettings)
        answer(LIST, "[${plugin("tides", """{"enabled":false,"configuration":null}""")}]")
        session.setPluginEnabled("tides", true)
        assertEquals("""POST $LIST/tides/config {"enabled":true,"configuration":{"port":10110}}""", boat.answers.single())
        coroutineContext.cancelChildren()
    }

    @Test fun checkingForUpdatesSaysWhenWhatWasFoundCannotBeRead() = runBlocking<Unit> {
        answer(LIST, "[${plugin("tides", """{"enabled":true}""")}]")
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[]}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        answer(STORE, """{"message":"The store is away"}""", 500)
        assertEquals("The store is away", runCatching { session.checkForUpdates() }.exceptionOrNull()?.message)
        // A server that couldn't reach the store answers, and has checked nothing.
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":false}""")
        assertEquals("This needs the internet.", runCatching { session.checkForUpdates() }.exceptionOrNull()?.message)
        // Which is nothing to say to someone who only refreshed.
        session.checkForUpdates(saysOffline = false)
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":true}""")
        session.checkForUpdates()
        // A server with its store turned off has nothing to check, which is no failure.
        answer(STORE, """{"message":"Not found"}""", 404)
        session.checkForUpdates()
        coroutineContext.cancelChildren()
    }

    @Test fun savesAPluginsSettingsWithItsOtherOptionsAsTheyAreByNow() = runBlocking<Unit> {
        answer(LIST, "[${plugin("tides", """{"enabled":false,"configuration":{"port":1}}""")}]")
        val session = looking()
        session.until { !it.plugins.isPending }
        // Someone else turned its log on since.
        answer(LIST, "[${plugin("tides", """{"enabled":false,"enableLogging":true,"configuration":{"port":1}}""")}]")
        // And saved a setting of their own, which the settings to save are made of.
        answer(LIST, "[${plugin("tides", """{"enabled":false,"enableLogging":true,"configuration":{"port":1,"host":"theirs"}}""")}]")
        session.savePluginSettings("tides", enables = false) { saved -> JsonObject(saved!! + ("port" to JsonPrimitive(2))) }
        assertEquals("""POST $LIST/tides/config {"enabled":false,"enableLogging":true,"configuration":{"port":2,"host":"theirs"}}""", boat.answers.single())
        boat.answers.clear()
        answer(LIST, "[${plugin("tides", "null")}]")
        session.savePluginSettings("tides", enables = true) { saved -> Json.parseToJsonElement("""{"port":${if (saved == null) 3 else 4}}""") as JsonObject }
        assertEquals("""POST $LIST/tides/config {"configuration":{"port":3},"enabled":true}""", boat.answers.single())
        boat.answers.clear()
        // One that someone else set up and left off meanwhile isn't turned on by a first save from here.
        answer(LIST, "[${plugin("tides", """{"enabled":false,"configuration":{"port":9}}""")}]")
        session.savePluginSettings("tides", enables = true) { saved -> JsonObject(saved!! + ("host" to JsonPrimitive("mine"))) }
        assertEquals("""POST $LIST/tides/config {"enabled":false,"configuration":{"port":9,"host":"mine"}}""", boat.answers.single())
        boat.answers.clear()
        // Settings that can't be made of what is there by now are not saved.
        assertTrue(runCatching { session.savePluginSettings("tides", enables = false) { throw IOException("Unfit") } }.exceptionOrNull() is IOException)
        assertEquals(emptyList<String>(), boat.answers.toList())
        answer(LIST, "[${plugin("tides", "null")}]")
        session.savePluginSettings("tides", enables = true) { Json.parseToJsonElement("""{"port":3}""") as JsonObject }
        assertEquals("""POST $LIST/tides/config {"configuration":{"port":3},"enabled":true}""", boat.answers.single())
        coroutineContext.cancelChildren()
    }

    @Test fun turnsAPluginsLogsOnWithItsOtherOptionsAsTheyAre() = runBlocking<Unit> {
        answer(LIST, "[${plugin("tides", """{"enabled":true,"configuration":{"port":1}}""")}]")
        answer("/skServer/settings", """{"options":{"enablePluginLogging":false}}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        session.setPluginRecording("tides", PluginRecording.DEBUG, true)
        assertEquals("""POST $LIST/tides/config {"enabled":true,"configuration":{"port":1},"enableDebug":true}""", boat.answers.single())
        assertEquals(false, session.keepsPluginLogs())
        answer("/skServer/settings", """{"options":{}}""")
        assertEquals(true, session.keepsPluginLogs())
        coroutineContext.cancelChildren()
    }

    @Test fun readsTheServersLogWhileSomeoneAsksForItAndKeepsItsLinesWhenTheConnectionIsLost() = runBlocking<Unit> {
        answer(LIST, "[]")
        boat.logs += """{"type":"LOG","data":{"ts":"10:00","row":"signalk-tides started"}}"""
        boat.logs += """{"type":"LOG","data":{"ts":"10:01","row":"tides failed","isError":true}}"""
        val session = looking()
        val seen = Channel<ServerLog>(Channel.CONFLATED)
        val reading = launch { session.serverLog().collect { seen.send(it) } }
        suspend fun until(isIt: (ServerLog) -> Boolean) = withTimeout(20.seconds) { seen.receiveAsFlow().first(isIt) }
        val read = until { it.lines.size == 2 }
        assertEquals(listOf(LogLine("10:00", "signalk-tides started", id = 0), LogLine("10:01", "tides failed", isError = true, id = 1)), read.lines)
        assertTrue(read.isLive)
        // The lines stay while nothing comes, and the server's own start the log over when it is back.
        boat.logs.clear()
        boat.logs += """{"type":"LOG","data":{"ts":"10:05","row":"signalk-server started"}}"""
        boat.logSocket!!.close(1001, null)
        assertEquals(2, until { !it.isLive }.lines.size)
        assertEquals(listOf(LogLine("10:05", "signalk-server started", id = 2)), until { it.isLive && it.lines.size == 1 }.lines)
        boat.logSocket!!.send("""{"type":"LOG_CLEARED"}""")
        assertEquals(emptyList<LogLine>(), until { it.lines.isEmpty() }.lines)
        reading.cancel()
        coroutineContext.cancelChildren()
    }

    @Test fun savesOfAPluginsOptionsWaitForEachOther() = runBlocking<Unit> {
        answer(LIST, "[${plugin("tides", """{"enabled":true}""")}]")
        val session = looking()
        session.until { !it.plugins.isPending }
        // The server answers with what was saved last, as Signal K does.
        boat.instead[LIST] = { boat.json("[${plugin("tides", boat.answers.lastOrNull()?.substringAfter("config ") ?: """{"enabled":true}""")}]") }
        val debug = async { session.setPluginRecording("tides", PluginRecording.DEBUG, true) }
        val data = async { session.setPluginRecording("tides", PluginRecording.DATA_LOG, true) }
        debug.await()
        data.await()
        assertEquals(2, boat.answers.size)
        assertTrue(boat.answers.last(), """"enableDebug":true""" in boat.answers.last() && """"enableLogging":true""" in boat.answers.last())
        coroutineContext.cancelChildren()
    }
}
