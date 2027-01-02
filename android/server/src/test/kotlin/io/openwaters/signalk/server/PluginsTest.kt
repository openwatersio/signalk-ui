package io.openwaters.signalk.server

import io.openwaters.signalk.core.LogLine
import io.openwaters.signalk.core.Plugin
import io.openwaters.signalk.core.PluginChange
import io.openwaters.signalk.core.ServerLog
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.cancelChildren
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.receiveAsFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import mockwebserver3.MockResponse
import okhttp3.Headers.Companion.headersOf
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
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

    @Test fun aCheckWhoseAnswerALaterReadOvertookReadsAgain() = runBlocking<Unit> {
        answer(LIST, "[${plugin("tides", """{"enabled":true}""")}]")
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[]}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        // Every read from opening the page is over.
        session.reloadHousekeeping()
        // The check's own read is answered late, by a server that had no internet yet. The read after it finds the store.
        val reads = AtomicInteger()
        val staysOffline = AtomicBoolean()
        val late = AtomicReference(CountDownLatch(1))
        boat.instead[STORE] = {
            if (reads.incrementAndGet() > 1) boat.json("""{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":${!staysOffline.get()}}""") else {
                late.get().await(10, TimeUnit.SECONDS)
                boat.json("""{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":false}""")
            }
        }
        val check = async { runCatching { session.checkForUpdates() }.exceptionOrNull()?.message }
        withTimeout(10.seconds) { while (reads.get() == 0) delay(20) }
        session.reloadHousekeeping()
        assertEquals(2, reads.get())
        late.get().countDown()
        assertNull(check.await())
        assertEquals(3, reads.get())
        // A store that is still away by then is said to be.
        reads.set(0)
        late.set(CountDownLatch(1))
        staysOffline.set(true)
        val again = async { runCatching { session.checkForUpdates() }.exceptionOrNull()?.message }
        withTimeout(10.seconds) { while (reads.get() == 0) delay(20) }
        session.reloadHousekeeping()
        late.get().countDown()
        assertEquals("This needs the internet.", again.await())
        assertEquals(3, reads.get())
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

    @Test fun readsWhatTheStoreOffersWhenAskedAndSaysWhenItCant() = runBlocking<Unit> {
        answer(LIST, "[${plugin("tides", """{"enabled":true}""")}]")
        val session = looking()
        session.until { !it.plugins.isPending }
        assertTrue(session.catalog.value.isPending)
        // Without the internet Signal K says so, or says nothing of use.
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":false}""")
        session.loadCatalog()
        assertEquals(CatalogState(isOffline = true), session.catalog.value)
        answer(STORE, """{"message":"No"}""", 500)
        session.loadCatalog()
        assertEquals(CatalogState(isOffline = true), session.catalog.value)
        answer(STORE, """{"available":[{"name":"signalk-tides","version":"2.0.0"},{"name":"wind","version":"1.0.0"}],"installed":[],"updates":[],"installing":[]}""")
        session.loadCatalog()
        val catalog = session.catalog.value.catalog!!
        assertEquals(listOf("signalk-tides", "wind"), catalog.all.map { it.id })
        assertEquals("1.0.0", catalog.all.first().installed?.version)
        coroutineContext.cancelChildren()
    }

    @Test fun installsAPluginWithWhatItRequiresAndReadsTheStoreAgain() = runBlocking<Unit> {
        answer(LIST, "[]")
        val session = looking()
        session.until { !it.plugins.isPending }
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[{"name":"wind","isInstalling":true}]}""")
        session.installPlugin("wind", "1.2.0", newsMs = 200)
        assertEquals("""POST /skServer/appstore/install-with-deps {"name":"wind","version":"1.2.0"}""", boat.answers.single())
        assertEquals(PluginChange.Step.WORKING, session.plugins.value.plugins.all.single { it.id == "wind" }.change?.step)
        coroutineContext.cancelChildren()
    }

    @Test fun theStoresOfferIsReadOnceForAllWhoAskAndAgainWhenItIsOld() = runBlocking<Unit> {
        answer(LIST, "[]")
        val reads = AtomicInteger()
        val release = CountDownLatch(1)
        val isHeld = AtomicBoolean()
        boat.instead[STORE] = {
            reads.incrementAndGet()
            if (isHeld.get()) release.await(10, TimeUnit.SECONDS)
            boat.json("""{"available":[{"name":"wind","version":"${reads.get()}.0.0"}],"installed":[],"updates":[],"installing":[]}""")
        }
        val session = looking()
        // A machine that has only just started, whose clock is nowhere near as far along as an offer may be old.
        val started = System.nanoTime()
        session.uptime = { 1_000 + (System.nanoTime() - started) / 1_000_000 }
        session.until { !it.plugins.isPending }
        // The session reads the store for itself once someone looks, and that read isn't one of the ones counted here.
        withTimeout(20.seconds) {
            var seen = -1
            while (reads.get() == 0 || reads.get() != seen) {
                seen = reads.get()
                delay(500)
            }
        }
        isHeld.set(true)
        val before = reads.get()
        val first = async { session.loadCatalog() }
        val second = async { session.loadCatalog(CATALOG_AGE_MS) }
        withTimeout(10.seconds) { while (reads.get() == before) delay(20) }
        delay(200)
        release.countDown()
        first.await()
        second.await()
        assertEquals(before + 1, reads.get())
        val read = session.catalog.value.catalog!!.all.single().version
        // One that is young enough does, and Check for updates makes it old.
        session.loadCatalog(CATALOG_AGE_MS)
        assertEquals(read, session.catalog.value.catalog!!.all.single().version)
        session.checkForUpdates()
        session.loadCatalog(CATALOG_AGE_MS)
        assertTrue(session.catalog.value.catalog!!.all.single().version != read)
        coroutineContext.cancelChildren()
    }

    @Test fun aRestartWaitsForAnInstallThatTheStoreDoesNotListYet() = runBlocking<Unit> {
        answer(LIST, "[]")
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[]}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        val asked = CountDownLatch(1)
        val release = CountDownLatch(1)
        boat.instead["/skServer/appstore/install-with-deps"] = {
            asked.countDown()
            release.await(10, TimeUnit.SECONDS)
            boat.json("""{"queued":["wind"]}""")
        }
        val install = async { session.installPlugin("wind", "1.0.0", newsMs = 200) }
        withTimeout(10.seconds) { while (asked.count > 0) delay(20) }
        session.restartServer()
        assertTrue(boat.answers.toString(), boat.answers.none { "/skServer/restart" in it })
        assertNull(session.housekeeping.value.restart)
        release.countDown()
        install.await()
        coroutineContext.cancelChildren()
    }

    @Test fun anOfferThatWasReadStaysWhenReadingItAgainFailsAndTheServerSaysWhatAPluginRequires() = runBlocking<Unit> {
        answer(LIST, "[]")
        answer(STORE, """{"available":[{"name":"wind","version":"1.0.0"}],"installed":[],"updates":[],"installing":[]}""")
        answer("/skServer/appstore/plugin/wind", """{"name":"wind","requires":[{"name":"charts","installed":false}]}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        session.loadCatalog()
        boat.instead[STORE] = { boat.json("""{"error":"npm is away"}""", 503) }
        session.loadCatalog()
        assertEquals(listOf("wind"), session.catalog.value.catalog!!.all.map { it.id })
        assertFalse(session.catalog.value.isOffline)
        val catalog = session.catalog.value.catalog!!
        assertEquals(listOf("charts"), catalog.comesAlong(catalog.all.single(), session.pluginDetail("wind"), session.plugins.value.plugins))
        // An answer that isn't about a plugin, or none, is no answer.
        for (other in listOf("<html>Sign in</html>", """{"error":"upstream unavailable"}""", """{"name":"depth","requires":[]}""")) {
            answer("/skServer/appstore/plugin/wind", other)
            assertTrue(other, runCatching { session.pluginDetail("wind") }.exceptionOrNull() is IOException)
        }
        answer("/skServer/appstore/plugin/wind", """{"message":"No"}""", 502)
        assertTrue(runCatching { session.pluginDetail("wind") }.exceptionOrNull() is ServerError)
        // No answer in time is no answer either, and the server gets longer for it than for most things.
        val release = CountDownLatch(1)
        boat.instead["/skServer/appstore/plugin/wind"] = {
            release.await(10, TimeUnit.SECONDS)
            boat.json("""{"name":"wind","requires":[]}""")
        }
        assertTrue(runCatching { session.pluginDetail("wind", limitMs = 300) }.exceptionOrNull() is IOException)
        release.countDown()
        coroutineContext.cancelChildren()
    }

    @Test fun anInstallTheServerIsSlowToAnswerCountsOnceTheStoreListsItAndIsNotAskedForTwice() = runBlocking<Unit> {
        answer(LIST, "[]")
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[]}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        val asks = AtomicInteger()
        val release = CountDownLatch(1)
        boat.instead["/skServer/appstore/install-with-deps"] = {
            asks.incrementAndGet()
            // The server has taken it, and says so in the store before it answers.
            answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[{"name":"wind","isInstalling":true}]}""")
            release.await(10, TimeUnit.SECONDS)
            boat.json("""{"queued":["wind"]}""")
        }
        val first = async { session.installPlugin("wind", "1.0.0", limitMs = 300, newsMs = 5_000) }
        withTimeout(10.seconds) { while (asks.get() == 0) delay(20) }
        assertEquals(setOf("wind"), session.installs.value)
        // Asking again meanwhile does nothing, and a restart waits.
        session.installPlugin("wind", "1.0.0", limitMs = 300, newsMs = 200)
        session.restartServer()
        assertTrue(boat.answers.toString(), boat.answers.none { "/skServer/restart" in it })
        first.await()
        assertEquals(1, asks.get())
        // It is held while npm works on it. The answer was lost, but the store listed it as under way, so it reached
        // Signal K, and the store says when it has ended.
        assertEquals(setOf("wind"), session.installs.value)
        answer(STORE, """{"available":[],"installed":[{"name":"wind","version":"1.0.0"}],"updates":[],"installing":[{"name":"wind","pendingVersion":"1.0.0"}]}""")
        session.reloadHousekeeping()
        withTimeout(10.seconds) { while (session.installs.value.isNotEmpty()) delay(20) }
        release.countDown()
        coroutineContext.cancelChildren()
    }

    @Test fun aRefusalEndsAnInstallAtOnceAndAnAnswerThatIsNotSignalKsOwnDoesNot() = runBlocking<Unit> {
        answer(LIST, "[]")
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[]}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        val install = "/skServer/appstore/install-with-deps"
        // Signal K says why it queued nothing, as when it can't look the package up.
        answer(install, """{"message":"npm is busy."}""", 500)
        assertEquals("npm is busy.", runCatching { session.installPlugin("wind", "1.0.0", newsMs = 200) }.exceptionOrNull()?.message)
        assertEquals(emptySet<String>(), session.installs.value)
        answer(install, """{"message":"No."}""", 403)
        assertEquals("No.", runCatching { session.installPlugin("wind", "1.0.0", newsMs = 200) }.exceptionOrNull()?.message)
        assertEquals(emptySet<String>(), session.installs.value)
        // Something in between that gave up has a page or nothing to say. A store that shows no change to the package is
        // no success, and no end either: Signal K looks the package up before it queues it, and how an earlier try ended
        // is still listed.
        answer(install, "<html>Bad gateway</html>", 502)
        answer(STORE, """{"available":[{"name":"tides","version":"1.0.0"}],"installed":[],"updates":[],"installing":[{"name":"tides","installFailed":true}]}""")
        session.reloadHousekeeping()
        session.loadCatalog(0)
        // The log of the earlier try at this version is still there too, and isn't about this one.
        answer("/skServer/appstore/installLog/tides", """{"log":"npm error","version":"1.0.0","code":1}""")
        assertTrue(runCatching { session.installPlugin("tides", "1.0.0", newsMs = 200) }.exceptionOrNull() is IOException)
        session.reloadHousekeeping()
        delay(300)
        assertEquals(setOf("tides"), session.installs.value)
        // npm's new log for the version ends it.
        answer("/skServer/appstore/installLog/tides", """{"log":"npm error, again","version":"1.0.0","code":1}""")
        session.reloadHousekeeping()
        withTimeout(10.seconds) { while (session.installs.value.isNotEmpty()) delay(20) }
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[]}""")
        session.reloadHousekeeping()
        // One the store leaves out can have been taken all the same.
        assertTrue(runCatching { session.installPlugin("wind", "1.0.0", newsMs = 200) }.exceptionOrNull() is IOException)
        assertEquals(setOf("wind"), session.installs.value)
        answer(install, "", 500)
        assertTrue(runCatching { session.installPlugin("depth", "1.0.0", newsMs = 200) }.exceptionOrNull() is IOException)
        assertEquals(setOf("wind", "depth"), session.installs.value)
        // Nor is a line of text with a 500 Signal K's reason, which it gives in JSON.
        answer(install, "Internal Server Error", 500)
        assertTrue(runCatching { session.installPlugin("kelp", "1.0.0", newsMs = 200) }.exceptionOrNull() is IOException)
        assertEquals(setOf("wind", "depth", "kelp"), session.installs.value)
        // An answer that doesn't say that Signal K queued the package isn't Signal K's, whatever its status.
        answer(install, """{"ok":true}""")
        assertEquals("Signal K answered with something else.", runCatching { session.installPlugin("sonar", "1.0.0", newsMs = 200) }.exceptionOrNull()?.message)
        answer(install, """{"queued":["wind"]}""")
        assertEquals("Signal K answered with something else.", runCatching { session.installPlugin("radar", "1.0.0", newsMs = 200) }.exceptionOrNull()?.message)
        assertEquals(setOf("wind", "depth", "kelp", "sonar", "radar"), session.installs.value)
        // Nor is a page where npm's log is asked for Signal K's log, and then nothing is asked.
        answer("/skServer/appstore/installLog/sails", "<html>Sign in</html>")
        assertEquals("Signal K answered with something else.", runCatching { session.installPlugin("sails", "1.0.0", newsMs = 200) }.exceptionOrNull()?.message)
        assertEquals(setOf("wind", "depth", "kelp", "sonar", "radar"), session.installs.value)
        // Nor is a "not found" that isn't in Signal K's words its word that npm has no log.
        val sent = boat.answers.count { "install-with-deps" in it }
        for (notFound in listOf("<html>Not found</html>", "")) {
            answer("/skServer/appstore/installLog/sails", notFound, 404)
            assertTrue(runCatching { session.installPlugin("sails", "1.0.0", newsMs = 200) }.exceptionOrNull() is IOException)
        }
        assertEquals(sent, boat.answers.count { "install-with-deps" in it })
        assertEquals(setOf("wind", "depth", "kelp", "sonar", "radar"), session.installs.value)
        coroutineContext.cancelChildren()
    }

    @Test fun anInstallTheStoreLeavesOutHoldsARestartAndARepeatUntilNpmsLogHasAResultForItsVersion() = runBlocking<Unit> {
        answer(LIST, "[]")
        val offline = """{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":false}"""
        // The store was read while npm's search answered, and has been out of reach since.
        answer(STORE, """{"available":[{"name":"wind","version":"1.0.0","description":"Wind instruments"}],"installed":[],"updates":[],"installing":[]}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        session.loadCatalog(0)
        answer(STORE, offline)
        session.reloadHousekeeping()
        val asks = AtomicInteger()
        boat.instead["/skServer/appstore/install-with-deps"] = {
            asks.incrementAndGet()
            boat.json("""{"queued":["wind"]}""")
        }
        val log = "/skServer/appstore/installLog/wind"
        // Signal K has no log for a package until npm begins with it.
        answer(log, """{"error":"No install log for wind"}""", 404)
        /** One more reading of the store, and of npm's log after it. */
        suspend fun read() {
            val logs = boat.asked.count { it == log }
            session.reloadHousekeeping()
            withTimeout(10.seconds) { while (boat.asked.count { it == log } == logs) delay(20) }
            delay(200)
        }
        session.installPlugin("wind", "1.0.0")
        assertEquals(setOf("wind"), session.installs.value)
        // It stays listed as it was last known, and says that it is being installed.
        val held = session.plugins.value.plugins.all.single { it.id == "wind" }
        assertEquals(PluginChange(PluginChange.Step.WORKING, PluginChange.Kind.INSTALL), held.change)
        assertEquals("1.0.0", held.version)
        assertNull(held.installed)
        // Asking again does nothing, and neither does a restart, which would cut it off.
        session.installPlugin("wind", "1.0.0")
        session.restartServer()
        assertEquals(1, asks.get())
        assertTrue(boat.answers.toString(), boat.answers.none { "/skServer/restart" in it })
        read()
        assertEquals(setOf("wind"), session.installs.value)
        // The log of an earlier try is not about this one.
        answer(log, """{"log":"npm error","code":1,"version":"0.9.0"}""")
        read()
        assertEquals(setOf("wind"), session.installs.value)
        // npm is at work on it.
        answer(log, """{"log":"added 1 package","version":"1.0.0"}""")
        read()
        assertEquals(setOf("wind"), session.installs.value)
        // A store that is turned off says nothing of it either.
        answer(STORE, """{"message":"Not found"}""", 404)
        read()
        assertEquals(setOf("wind"), session.installs.value)
        answer(log, """{"log":"added 1 package","code":0,"version":"1.0.0"}""")
        read()
        assertEquals(emptySet<String>(), session.installs.value)
        assertTrue(session.plugins.value.plugins.all.none { it.id == "wind" })
        // When the log from before can't be read, nothing could tell this try from an earlier one, so nothing is asked.
        answer("/skServer/appstore/installLog/depth", """{"message":"No"}""", 503)
        assertEquals("No", runCatching { session.installPlugin("depth", "1.0.0") }.exceptionOrNull()?.message)
        assertEquals(1, asks.get())
        assertEquals(emptySet<String>(), session.installs.value)
        assertFalse(session.housekeeping.value.isHolding)
        coroutineContext.cancelChildren()
    }

    /** The phone changes networks, or Signal K restarts: either way the app connects again, and reads what Signal K needs. */
    private suspend fun Session.connectAgain() {
        val before = boat.eventSocket
        leave()
        reconnect()
        withTimeout(20.seconds) { while (boat.eventSocket.let { it == null || it === before }) delay(20) }
        withTimeout(20.seconds) { state.first { it.url != null } }
    }

    private val said = AtomicInteger()

    /** Signal K says something, as it does every few seconds, and the app has heard it. */
    private suspend fun Session.hearSignalK() {
        val rate = said.incrementAndGet()
        boat.eventSocket!!.send("""{"type":"SERVERSTATISTICS","data":{"providerStatistics":{"gps":{"deltaRate":$rate}}}}""")
        withTimeout(10.seconds) { connections.first { it.rates["gps"] == rate.toDouble() } }
    }

    /** Has the held installs looked up, and waits until npm's log for one was asked for again. */
    private suspend fun Session.lookUp(log: String) {
        val logs = boat.asked.count { it == log }
        reloadHousekeeping()
        withTimeout(10.seconds) { while (boat.asked.count { it == log } == logs) delay(20) }
        delay(200)
    }

    @Test fun anInstallTheStoreLeavesOutIsLetGoOnceSignalKHasRestartedAndNotWhenTheAppOnlyConnectedAgain() = runBlocking<Unit> {
        boat.startId = "first"
        answer(LIST, "[]")
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":false}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        val install = "/skServer/appstore/install-with-deps"
        val log = "/skServer/appstore/installLog/wind"
        // npm that a signal ended has a code of nothing, which is a result too.
        answer(log, """{"error":"No install log for wind"}""", 404)
        session.installPlugin("wind", "1.0.0")
        answer(log, """{"log":"npm","version":"1.0.0","code":null}""")
        session.reloadHousekeeping()
        withTimeout(10.seconds) { while (session.installs.value.isNotEmpty()) delay(20) }
        // One waits behind another that npm is at work on, and has no log yet. One's answer was lost while Signal K looks it up.
        val depth = "/skServer/appstore/installLog/depth"
        answer(depth, """{"error":"No install log for depth"}""", 404)
        answer("/skServer/appstore/installLog/tides", """{"error":"No install log for tides"}""", 404)
        session.installPlugin("depth", "1.0.0")
        answer(install, "<html>Bad gateway</html>", 502)
        assertTrue(runCatching { session.installPlugin("tides", "1.0.0", newsMs = 200) }.exceptionOrNull() is IOException)
        session.hearSignalK()
        // The phone changed networks. Signal K is in the run it was in, so both can still begin.
        session.connectAgain()
        session.lookUp(depth)
        assertEquals(setOf("depth", "tides"), session.installs.value)
        assertTrue(session.housekeeping.value.isHolding)
        // A Signal K that restarted has forgotten its queue and its logs, so nothing more can be learned of either.
        boat.startId = "second"
        session.connectAgain()
        session.reloadHousekeeping()
        withTimeout(20.seconds) { while (session.installs.value.isNotEmpty()) delay(20) }
        // The run the app knew can have been gone when it asked, on a connection that hadn't noticed. Until that run is
        // heard from again, the next one is taken for the one that was asked, and only the one after it has forgotten.
        boat.instead.remove(install)
        session.installPlugin("depth", "1.0.0")
        boat.startId = "third"
        session.connectAgain()
        session.lookUp(depth)
        assertEquals(setOf("depth"), session.installs.value)
        boat.startId = "fourth"
        session.connectAgain()
        session.reloadHousekeeping()
        withTimeout(20.seconds) { while (session.installs.value.isNotEmpty()) delay(20) }
        // One whose run was heard from after it was asked is known to be of that run, and the next run has forgotten it.
        session.installPlugin("depth", "1.0.0")
        session.hearSignalK()
        boat.startId = "later"
        session.connectAgain()
        session.reloadHousekeeping()
        withTimeout(20.seconds) { while (session.installs.value.isNotEmpty()) delay(20) }
        // Signal K is in another run by the time npm's log was read, so nothing is sent.
        val release = CountDownLatch(1)
        boat.instead[log] = {
            release.await(10, TimeUnit.SECONDS)
            boat.json("""{"error":"No install log for wind"}""", 404)
        }
        val sent = boat.answers.count { "install-with-deps" in it }
        val late = async { runCatching { session.installPlugin("wind", "1.0.0", newsMs = 200) }.exceptionOrNull() }
        withTimeout(10.seconds) { while (session.installs.value.isEmpty()) delay(20) }
        boat.startId = "fifth"
        session.connectAgain()
        release.countDown()
        assertTrue(late.await() is IOException)
        assertEquals(sent, boat.answers.count { "install-with-deps" in it })
        assertEquals(emptySet<String>(), session.installs.value)
        coroutineContext.cancelChildren()
    }

    @Test fun aRunThatSaysHelloWhileAnInstallIsAskedIsTakenForTheOneThatHasIt() = runBlocking<Unit> {
        boat.startId = "first"
        answer(LIST, "[]")
        val leftOut = """{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":false}"""
        answer(STORE, leftOut)
        val session = looking()
        session.until { !it.plugins.isPending }
        val install = "/skServer/appstore/install-with-deps"
        val log = "/skServer/appstore/installLog/wind"
        answer(log, """{"error":"No install log for wind"}""", 404)
        // The run the app knew is gone, on a connection that hasn't noticed. The one that takes the install asks npm first,
        // and says hello to the app before it answers.
        val release = CountDownLatch(1)
        boat.instead[install] = {
            release.await(10, TimeUnit.SECONDS)
            boat.json("""{"queued":["wind"]}""")
        }
        val asked = async { runCatching { session.installPlugin("wind", "1.0.0", newsMs = 200) } }
        withTimeout(10.seconds) { while (boat.asked.none { it == install }) delay(20) }
        boat.startId = "second"
        session.connectAgain()
        release.countDown()
        asked.await()
        session.lookUp(log)
        assertEquals(setOf("wind"), session.installs.value)
        // What Signal K sends of the boat is word from the run as much as what it says of itself.
        val held = withContext(session.line) { session.installHolders["wind"] as Session.Install }
        boat.socket!!.send("""{"context":"vessels.self","updates":[]}""")
        withTimeout(10.seconds) { while (!withContext(session.line) { held.isRunKnown }) delay(20) }
        // A package the store lists as under way stays held through a restart: the store that lists it is the new run's.
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[{"name":"wind","version":"1.0.0","isInstalling":true}]}""")
        boat.startId = "third"
        session.connectAgain()
        session.reloadHousekeeping()
        session.until { state -> state.plugins.all.any { it.id == "wind" && it.change != null } }
        assertEquals(setOf("wind"), session.installs.value)
        coroutineContext.cancelChildren()
    }

    @Test fun anInstallIsNotSentOnceTheAppLostSignalKWhileNpmsLogWasRead() = runBlocking<Unit> {
        boat.startId = "first"
        answer(LIST, "[]")
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":false}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        val release = CountDownLatch(1)
        boat.instead["/skServer/appstore/installLog/wind"] = {
            release.await(10, TimeUnit.SECONDS)
            boat.json("""{"error":"No install log for wind"}""", 404)
        }
        val asked = async { runCatching { session.installPlugin("wind", "1.0.0", newsMs = 200) }.exceptionOrNull() }
        withTimeout(10.seconds) { while (session.installs.value.isEmpty()) delay(20) }
        // The connection closes, and the next one can be to another run.
        boat.socket!!.close(1001, null)
        withTimeout(10.seconds) { while (withContext(session.line) { session.startId } != null) delay(20) }
        release.countDown()
        assertTrue(asked.await() is IOException)
        assertEquals(0, boat.answers.count { "install-with-deps" in it })
        coroutineContext.cancelChildren()
    }

    @Test fun anInstallAskedBetweenConnectionsIsOfTheRunTheNextOneNamesAndARestartEndsAHoldWhoseLogCannotBeRead() = runBlocking<Unit> {
        boat.startId = "first"
        answer(LIST, "[]")
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":false}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        val log = "/skServer/appstore/installLog/wind"
        answer(log, """{"error":"No install log for wind"}""", 404)
        // Signal K restarted, and the install is asked before it has said which run this is.
        boat.startId = "second"
        session.leave()
        val install = withContext(session.line) { session.hold("wind", "1.0.0").also { it.isAnswered = true } }
        assertNull(install.startId)
        session.reconnect()
        withTimeout(20.seconds) { session.state.first { it.url != null } }
        withTimeout(20.seconds) { while (install.startId == null) delay(20) }
        session.lookUp(log)
        assertEquals(setOf("wind"), session.installs.value)
        // The next run has forgotten it, which counts though its log can't be read.
        answer(log, """{"message":"No"}""", 503)
        boat.startId = "third"
        session.connectAgain()
        session.reloadHousekeeping()
        withTimeout(20.seconds) { while (session.installs.value.isNotEmpty()) delay(20) }
        coroutineContext.cancelChildren()
    }

    @Test fun anInstallWhoseAnswerWasLostAndThatNpmNeverBeganOnIsLetGoOnceSignalKHasHadLongerThanALookupTakes() = runBlocking<Unit> {
        answer(LIST, "[]")
        val leftOut = """{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":false}"""
        answer(STORE, leftOut)
        val session = looking()
        session.until { !it.plugins.isPending }
        val install = "/skServer/appstore/install-with-deps"
        fun log(id: String) = "/skServer/appstore/installLog/$id"
        val none = """{"error":"No install log"}"""
        // An earlier try at tides has left its log.
        val earlier = """{"log":"npm error","version":"1.0.0","code":1}"""
        answer(log("tides"), earlier)
        answer(log("wind"), none, 404)
        answer(log("depth"), none, 404)
        // Signal K answered for depth. Something in between answered for the other two.
        answer(install, """{"queued":["depth"]}""")
        session.installPlugin("depth", "1.0.0")
        answer(install, "<html>Bad gateway</html>", 502)
        assertTrue(runCatching { session.installPlugin("wind", "1.0.0", newsMs = 100) }.exceptionOrNull() is IOException)
        assertTrue(runCatching { session.installPlugin("tides", "1.0.0", newsMs = 100) }.exceptionOrNull() is IOException)
        val all = setOf("depth", "wind", "tides")
        /** One more reading of the store, and of npm's logs after it. */
        suspend fun read() {
            val logs = boat.asked.count { it == log("depth") }
            session.reloadHousekeeping()
            withTimeout(10.seconds) { while (boat.asked.count { it == log("depth") } == logs) delay(20) }
            delay(300)
        }
        read()
        assertEquals(all, session.installs.value)
        // Signal K has had longer than a lookup can take.
        val start = session.now()
        session.uptime = { start + LOOKUP_LIMIT_MS + 1_000 }
        // Its saved copy of the store doesn't say what is waiting.
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":false,"fromCache":true}""")
        read()
        assertEquals(all, session.installs.value)
        // One the store lists as waiting, and one npm has begun on, under this version or another, are still to come.
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[{"name":"wind","isWaiting":true}],"storeAvailable":false}""")
        answer(log("tides"), """{"log":"npm","version":"1.0.0"}""")
        read()
        assertEquals(all, session.installs.value)
        answer(log("tides"), """{"log":"npm","version":"0.9.0"}""")
        read()
        assertEquals(all, session.installs.value)
        // A log that can't be read says nothing.
        answer(STORE, leftOut)
        answer(log("wind"), """{"message":"No"}""", 503)
        read()
        assertEquals(all, session.installs.value)
        // With only the earlier try's log, nothing is to come. The one Signal K answered for is, and so is the one its store
        // listed as waiting: that reached Signal K, which sets no limit on how long one waits behind another.
        answer(log("wind"), none, 404)
        answer(log("tides"), earlier)
        read()
        assertEquals(setOf("depth", "wind"), session.installs.value)
        // One with no log that the store never listed is let go too.
        answer(install, "<html>Bad gateway</html>", 502)
        answer(log("kelp"), none, 404)
        session.uptime = { start }
        assertTrue(runCatching { session.installPlugin("kelp", "1.0.0", newsMs = 100) }.exceptionOrNull() is IOException)
        read()
        assertEquals(setOf("depth", "wind", "kelp"), session.installs.value)
        session.uptime = { start + LOOKUP_LIMIT_MS + 1_000 }
        // Something in between that has no such page hasn't read npm's log, which Signal K says in its own words.
        answer(log("kelp"), "<html>Not found</html>", 404)
        read()
        assertEquals(setOf("depth", "wind", "kelp"), session.installs.value)
        answer(log("kelp"), none, 404)
        read()
        assertEquals(setOf("depth", "wind"), session.installs.value)
        coroutineContext.cancelChildren()
    }

    @Test fun anInstallTheStoreListedAndThenLeavesOutStaysHeldAndNewsDuringTheLookAtNpmsLogIsKept() = runBlocking<Unit> {
        answer(LIST, "[]")
        answer(STORE, """{"available":[{"name":"wind","version":"1.0.0"}],"installed":[],"updates":[],"installing":[]}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        val working = """{"available":[{"name":"wind","version":"1.0.0"}],"installed":[],"updates":[],"installing":[{"name":"wind","isInstalling":true}]}"""
        boat.instead["/skServer/appstore/install-with-deps"] = {
            answer(STORE, working)
            boat.json("""{"queued":["wind"]}""")
        }
        val log = "/skServer/appstore/installLog/wind"
        answer(log, """{"log":"npm","version":"1.0.0"}""")
        session.installPlugin("wind", "1.0.0")
        assertEquals(setOf("wind"), session.installs.value)
        // npm's search stopped answering, and the store leaves the install out while npm works on.
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":false}""")
        session.reloadHousekeeping()
        session.restartServer()
        assertEquals(setOf("wind"), session.installs.value)
        assertTrue(boat.answers.toString(), boat.answers.none { "/skServer/restart" in it })
        // The copy of the store that Signal K keeps for when it has no internet is from before the install.
        answer(STORE, """{"available":[{"name":"wind","version":"1.0.0"}],"installed":[],"updates":[],"installing":[{"name":"wind","installFailed":true}],"storeAvailable":false,"fromCache":true}""")
        session.reloadHousekeeping()
        assertEquals(setOf("wind"), session.installs.value)
        // Someone else begins an install while the log is asked for. That news is newer than the store's answer.
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":false}""")
        boat.instead[log] = {
            boat.eventSocket!!.send("""{"type":"APP_STORE_CHANGED","data":{"installed":[],"updates":[],"installing":[{"name":"depth","isInstalling":true}]}}""")
            Thread.sleep(300)
            boat.json("""{"log":"added 1 package","version":"1.0.0","code":0}""")
        }
        session.reloadHousekeeping()
        withTimeout(10.seconds) { while (session.installs.value.isNotEmpty()) delay(20) }
        assertTrue(session.housekeeping.value.housekeeping.isChanging)
        coroutineContext.cancelChildren()
    }

    @Test fun anInstallThatLosesTheConnectionCountsOnceTheBoatIsBackAndItsStoreListsIt() = runBlocking<Unit> {
        answer(LIST, "[]")
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[]}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        val asks = AtomicInteger()
        val release = CountDownLatch(1)
        boat.instead["/skServer/appstore/install-with-deps"] = {
            asks.incrementAndGet()
            release.await(10, TimeUnit.SECONDS)
            boat.json("""{"queued":["wind"]}""")
        }
        val first = async { runCatching { session.installPlugin("wind", "1.0.0", limitMs = 300, newsMs = 5_000, backMs = 10_000) }.exceptionOrNull() }
        withTimeout(10.seconds) { while (asks.get() == 0) delay(20) }
        session.leave()
        delay(1_000)
        // Nothing is said and nothing is let go while the boat is away.
        assertEquals(setOf("wind"), session.installs.value)
        assertTrue(first.isActive)
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[{"name":"wind","isInstalling":true}]}""")
        session.reconnect()
        assertNull(first.await())
        assertEquals(1, asks.get())
        assertEquals(setOf("wind"), session.installs.value)
        // The answer was lost, so npm's log says when it has ended.
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[{"name":"wind","installFailed":true}]}""")
        answer("/skServer/appstore/installLog/wind", """{"log":"npm error","version":"1.0.0","code":1}""")
        session.reloadHousekeeping()
        withTimeout(10.seconds) { while (session.installs.value.isNotEmpty()) delay(20) }
        release.countDown()
        coroutineContext.cancelChildren()
    }

    @Test fun anInstallWithoutAnAnswerCountsWhenTheStoreListsThePackageAsInstalled() = runBlocking<Unit> {
        answer(LIST, "[]")
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[]}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        val release = CountDownLatch(1)
        boat.instead["/skServer/appstore/install-with-deps"] = {
            // npm is done before the answer gets here, and the store no longer lists a change.
            answer(STORE, """{"available":[],"installed":[{"name":"wind","installedVersion":"1.0.0"}],"updates":[],"installing":[]}""")
            release.await(10, TimeUnit.SECONDS)
            boat.json("""{"queued":["wind"]}""")
        }
        session.installPlugin("wind", "1.0.0", limitMs = 300, newsMs = 5_000)
        assertEquals("1.0.0", session.plugins.value.plugins.all.single { it.id == "wind" }.installed?.version)
        release.countDown()
        coroutineContext.cancelChildren()
    }

    @Test fun signingOutLetsGoOfWhatWasHeldAndAnOldRequestLetsGoOfNothingNew() = runBlocking<Unit> {
        answer(LIST, "[]")
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[]}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        val asks = AtomicInteger()
        val release = CountDownLatch(1)
        boat.instead["/skServer/appstore/install-with-deps"] = {
            asks.incrementAndGet()
            release.await(10, TimeUnit.SECONDS)
            boat.json("""{"queued":["wind"]}""")
        }
        val old = async { runCatching { session.installPlugin("wind", "1.0.0", limitMs = 1_000, newsMs = 200, backMs = 200) } }
        withTimeout(10.seconds) { while (asks.get() == 0) delay(20) }
        session.signOut()
        assertEquals(emptySet<String>(), session.installs.value)
        // Whoever is here next holds the same package, and the old request ending leaves that alone.
        val holder = Any()
        session.installHolders["wind"] = holder
        session.installsNow.value = setOf("wind")
        old.await()
        assertEquals(setOf("wind"), session.installs.value)
        release.countDown()
        coroutineContext.cancelChildren()
    }

    @Test fun anInstallIsNotSentOnceSomeoneSignedOutWhileNpmsLogWasRead() = runBlocking<Unit> {
        answer(LIST, "[]")
        answer(STORE, """{"available":[],"installed":[],"updates":[],"installing":[]}""")
        val session = looking()
        session.until { !it.plugins.isPending }
        val log = "/skServer/appstore/installLog/wind"
        val release = CountDownLatch(1)
        boat.instead[log] = {
            release.await(10, TimeUnit.SECONDS)
            boat.json("""{"error":"No install log for wind"}""", 404)
        }
        val old = async { runCatching { session.installPlugin("wind", "1.0.0", newsMs = 200, backMs = 200) }.exceptionOrNull() }
        withTimeout(10.seconds) { while (log !in boat.asked) delay(20) }
        session.signOut()
        release.countDown()
        assertTrue(old.await() is IOException)
        assertEquals(emptyList<String>(), boat.answers.filter { "install-with-deps" in it })
        assertEquals(emptySet<String>(), session.installs.value)
        coroutineContext.cancelChildren()
    }

    @Test fun anUpdateGoesToWhatTheStoreHasWhenItIsAskedForAndNotAtAllWhenTheStoreCannotSay() = runBlocking<Unit> {
        answer(LIST, "[${plugin("wind", """{"enabled":true}""")},${plugin("depth", """{"enabled":true}""")}]")
        fun offers(updates: String, more: String = "") = answer(STORE, """{"available":[],"installed":[],"updates":[$updates],"installing":[]$more}""")
        offers("""{"name":"signalk-wind","version":"2.0.0"},{"name":"signalk-depth","version":"1.5.0"}""")
        val session = looking()
        session.until { state -> state.plugins.all.count { it.hasUpdate } == 2 }
        fun sent() = boat.answers.filter { "install-with-deps" in it }
        // Someone else moved on since the app last heard, and it still shows 2.0.0.
        offers("""{"name":"signalk-wind","version":"3.0.0"},{"name":"signalk-depth","version":"1.5.0","updateDisabled":true}""")
        val moved = """{"available":[],"installed":[],"updates":[{"name":"signalk-wind","version":"3.0.0"},{"name":"signalk-depth","version":"1.5.0","updateDisabled":true}],"installing":[]}"""
        val release = CountDownLatch(1)
        boat.instead[STORE] = {
            release.await(10, TimeUnit.SECONDS)
            boat.json(moved)
        }
        val reads = boat.asked.count { it == STORE }
        val both = listOf(async { session.updatePlugin("signalk-wind", newsMs = 200) }, async { session.updatePlugin("signalk-depth", newsMs = 200) })
        // Both go by one read of the store.
        withTimeout(10.seconds) { while (boat.asked.count { it == STORE } == reads) delay(20) }
        delay(300)
        assertEquals(reads + 1, boat.asked.count { it == STORE })
        release.countDown()
        both.forEach { it.await() }
        // The one the server no longer offers isn't sent, and the page no longer offers it.
        assertTrue(sent().toString(), sent().single().contains(""""name":"signalk-wind","version":"3.0.0""""))
        session.until { state -> state.plugins.all.none { it.id == "signalk-depth" && it.hasUpdate } }
        // Someone who leaves the page has still asked.
        offers("""{"name":"signalk-depth","version":"1.6.0"}""")
        val held = CountDownLatch(1)
        boat.instead[STORE] = {
            held.await(10, TimeUnit.SECONDS)
            boat.json("""{"available":[],"installed":[],"updates":[{"name":"signalk-depth","version":"1.6.0"}],"installing":[]}""")
        }
        val left = launch { session.updatePlugin("signalk-depth", newsMs = 200) }
        delay(200)
        left.cancel()
        held.countDown()
        withTimeout(10.seconds) { while (sent().size < 2) delay(20) }
        assertTrue(sent().last().contains(""""name":"signalk-depth","version":"1.6.0""""))
        // The store lists how they ended, which lets go of what was asked for.
        answer(STORE, """{"available":[],"installed":[{"name":"signalk-wind"},{"name":"signalk-depth"}],"updates":[],"installing":[{"name":"signalk-wind"},{"name":"signalk-depth"}]}""")
        withTimeout(10.seconds) { while (session.installs.value.isNotEmpty()) delay(20) }
        answer(STORE, """{"message":"No"}""", 503)
        assertTrue(runCatching { session.updatePlugin("signalk-wind", newsMs = 200) }.exceptionOrNull() is IOException)
        // An answer that isn't the store's whole answer, though it lists an update, sends nothing.
        answer(STORE, """{"updates":[{"name":"signalk-wind","version":"9.0.0"}]}""")
        assertTrue(runCatching { session.updatePlugin("signalk-wind", newsMs = 200) }.exceptionOrNull() is IOException)
        offers("", ""","storeAvailable":false""")
        assertEquals("This needs the internet.", runCatching { session.updatePlugin("signalk-wind", newsMs = 200) }.exceptionOrNull()?.message)
        assertEquals(2, sent().size)
        // After a failure Signal K lists the package in `installing` and `available` only, and trying again goes to what `available` has.
        answer(STORE, """{"available":[{"name":"signalk-wind","version":"3.0.0","installedVersion":"1.0.0"}],"installed":[],"updates":[],"installing":[{"name":"signalk-wind","version":"3.0.0","installFailed":true}]}""")
        session.updatePlugin("signalk-wind", newsMs = 200)
        assertTrue(sent().toString(), sent().size == 3 && sent().last().contains(""""name":"signalk-wind","version":"3.0.0""""))
        coroutineContext.cancelChildren()
    }

    @Test fun asksNpmForAPackagesVersionsInItsShortFormAndSaysWhenItCannot() = runBlocking<Unit> {
        val session = looking()
        session.npmUrl = boat.url
        boat.instead["/@scope%2fsignalk-wind"] = { boat.json("""{"versions":{"1.0.0":{},"2.0.0":{"deprecated":"broken"}},"dist-tags":{"latest":"1.0.0"}}""") }
        val found = session.pluginVersions("@scope/signalk-wind")
        assertEquals(listOf("1.0.0"), found.all)
        assertEquals("1.0.0", found.newest)
        // One npm doesn't have has nothing to choose from, and anything else it says is a failure.
        answer("/signalk-gone", """{"error":"Not found"}""", 404)
        assertEquals(emptyList<String>(), session.pluginVersions("signalk-gone").all)
        answer("/signalk-down", "{}", 503)
        assertTrue(runCatching { session.pluginVersions("signalk-down") }.exceptionOrNull() is IOException)
        for (odd in listOf("[]", """{"error":"rate limited"}""", """{"dist-tags":{"latest":"1.5.0"}}""", "<html>")) {
            answer("/signalk-odd", odd)
            assertTrue(odd, runCatching { session.pluginVersions("signalk-odd") }.exceptionOrNull() is IOException)
        }
        // An answer that sends the app on to another address isn't followed, and one that is too long isn't read to its end.
        boat.instead["/signalk-moved"] = { MockResponse(302, headersOf("Location", boat.url + "/@scope%2fsignalk-wind"), "") }
        assertTrue(runCatching { session.pluginVersions("signalk-moved") }.exceptionOrNull() is IOException)
        assertTrue(runCatching { session.pluginVersions("@scope/signalk-wind", limit = 20) }.exceptionOrNull() is IOException)
        assertEquals(listOf("1.0.0"), session.pluginVersions("@scope/signalk-wind", limit = 200).all)
        coroutineContext.cancelChildren()
    }

    @Test fun anUpdateWaitsForAStoreThatAsksNpmFirstAndDoesNotGoByTheReadOfWhoeverWasHereBefore() = runBlocking<Unit> {
        answer(LIST, "[${plugin("wind", """{"enabled":true}""")}]")
        val offer = """{"available":[{"name":"signalk-wind","version":"2.0.0"}],"installed":[],"updates":[{"name":"signalk-wind","version":"2.0.0"}],"installing":[]}"""
        answer(STORE, offer)
        val session = looking()
        session.until { state -> state.plugins.all.any { it.hasUpdate } }
        fun sent() = boat.answers.filter { "install-with-deps" in it }
        // The server asks npm before it answers, which takes longer than other answers may.
        boat.instead[STORE] = {
            Thread.sleep(600)
            boat.json(offer)
        }
        assertTrue(runCatching { session.updatePlugin("signalk-wind", limitMs = 300, newsMs = 200) }.exceptionOrNull() is IOException)
        assertEquals(0, sent().size)
        session.updatePlugin("signalk-wind", newsMs = 200)
        assertEquals(1, sent().size)
        boat.instead.remove(STORE)
        answer(STORE, """{"available":[],"installed":[{"name":"signalk-wind"}],"updates":[],"installing":[{"name":"signalk-wind","pendingVersion":"2.0.0"}]}""")
        session.reloadHousekeeping()
        withTimeout(10.seconds) { while (session.installs.value.isNotEmpty()) delay(20) }
        // A read that is still on its way when someone else signs in says nothing to them.
        val held = CountDownLatch(1)
        val isHeld = AtomicBoolean(true)
        boat.instead[STORE] = {
            if (isHeld.get()) held.await(10, TimeUnit.SECONDS)
            boat.json(offer)
        }
        val reads = boat.asked.count { it == STORE }
        val old = async { runCatching { session.updatePlugin("signalk-wind", newsMs = 200) }.exceptionOrNull() }
        withTimeout(10.seconds) { while (boat.asked.count { it == STORE } == reads) delay(20) }
        isHeld.set(false)
        session.signOut()
        withTimeout(20.seconds) { session.state.first { it.connection == Connection.LOCKED } }
        session.signIn(session.state.value.url!!, "skipper", "right")
        withTimeout(20.seconds) { session.state.first { it.connection == Connection.OPEN } }
        withTimeout(5.seconds) { session.updatePlugin("signalk-wind", newsMs = 200) }
        assertEquals(2, sent().size)
        held.countDown()
        assertTrue(old.await() is IOException)
        assertEquals(2, sent().size)
        coroutineContext.cancelChildren()
    }
}
