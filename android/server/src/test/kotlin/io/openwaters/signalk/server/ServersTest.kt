package io.openwaters.signalk.server

import io.openwaters.signalk.core.Look
import io.openwaters.signalk.core.Background
import io.openwaters.signalk.core.AccessRequest
import io.openwaters.signalk.core.Address
import io.openwaters.signalk.core.Attention
import io.openwaters.signalk.core.BoatNotification
import io.openwaters.signalk.core.Expiration
import io.openwaters.signalk.core.Permission
import io.openwaters.signalk.core.SettingsFile
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.coroutines.yield
import kotlinx.serialization.json.Json
import okhttp3.tls.HeldCertificate
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import mockwebserver3.MockResponse
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.util.concurrent.CountDownLatch
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.seconds
import kotlinx.serialization.json.JsonArray
import java.io.IOException

class ServersTest {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val closing = mutableListOf<AutoCloseable>()
    private val store = object : ServerStore {
        var kept = emptyList<SavedServer>()
        override fun load() = kept
        override fun save(servers: List<SavedServer>) { kept = servers }
        override var openId: String? = null
    }
    private val servers by lazy { Servers(store, Clients(), scope).apply { isRunning = true } }

    @After fun close() {
        scope.cancel()
        closing.forEach { it.close() }
    }

    private fun boat(self: String = AURORA, certificate: HeldCertificate? = null, port: Int = 0, isLocked: Boolean = true) =
        FakeBoat(self, certificate, port, isLocked).also(closing::add)

    private suspend fun add(url: String) = servers.add(servers.reach(listOf(url)) as Reached.Boat, "boat")!!
    private suspend fun Session.until(condition: (SessionState) -> Boolean) = withTimeout(20.seconds) { state.first(condition) }
    private suspend fun until(condition: () -> Boolean) = withTimeout(20.seconds) { while (!condition()) delay(20.milliseconds) }
    private suspend fun Session.signedIn() = also {
        until { it.connection == Connection.LOCKED }
        signIn(state.value.url!!, "skipper", "right")
        until { it.connection == Connection.OPEN }
    }

    /** A boat where Tides fails and Wind waits for a restart. */
    private fun busyBoat(isLocked: Boolean = true) = boat(isLocked = isLocked).apply {
        instead["/skServer/plugins"] = { json("""[{"id":"tides","packageName":"tides","name":"Tides","version":"1.0.0","data":{"enabled":true}},{"id":"wasm","packageName":"wasm","name":"Wasm","version":"1.0.0","type":"wasm","state":"disabled","data":{}}]""") }
        instead["/skServer/appstore/available/"] = { json("""{"available":[],"installed":[],"updates":[],"installing":[{"name":"wind","displayName":"Wind"}],"storeAvailable":true}""") }
        events += """{"type":"PROVIDERSTATUS","data":[{"id":"tides","statusType":"plugin","type":"error","message":"No answer"}]}"""
    }

    private suspend fun Session.untilHouse(condition: (HousekeepingState) -> Boolean) = withTimeout(20.seconds) { housekeeping.first(condition) }

    @Test fun hearsWhatSignalKNeedsOnlyWhileSomeoneCanSeeIt() = runBlocking<Unit> {
        val boat = busyBoat()
        val session = add(boat.url).signedIn()
        delay(300.milliseconds)
        assertNull(boat.eventSocket)
        val looking = launch { session.housekeeping.collect {} }
        val state = session.untilHouse { !it.housekeeping.isPending }
        assertEquals(listOf("Wasm can’t run"), state.notices.map { it.title })
        assertEquals("Wind", state.waitingForRestart)
        assertEquals("Tides", state.housekeeping.checking)
        looking.cancel()
        until { boat.eventSocket == null }
        // What it said stays for the badge.
        assertEquals(2, session.housekeeping.value.count)
        session.signOut()
        until { session.housekeeping.value.count == 0 }
    }

    @Test fun someoneWhoIsNoAdminHearsNothingOfIt() = runBlocking<Unit> {
        val boat = busyBoat().apply { level = "readwrite" }
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        delay(500.milliseconds)
        assertNull(boat.eventSocket)
        assertFalse("/skServer/plugins" in boat.asked)
        looking.cancel()
    }

    @Test fun dismissesForEveryone() = runBlocking<Unit> {
        val boat = busyBoat()
        var kept = "{}"
        val path = "/signalk/v1/applicationData/global/signalk-ui-failing-addons/1.0.0"
        boat.instead[path] = { boat.json(kept) }
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        val notice = session.untilHouse { !it.housekeeping.isPending }.notices.single()
        boat.instead[path] = { boat.json("""{"message":"Disk full"}""", 500) }
        assertEquals("Disk full", runCatching { session.dismiss(notice) }.exceptionOrNull()?.message)
        assertEquals(listOf(notice), session.housekeeping.value.notices)
        assertEquals(mapOf("cantRun wasm" to "Disk full"), session.housekeeping.value.undismissed)
        kept = """{"cantRun wasm":{"at":"2026-06-01T10:00:00Z"}}"""
        boat.instead[path] = { boat.json(kept) }
        session.dismiss(notice)
        assertEquals(emptyList<String>(), session.housekeeping.value.notices.map { it.title })
        assertEquals(emptyMap<String, String>(), session.housekeeping.value.undismissed)
        looking.cancel()
    }

    private val dismissedPath = "/signalk/v1/applicationData/global/signalk-ui-failing-addons/1.0.0"

    @Test fun anOldListEndsNoDismissal() = runBlocking<Unit> {
        val boat = busyBoat()
        boat.instead[dismissedPath] = { boat.json("{}") }
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        session.untilHouse { !it.housekeeping.isPending }
        looking.cancel()
        until { boat.eventSocket == null }
        // While nobody looked, someone installed Moon and dismissed its problem.
        val before = boat.asked.count { it == dismissedPath }
        boat.instead[dismissedPath] = { boat.json("""{"cantRun moon":{"at":"2026-06-01T10:00:00Z"}}""") }
        boat.instead["/skServer/plugins"] = {
            boat.json("""[{"id":"moon","packageName":"moon","name":"Moon","version":"1.0.0","type":"wasm","state":"disabled","data":{}}]""").newBuilder().headersDelay(7, TimeUnit.SECONDS).build()
        }
        val again = launch { session.housekeeping.collect {} }
        session.untilHouse { it.housekeeping.dismissed == setOf("cantRun moon") }
        delay(9.seconds)
        assertEquals("It was only read", before + 1, boat.asked.count { it == dismissedPath })
        assertEquals(setOf("cantRun moon"), session.housekeeping.value.housekeeping.dismissed)
        again.cancel()
    }

    @Test fun aPageInsteadOfTheListEndsNoDismissal() = runBlocking<Unit> {
        val boat = busyBoat()
        boat.instead[dismissedPath] = { boat.json("""{"cantRun wasm":{"at":"2026-06-01T10:00:00Z"}}""") }
        boat.instead["/skServer/plugins"] = { boat.json("<html>Bad gateway</html>") }
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        assertEquals("Can’t reach Signal K.", session.untilHouse { it.error != null }.error)
        delay(6.seconds)
        assertEquals(1, boat.asked.count { it == dismissedPath })
        boat.instead["/skServer/plugins"] = { boat.json("""[{"id":"tides","packageName":"tides","name":"Tides","version":"1.0.0","data":{"enabled":true}}]""") }
        session.untilHouse { it.error == null && !it.housekeeping.isPending }
        looking.cancel()
    }

    @Test fun anOldStoreEndsNoDismissal() = runBlocking<Unit> {
        val boat = busyBoat()
        boat.instead[dismissedPath] = { boat.json("{}") }
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        session.untilHouse { !it.housekeeping.isPending }
        looking.cancel()
        until { boat.eventSocket == null }
        val before = boat.asked.count { it == dismissedPath }
        boat.instead[dismissedPath] = { boat.json("""{"change moon":{"at":"2026-06-01T10:00:00Z"}}""") }
        boat.instead["/skServer/appstore/available/"] = {
            boat.json("""{"available":[],"installed":[],"updates":[],"installing":[{"name":"moon","installFailed":true}]}""").newBuilder().headersDelay(7, TimeUnit.SECONDS).build()
        }
        val again = launch { session.housekeeping.collect {} }
        delay(9.seconds)
        assertEquals("It was only read", before + 1, boat.asked.count { it == dismissedPath })
        assertEquals(setOf("change moon"), session.housekeeping.value.housekeeping.dismissed)
        assertNull(session.housekeeping.value.waitingForRestart)
        again.cancel()
    }

    @Test fun asksTheStoreAgainAfterItCouldNotSay() = runBlocking<Unit> {
        val boat = busyBoat()
        val good = boat.instead["/skServer/appstore/available/"]!!
        boat.instead["/skServer/appstore/available/"] = { boat.json("<html>Bad gateway</html>") }
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        session.untilHouse { it.error != null }
        boat.instead["/skServer/appstore/available/"] = good
        assertEquals("Wind", session.untilHouse { it.error == null && it.waitingForRestart != null }.waitingForRestart)
        looking.cancel()
    }

    @Test fun aRestartFromBeforeAnInstallIsNotSent() = runBlocking<Unit> {
        val boat = busyBoat()
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        session.untilHouse { it.waitingForRestart != null }
        looking.cancel()
        until { boat.eventSocket == null }
        boat.instead["/skServer/appstore/available/"] = {
            boat.json("""{"available":[],"installed":[],"updates":[],"installing":[{"name":"wind"},{"name":"moon","isInstalling":true}]}""").newBuilder().headersDelay(1, TimeUnit.SECONDS).build()
        }
        val again = launch { session.housekeeping.collect {} }
        until { boat.eventSocket != null }
        delay(200.milliseconds)
        assertEquals("Wind", session.housekeeping.value.waitingForRestart)
        session.restartServer()
        assertEquals(emptyList<String>(), boat.answers.toList())
        assertNull(session.housekeeping.value.restart)
        again.cancel()
    }

    @Test fun aRestartIsNotSentBeforeAnyoneSaidThatAnInstallBegan() = runBlocking<Unit> {
        val boat = busyBoat()
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        session.untilHouse { it.waitingForRestart != null }
        looking.cancel()
        until { boat.eventSocket == null }
        boat.instead["/skServer/appstore/available/"] = {
            boat.json("""{"available":[],"installed":[],"updates":[],"installing":[{"name":"wind"},{"name":"moon","isInstalling":true}]}""")
        }
        assertEquals("Wind", session.housekeeping.value.waitingForRestart)
        session.restartServer()
        assertEquals(emptyList<String>(), boat.answers.toList())
        assertNull(session.housekeeping.value.restart)
    }

    /** Every one of its answers is on the way during a look. */
    @Test fun aSlowStoreStillAnswersForARestart() = runBlocking<Unit> {
        val boat = busyBoat()
        val good = boat.instead["/skServer/appstore/available/"]!!
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        session.untilHouse { it.waitingForRestart != null }
        boat.instead["/skServer/appstore/available/"] = { good().newBuilder().headersDelay(4, TimeUnit.SECONDS).build() }
        // The first look is a second away.
        delay(4.seconds)
        session.restartServer()
        assertEquals(Restart.Waiting, session.housekeeping.value.restart)
        assertEquals("PUT /skServer/restart", boat.answers.single())
        looking.cancel()
    }

    @Test fun aConnectionLostBeforeARestartIsSentIsNoRestart() = runBlocking<Unit> {
        val boat = busyBoat()
        val good = boat.instead["/skServer/appstore/available/"]!!
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        session.untilHouse { it.waitingForRestart != null }
        boat.instead["/skServer/appstore/available/"] = { good().newBuilder().headersDelay(3, TimeUnit.SECONDS).build() }
        val restarting = launch { session.restartServer() }
        session.untilHouse { it.restart == Restart.Asking }
        // It can't be found again either.
        boat.instead["/skServer/loginStatus"] = { boat.json("{}", 503) }
        boat.socket!!.close(1001, null)
        restarting.join()
        assertEquals(Restart.Failed("It didn’t answer."), session.housekeeping.value.restart)
        looking.cancel()
    }

    @Test fun aRestartIsNotSentWhenTheStoreCannotSayWhatIsUnderWay() = runBlocking<Unit> {
        val boat = busyBoat()
        val good = boat.instead["/skServer/appstore/available/"]!!
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        session.untilHouse { it.waitingForRestart != null }
        looking.cancel()
        until { boat.eventSocket == null }
        boat.instead["/skServer/appstore/available/"] = { boat.json("""{"message":"Busy"}""", 503) }
        val again = launch { session.housekeeping.collect {} }
        assertEquals("Wind", session.untilHouse { it.error == "Busy" }.waitingForRestart)
        session.restartServer()
        assertEquals(Restart.Failed("Busy"), session.housekeeping.value.restart)
        assertEquals(emptyList<String>(), boat.answers.toList())
        boat.instead["/skServer/appstore/available/"] = good
        session.restartServer()
        assertEquals("PUT /skServer/restart", boat.answers.single())
        again.cancel()
    }

    @Test fun aFailingListDoesNotKeepTheStoreFromBeingAskedAgain() = runBlocking<Unit> {
        val boat = busyBoat()
        val good = boat.instead["/skServer/appstore/available/"]!!
        boat.instead["/skServer/plugins"] = { boat.json("""{"message":"Broken"}""", 500) }
        val asked = AtomicInteger()
        boat.instead["/skServer/appstore/available/"] = { if (asked.incrementAndGet() == 1) boat.json("", 502) else good() }
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        session.untilHouse { it.waitingForRestart == "Wind" }
        looking.cancel()
    }

    @Test fun aStoreTurnedOffForgetsWhatItSaid() = runBlocking<Unit> {
        val boat = busyBoat()
        boat.instead[dismissedPath] = { boat.json("""{"change moon":{"at":"2026-06-01T10:00:00Z"}}""") }
        boat.instead["/skServer/appstore/available/"] = { boat.json("", 404) }
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        session.untilHouse { !it.housekeeping.isPending }
        assertNull(session.housekeeping.value.error)
        delay(6.seconds)
        assertEquals("It was only read", 1, boat.asked.count { it == dismissedPath })
        looking.cancel()
    }

    @Test fun aReasonIsGoneWithItsProblem() = runBlocking<Unit> {
        val boat = busyBoat()
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        val notice = session.untilHouse { !it.housekeeping.isPending }.notices.single()
        boat.instead[dismissedPath] = { boat.json("""{"message":"Disk full"}""", 500) }
        assertTrue(runCatching { session.dismiss(notice) }.isFailure)
        boat.instead["/skServer/plugins"] = { boat.json("[]") }
        boat.eventSocket!!.send("""{"type":"PLUGINS_CHANGED","data":{}}""")
        session.untilHouse { it.notices.isEmpty() && it.undismissed.isEmpty() }
        looking.cancel()
    }

    @Test fun anOlderAnswerOffersNoRestartDuringAnInstall() = runBlocking<Unit> {
        val boat = busyBoat()
        val done = """{"available":[],"installed":[],"updates":[],"installing":[{"name":"wind","displayName":"Wind"}]}"""
        val busy = """{"available":[],"installed":[],"updates":[],"installing":[{"name":"wind","displayName":"Wind"},{"name":"moon","isInstalling":true}]}"""
        val asked = AtomicInteger()
        boat.instead["/skServer/appstore/available/"] = {
            if (asked.incrementAndGet() > 1) boat.json(busy) else {
                while (boat.eventSocket == null) Thread.sleep(10)
                boat.eventSocket!!.send("""{"type":"APP_STORE_CHANGED","data":$busy}""")
                Thread.sleep(300)
                boat.json(done)
            }
        }
        val session = add(boat.url).signedIn()
        val restarts = CopyOnWriteArrayList<String>()
        val looking = launch { session.housekeeping.collect { state -> state.waitingForRestart?.let { restarts += it } } }
        session.untilHouse { it.housekeeping.isChanging }
        assertEquals(emptyList<String>(), restarts.toList())
        assertEquals(2, asked.get())
        looking.cancel()
    }

    @Test fun dismissesOnThisPhoneWithSecurityOff() = runBlocking<Unit> {
        val boat = busyBoat(isLocked = false)
        val session = add(boat.url)
        val looking = launch { session.housekeeping.collect {} }
        val notice = session.untilHouse { !it.housekeeping.isPending }.notices.single()
        session.dismiss(notice)
        assertEquals(emptyList<String>(), session.housekeeping.value.notices.map { it.title })
        assertEquals(setOf("cantRun wasm"), store.kept.single().dismissed)
        assertEquals(setOf("cantRun wasm"), SavedServer.from(store.kept.single().json, emptyMap())!!.dismissed)
        assertFalse(boat.asked.any { "failing" in it })
        looking.cancel()
    }

    @Test fun restartsAndForgetsWhatWaitedOnceItIsBack() = runBlocking<Unit> {
        val boat = busyBoat()
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        session.untilHouse { it.waitingForRestart != null }
        session.restartServer()
        assertEquals(Restart.Waiting, session.housekeeping.value.restart)
        assertEquals("PUT /skServer/restart", boat.answers.single())
        boat.instead["/skServer/appstore/available/"] = { boat.json("""{"available":[],"installed":[],"updates":[],"installing":[]}""") }
        boat.socket!!.close(1001, null)
        val back = session.untilHouse { it.restart == null }
        assertNull(back.waitingForRestart)
        looking.cancel()
    }

    @Test fun aSavedPageOfSettingsWaitsForARestart() = runBlocking<Unit> {
        val boat = busyBoat()
        val file = SettingsFile.all.getValue("timeouts")
        boat.instead[file.load] = { boat.json("""{"staleness":{},"port":3000}""") }
        val session = add(boat.url).signedIn()
        val looking = launch { session.housekeeping.collect {} }
        session.untilHouse { it.waitingForRestart != null }
        val answer = session.load(file)
        boat.instead.remove(file.load)
        val values = JsonObject(mapOf("useDefaultTimeouts" to JsonPrimitive(false)))
        session.save(file.body(values, answer), file, file.restart(values, answer))
        assertEquals("""PUT /skServer/settings {"options":{},"staleness":{"useDefaultTimeouts":false}}""", boat.answers.single())
        assertEquals("Wind and Data timeouts", session.housekeeping.value.waitingForRestart)
        // Saving it again names it once.
        session.save(file.body(values, answer), file, "Data timeouts")
        assertEquals("Wind and Data timeouts", session.housekeeping.value.waitingForRestart)
        assertNull(session.housekeeping.value.housekeeping.restarted().waitingForRestart)
        looking.cancel()
    }

    @Test fun aPageFromSomethingOnTheWayIsNoSettings() = runBlocking<Unit> {
        val boat = busyBoat()
        val file = SettingsFile.all.getValue("boat")
        boat.instead[file.load] = { MockResponse(200, body = "<html>Sign in to the marina</html>") }
        val session = add(boat.url).signedIn()
        assertEquals("Can’t reach Signal K.", runCatching { session.load(file) }.exceptionOrNull()?.message)
    }

    @Test fun saysWhyItCouldNotRestart() = runBlocking<Unit> {
        val boat = busyBoat()
        val session = add(boat.url).signedIn()
        boat.instead["/skServer/restart"] = { boat.json("\"Restart not allowed\"", 401) }
        session.restartServer()
        assertEquals(Restart.Refused, session.housekeeping.value.restart)
        session.forgetRestart()
        boat.instead["/skServer/restart"] = { boat.json("""{"message":"Busy"}""", 503) }
        session.restartServer()
        assertEquals(Restart.Failed("Busy"), session.housekeeping.value.restart)
    }

    @Test fun signsInAndReadsTheBoat() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url)
        session.until { it.connection == Connection.LOCKED }
        assertEquals(emptyList<String>(), boat.secrets.toList())

        val refusal = runCatching { session.signIn(session.state.value.url.orEmpty(), "skipper", "wrong") }.exceptionOrNull()
        assertEquals("Invalid username/password", refusal?.message)

        session.signIn(session.state.value.url.orEmpty(), "skipper", "right")
        assertEquals("night", session.until { it.conditions?.mode != null }.conditions?.mode.let { (it as JsonPrimitive).content })
        withTimeout(5.seconds) { session.saved.first { it.name == "Aurora" } }
        val home = withTimeout(5.seconds) { session.home.first { !it.isLoading } }
        assertEquals(listOf("Dock", "Kip"), home.installed.map { it.name })
        assertEquals(listOf("kip"), home.home!!.items(null).map { it.id })
        assertEquals("good", store.kept.single().tokenFor(boat.url))
        assertFalse("good" in store.kept.single().json.toString() + store.kept.single())
    }

    @Test fun aNewInstallHasTheDemoUntilItIsRemoved() {
        val new = object : ServerStore {
            var kept: List<SavedServer>? = null
            override fun load() = kept
            override fun save(servers: List<SavedServer>) { kept = servers }
            override var openId: String? = null
        }
        val first = Servers(new, Clients(), scope)
        assertEquals(listOf("Demo boat"), first.all.value.map { it.saved.value.name })
        assertNull(first.open.value)

        val second = Servers(new, Clients(), scope)
        assertNull(second.open.value)
        second.open(second.all.value.single())
        assertEquals("Demo boat", second.open.value?.saved?.value?.name)
        second.remove(second.all.value.single())
        val third = Servers(new, Clients(), scope)
        assertEquals(emptyList<Session>(), third.all.value)
        third.openDemo()
        assertEquals(listOf(true), new.kept?.map { it.isDemo })
        assertEquals("Demo boat", Servers(new, Clients(), scope).open.value?.saved?.value?.name)
    }

    /** A list saved before there was a demo has only boats of someone's own. */
    @Test fun theDemoJoinsAListThatNeverHadIt() {
        val own = SavedServer("own", "Aurora", AURORA, listOf("http://aurora.local"), isRenamed = true)
        store.save(listOf(own))
        store.openId = own.id
        val upgraded = Servers(store, Clients(), scope)
        val seen = mutableListOf<List<String>>()
        CoroutineScope(scope.coroutineContext + Dispatchers.Unconfined).launch { upgraded.own.collect { boats -> seen += boats.map { it.id } } }
        val demo = upgraded.openDemo()
        assertEquals(demo, upgraded.open.value)
        assertEquals(demo, upgraded.openDemo())
        assertEquals(own, store.kept.first())
        assertEquals(listOf(false, true), store.kept.map { it.isDemo })
        upgraded.remove(demo)
        assertEquals("own", upgraded.open.value?.id)
        // Whoever watches those boats for alarms doesn't have to start over.
        assertEquals(listOf(listOf("own")), seen)
    }

    @Test fun theDemoLeavesABoatOfSomeonesOwnConnected() = runBlocking<Unit> {
        store.save(listOf(SavedServer.demo().copy(addresses = listOf(boat("urn:mrn:imo:mmsi:244999000", isLocked = false).url))))
        val own = add(boat(isLocked = false).url)
        own.until { it.connection == Connection.OPEN }
        servers.openDemo().until { it.connection == Connection.OPEN }
        assertEquals(Connection.OPEN, own.state.value.connection)
        assertEquals(listOf(true, false), servers.all.value.map { it.saved.value.isDemo })
    }

    @Test fun theDemoIsConnectedOnlyWhileOpen() = runBlocking<Unit> {
        val example = boat("urn:mrn:imo:mmsi:244999000", isLocked = false)
        store.save(listOf(SavedServer.demo().copy(addresses = listOf(example.url))))
        val demo = servers.all.value.single()
        assertNull(servers.open.value)
        servers.open(demo)
        demo.until { it.connection == Connection.OPEN }
        val own = add(boat(isLocked = false).url)
        demo.until { it.connection == Connection.CONNECTING }
        own.until { it.connection == Connection.OPEN }
        until { example.socket != null }
        example.socket = null
        servers.isRunning = false
        servers.isRunning = true
        own.until { it.connection == Connection.OPEN }
        servers.reconnect()
        delay(1.seconds)
        assertNull(example.socket)
        servers.remove(own)
        assertNull(servers.open.value)
        servers.open(demo)
        demo.until { it.connection == Connection.OPEN }
    }

    @Test fun aBoatWithTheDemosIdIsSomeonesOwn() = runBlocking<Unit> {
        store.save(listOf(SavedServer.from(SavedServer.demo().json, emptyMap())!!))
        val own = add(boat("urn:mrn:imo:mmsi:244999000", isLocked = false).url)
        assertEquals(listOf(true, false), servers.all.value.map { it.saved.value.isDemo })
        assertEquals(own, servers.open.value)
        assertEquals(own, add(own.saved.value.addresses.single()))
    }

    @Test fun theDemosAddressIsTheDemoWhereverItIsInTheList() {
        val own = SavedServer("own", "Aurora", SavedServer.demo().self, listOf("http://aurora.local"))
        store.save(listOf(own, SavedServer.demo()))
        val both = Servers(store, Clients(), scope)
        assertEquals(true, both.known(Reached.Boat("https://demo.signalk.org", own.self, null))?.saved?.value?.isDemo)
        assertEquals("own", both.known(Reached.Boat("http://192.168.1.10", own.self, null))?.id)
    }

    /** Two boats often share an address on different networks. One boat's sign-in must not go to the other. */
    @Test fun keepsTheSignInFromAnotherBoat() = runBlocking<Unit> {
        val aurora = boat()
        val session = add(aurora.url).signedIn()
        aurora.close()
        session.until { it.connection == Connection.LOST }
        val other = boat("urn:mrn:signalk:uuid:other", port = aurora.port)
        assertEquals(Trouble.AnotherBoat, session.until { it.trouble != null }.trouble)
        assertTrue(runCatching { session.signIn(session.state.value.url.orEmpty(), "skipper", "right") }.isFailure)
        assertEquals(emptyList<String>(), other.secrets.toList())
        assertEquals("good", session.saved.value.tokenFor(aurora.url))

        val away = boat()
        session.addAddress(away.url, null)
        session.until { it.connection == Connection.LOCKED }
        assertEquals(away.url, session.state.value.url)
    }

    @Test fun closesAWebAppWhenTheBoatIsAnotherOneAndNotWhenItIsLost() = runBlocking<Unit> {
        val aurora = boat()
        val session = add(aurora.url).signedIn()
        var closings = 0
        val watching = launch { session.closings.collect { closings++ } }
        aurora.close()
        session.until { it.connection == Connection.LOST }
        delay(100.milliseconds)
        assertEquals(0, closings)
        boat("urn:mrn:signalk:uuid:other", port = aurora.port)
        until { closings == 1 }
        watching.cancel()
    }

    @Test fun findsTheBoatAgainOnAnotherNetwork() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        val before = boat.socket
        servers.leave()
        assertNull(session.state.value.url)
        // The alarm service counts on this to say when a boat can't be heard.
        assertEquals(Connection.CONNECTING, session.state.value.connection)
        servers.reconnect()
        until { boat.socket !== before }
        assertEquals(boat.url, session.until { it.url != null }.url)
    }

    /** A boat that said it is there has addresses on one network. Another boat can have one of them on another. */
    @Test fun findsOnlyTheBoatThatSaidItIsThere() = runBlocking<Unit> {
        val aurora = boat()
        val wren = boat("urn:mrn:signalk:uuid:wren")
        assertEquals(Reached.Boat(aurora.url, AURORA), servers.reach(listOf(wren.url, aurora.url), self = AURORA))
        assertEquals(Reached.AnotherBoat, servers.reach(listOf(wren.url), self = AURORA))
        assertEquals(Reached.Nobody, servers.reach(listOf("http://127.0.0.1:1"), self = AURORA))
        // One that named no vessel is whoever answers.
        assertEquals(Reached.Boat(wren.url, "urn:mrn:signalk:uuid:wren"), servers.reach(listOf(wren.url, aurora.url)))
    }

    /** The name's address can be another boat on this network while the number's is the wanted one, not yet believed. */
    @Test fun asksAboutACertificateBehindAnotherBoat() = runBlocking<Unit> {
        val wren = boat("urn:mrn:signalk:uuid:wren")
        val aurora = boat(certificate = HeldCertificate.Builder().build())
        for (urls in listOf(listOf(wren.url, aurora.url), listOf(aurora.url, wren.url))) {
            val asked = servers.reach(urls, self = AURORA) as Reached.NewCertificate
            assertEquals(aurora.url, asked.url)
            assertEquals(Reached.Boat(aurora.url, AURORA, asked.sha256), servers.reach(urls, mapOf(aurora.url to asked.sha256), AURORA))
        }
    }

    /** Both addresses of the boat that was chosen are another boat's. Each agreed certificate is kept, so it ends. */
    @Test fun endsWhenEveryCertificateIsAnotherBoats() = runBlocking<Unit> {
        val wrens = List(2) { boat("urn:mrn:signalk:uuid:wren", certificate = HeldCertificate.Builder().build()) }
        val urls = wrens.map { it.url }
        val first = servers.reach(urls, self = AURORA) as Reached.NewCertificate
        val second = servers.reach(urls, mapOf(first.url to first.sha256), AURORA) as Reached.NewCertificate
        assertEquals(urls.toSet(), setOf(first.url, second.url))
        assertEquals(Reached.AnotherBoat, servers.reach(urls, mapOf(first.url to first.sha256, second.url to second.sha256), AURORA))
    }

    /** At a saved boat's address an unknown certificate is more likely another boat's, and agreeing drops the sign-in there. */
    @Test fun aSavedBoatIsNotAskedAboutACertificateBehindAnotherBoat() = runBlocking<Unit> {
        val wren = boat("urn:mrn:signalk:uuid:wren")
        val secure = boat("urn:mrn:signalk:uuid:wren", certificate = HeldCertificate.Builder().build())
        assertEquals(Reached.AnotherBoat, Clients().reach(listOf(wren.url, secure.url), emptyMap(), AURORA))
        assertEquals(secure.url, (Clients().reach(listOf(wren.url, secure.url), emptyMap(), AURORA, isNew = true) as Reached.NewCertificate).url)
    }

    @Test fun findsOnlyThatBoatBehindACertificateToo() = runBlocking<Unit> {
        val certificate = HeldCertificate.Builder().build()
        val wren = boat("urn:mrn:signalk:uuid:wren", certificate = certificate)
        val asked = servers.reach(listOf(wren.url), self = AURORA) as Reached.NewCertificate
        assertEquals(Reached.AnotherBoat, servers.reach(listOf(wren.url), mapOf(wren.url to asked.sha256), AURORA))
        // A certificate the app already took for a saved boat is tried without asking, and the answer is still checked.
        servers.add(servers.reach(listOf(wren.url), mapOf(wren.url to asked.sha256)) as Reached.Boat, "Wren")
        assertEquals(Reached.AnotherBoat, servers.reach(listOf(wren.url), self = AURORA))
    }

    @Test fun refusesAnotherCertificate() = runBlocking<Unit> {
        val first = boat(certificate = HeldCertificate.Builder().build())
        val reached = servers.reach(listOf(first.url)) as Reached.NewCertificate
        val found = servers.reach(listOf(first.url), mapOf(first.url to reached.sha256)) as Reached.Boat
        val session = servers.add(found, "boat")!!.signedIn()
        first.close()
        val second = boat(certificate = HeldCertificate.Builder().commonName("Wren, at sea").build(), port = first.port)
        val trouble = session.until { it.trouble != null }.trouble as Trouble.Certificate
        assertTrue(trouble.isChanged)
        assertEquals("Wren, at sea", trouble.name)
        assertEquals(emptyList<String>(), second.secrets.toList())
        val told = async { withTimeout(5.seconds) { session.signOuts.first() } }
        delay(100.milliseconds)
        session.trust(trouble)
        assertEquals(SignOut.REPLACED, told.await())
        session.until { it.connection == Connection.LOCKED }
        assertEquals(emptyList<String>(), second.secrets.toList())
        assertNull(session.saved.value.tokenFor(first.url))
    }

    @Test fun namesACertificateForAnotherHost() = runBlocking<Unit> {
        val certificate = HeldCertificate.Builder().commonName("boat.example.com").addSubjectAlternativeName("boat.example.com").build()
        val reached = servers.reach(listOf(boat(certificate = certificate).url)) as Reached.NewCertificate
        assertEquals("boat.example.com" to certificate.certificate.sha256(), reached.name to reached.sha256)
    }

    @Test fun anotherCertificateEndsTheSignInAtItsAddressAlone() {
        val signIns = mapOf(SECURE to SignIn("a", "skipper"), "https://boat.example.com" to SignIn("b", "skipper"))
        val saved = SavedServer("1", "boat", AURORA, signIns.keys.toList(), certificates = mapOf(SECURE to "a"), signIns = signIns)
        assertEquals(signIns, saved.trusting(SECURE, "a").signIns)
        assertEquals(signIns - SECURE, saved.trusting(SECURE, "b").signIns)
        val asking = saved.copy(request = PendingRequest(SECURE, "/request", "1", "phone"))
        assertEquals(asking.request, asking.trusting(SECURE, "a").request)
        assertNull(asking.trusting(SECURE, "b").request)
        // Trusted by adding the address again.
        assertEquals(signIns - SECURE, saved.with(SECURE, "b").signIns)
        // A certificate everyone trusted gave way to a self-made one.
        assertEquals(signIns - "https://boat.example.com", saved.trusting("https://boat.example.com", "b").signIns)
    }

    @Test fun anotherBoatsCertificateSaysNothingAboutANewOne() = runBlocking<Unit> {
        val certificate = HeldCertificate.Builder().build()
        val first = boat(certificate = certificate)
        servers.add(Reached.Boat(first.url, AURORA, certificate.certificate.sha256()), "boat")!!
        // The very same certificate at the same address needs no question.
        assertEquals(Reached.Boat(first.url, AURORA, certificate.certificate.sha256()), servers.reach(listOf(first.url)))
        first.close()
        val second = boat("urn:mrn:signalk:uuid:other", HeldCertificate.Builder().build(), first.port)
        assertTrue(servers.reach(listOf(second.url)) is Reached.NewCertificate)
        val plain = boat("urn:mrn:signalk:uuid:other")
        assertEquals(Reached.Boat(plain.url, "urn:mrn:signalk:uuid:other"), servers.reach(listOf(second.url, plain.url)))
    }

    /** Anyone can announce this boat's ID, so an address has to earn the sign-in. */
    @Test fun keepsTheSignInFromAnAddressNobodySignedInAt() = runBlocking<Unit> {
        val home = boat()
        val session = add(home.url).signedIn()
        val away = boat()
        assertEquals(session, add(away.url))
        val state = session.until { it.connection == Connection.LOCKED }
        assertEquals(away.url, state.url)
        assertFalse(state.wasSignedOut)
        assertEquals(emptyList<String>(), away.secrets.toList())
        assertEquals(setOf(home.url), store.kept.single().signIns.keys)
        assertTrue(runCatching { session.signIn(home.url, "skipper", "right") }.isFailure)
        assertEquals(emptyList<String>(), away.secrets.toList())

        away.token = "theirs"
        session.signIn(session.state.value.url.orEmpty(), "skipper", "right")
        session.until { it.connection == Connection.OPEN }
        assertEquals(listOf("good", "theirs"), listOf(home.url, away.url).map(session.saved.value::tokenFor))
        assertEquals(setOf(home.url, away.url), store.kept.single().signIns.keys)
    }

    @Test fun httpsTakesThePlaceOfHttpAtItsHost() {
        val plain = "http://192.168.1.4:3000"
        val saved = SavedServer(
            "1", "boat", AURORA, listOf(plain, "http://aurora.local:3000"),
            signIns = listOf(plain, "http://aurora.local:3000").associateWith { SignIn("good", "skipper") },
            request = PendingRequest(plain, "/7", "client", "phone"),
        )
        val secure = saved.with("https://192.168.1.4:3443", "b")
        assertEquals(listOf("https://192.168.1.4:3443", "http://aurora.local:3000"), secure.addresses)
        assertEquals(mapOf("https://192.168.1.4:3443" to "b"), secure.certificates)
        assertEquals(setOf("http://aurora.local:3000"), secure.signIns.keys)
        // An attempt that began before the change ends after it.
        assertEquals(secure, secure.reachedAt(plain, saved.addresses))
        assertEquals(secure, secure.reachedAt("http://aurora.local:3000", saved.addresses))
        assertEquals("http://aurora.local:3000", secure.reachedAt("http://aurora.local:3000", secure.addresses).addresses.first())
        assertNull(secure.request)
        assertEquals(saved.request, saved.with("https://aurora.local:3443", null).request)

        assertTrue(secure.losesHttps(plain))
        assertFalse(secure.losesHttps("http://aurora.local:4000"))
        assertFalse(secure.losesHttps("https://192.168.1.4"))
    }

    @Test fun httpNeverTakesThePlaceOfHttps() = runBlocking<Unit> {
        val certificate = HeldCertificate.Builder().build()
        val secure = boat(certificate = certificate)
        val hash = certificate.certificate.sha256()
        val session = servers.add(Reached.Boat(secure.url, AURORA, hash), "boat")!!
        val before = session.saved.value
        assertNull(servers.add(Reached.Boat(boat().url, AURORA), "boat"))
        assertEquals(before.addresses, session.saved.value.addresses)
        assertEquals(mapOf(secure.url to hash), store.kept.single().certificates)
    }

    @Test fun onlyTheAddressThatWasAskedCanLetItIn() = runBlocking<Unit> {
        val home = boat()
        val session = add(home.url)
        session.until { it.connection == Connection.LOCKED }
        session.askForAccess("Signal K on a phone")
        assertEquals(home.url, SavedServer.from(store.kept.single().json, emptyMap())?.request?.url)

        val away = boat()
        away.requestAnswer = """{"state":"COMPLETED","accessRequest":{"permission":"APPROVED","token":"theirs"}}"""
        add(away.url)
        session.until { it.url == away.url }
        delay(4.seconds)
        assertEquals(emptyMap<String, SignIn>(), session.saved.value.signIns)
        assertFalse(away.asked.any { "requests" in it })

        home.requestAnswer = """{"state":"COMPLETED","accessRequest":{"permission":"APPROVED","token":"good"}}"""
        away.close()
        servers.reconnect()
        session.until { it.connection == Connection.OPEN }
        assertEquals(setOf(home.url), session.saved.value.signIns.keys)
    }

    @Test fun anAddressWhereAnAdminLetItInGetsTheSignIn() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url)
        session.until { it.connection == Connection.LOCKED }
        boat.requestAnswer = """{"state":"COMPLETED","accessRequest":{"permission":"APPROVED","token":"good"}}"""
        session.askForAccess("Signal K on a phone")
        session.until { it.connection == Connection.OPEN }
        assertEquals(setOf(boat.url), session.saved.value.signIns.keys)
    }

    @Test fun neverFallsBackFromAChangedCertificate() = runBlocking<Unit> {
        val plain = boat()
        val changed = boat(certificate = HeldCertificate.Builder().build())
        val remembered = mapOf(changed.url to "another")
        assertTrue(servers.reach(listOf(plain.url, changed.url), remembered) is Reached.ChangedCertificate)

        val certificate = HeldCertificate.Builder().build()
        val other = boat(certificate = certificate)
        val both = remembered + (other.url to certificate.certificate.sha256())
        assertEquals(Reached.Boat(other.url, AURORA, both[other.url]), servers.reach(listOf(plain.url, changed.url, other.url), both))
        // One that doesn't answer leaves only the plain one, as when a boat turns https off.
        assertEquals(Reached.Boat(plain.url, AURORA), servers.reach(listOf(plain.url, "https://127.0.0.1:1"), mapOf("https://127.0.0.1:1" to "x")))
    }

    @Test fun prefersTheAddressWithACertificate() = runBlocking<Unit> {
        val certificate = HeldCertificate.Builder().build()
        val plain = boat()
        val secure = boat(certificate = certificate)
        val reached = servers.reach(listOf(plain.url, secure.url), mapOf(secure.url to certificate.certificate.sha256()))
        assertEquals(Reached.Boat(secure.url, AURORA, certificate.certificate.sha256()), reached)
    }

    @Test fun signingOutEndsTheSignInEverywhere() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        val away = boat()
        add(away.url)
        session.signedIn()
        val told = async { withTimeout(5.seconds) { session.signOuts.first() } }
        delay(100.milliseconds)
        session.signOut()
        assertEquals(SignOut.CHOSEN, told.await())
        assertEquals(emptyMap<String, SignIn>(), session.saved.value.signIns)
    }

    @Test fun aRequestOutlivesThePageThatAsked() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url)
        session.until { it.connection == Connection.LOCKED }
        boat.instead["/signalk/v1/access/requests"] = { Thread.sleep(500); boat.json("""{"href":"/signalk/v1/requests/7"}""", 202) }
        val page = launch { session.askForAccess("Phone") }
        session.until { it.isAsking }
        page.cancel()
        session.askForAccess("Again")
        withTimeout(5.seconds) { assertEquals("Phone", session.saved.first { it.request != null }.request?.description) }
    }

    @Test fun aLateRequestDoesNotReplaceASignIn() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url)
        session.until { it.connection == Connection.LOCKED }
        boat.instead["/signalk/v1/access/requests"] = { Thread.sleep(1500); boat.json("""{"href":"/signalk/v1/requests/7"}""", 202) }
        val request = launch { session.askForAccess("Phone") }
        session.until { it.isAsking }
        session.signIn(boat.url, "skipper", "right")
        request.join()
        assertNull(session.saved.value.request)
        assertEquals("skipper", session.saved.value.signIns[boat.url]?.user)
    }

    @Test fun aLateRequestDoesNotOutliveASignOut() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url)
        session.until { it.connection == Connection.LOCKED }
        boat.instead["/signalk/v1/access/requests"] = { Thread.sleep(1500); boat.json("""{"href":"/signalk/v1/requests/7"}""", 202) }
        val request = launch { session.askForAccess("Phone") }
        session.until { it.isAsking }
        session.signIn(boat.url, "skipper", "right")
        session.signOut()
        request.join()
        assertNull(session.saved.value.request)
    }

    @Test fun asksToSignInAgain() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        val away = "http://127.0.0.1:1"
        session.addAddress(away, null)
        session.until { it.connection == Connection.OPEN && it.url == boat.url }
        val told = async { withTimeout(20.seconds) { session.signOuts.first() } }
        delay(100.milliseconds)
        boat.token = "changed"
        boat.socket!!.close(1000, null)
        val state = session.until { it.connection == Connection.LOCKED }
        assertTrue(state.wasSignedOut)
        assertEquals(SignOut.REFUSED, told.await())
        assertNull(session.saved.value.tokenFor(boat.url))
        assertEquals(1, servers.all.value.size)
        // The app can be closed before anyone sees that, and this phone still counts on alarms.
        assertTrue(SavedServer.from(store.kept.single().json, emptyMap())!!.hasSignedIn)
        assertFalse(state.isVisitor)
        session.signOut()
        assertFalse(session.state.value.hasSignedIn || store.kept.single().hasSignedIn)
    }

    /** A page from something on the way says nothing about the sign-in. */
    @Test fun keepsTheSignInWhenTheAnswerIsNotTheServers() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        for (answer in listOf("<html>Welcome aboard the marina Wi-Fi</html>", "{}", """{"error":"upstream unavailable"}""")) {
            boat.instead["/skServer/loginStatus"] = { boat.json(answer) }
            session.reconnect()
            session.until { it.connection == Connection.LOST }
            assertEquals("good", session.saved.value.tokenFor(boat.url))
            boat.instead.clear()
            session.until { it.connection == Connection.OPEN }
        }
        assertFalse(session.state.value.wasSignedOut)
    }

    @Test fun showsHomeWithoutTheBoatsArrangement() = runBlocking<Unit> {
        val boat = boat()
        boat.instead["/signalk/v1/applicationData/global/signalk-ui/1.0.0"] = { boat.json("", 500) }
        val session = add(boat.url).signedIn()
        val home = withTimeout(5.seconds) { session.home.first { !it.isLoading } }
        assertNull(home.error)
        assertEquals(listOf("dock", "kip"), home.home!!.items(null).map { it.id })
        // Its dashboards may still be there, and the next read says.
        assertEquals(true, home.isPartial)
        boat.instead.clear()
        session.reloadHome()
        assertEquals(false, session.home.value.isPartial)
    }

    @Test fun keepsTheBoatsArrangementWhenALaterReadFails() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        withTimeout(5.seconds) { session.home.first { !it.isLoading } }
        assertEquals(listOf("kip"), session.home.value.home!!.items(null).map { it.id })
        boat.instead["/signalk/v1/applicationData/global/signalk-ui/1.0.0"] = { boat.json("", 500) }
        session.reloadHome()
        assertNull(session.home.value.error)
        assertEquals(false, session.home.value.isPartial)
        assertEquals(listOf("kip"), session.home.value.home!!.items(null).map { it.id })
    }

    private val ownHome = "/signalk/v1/applicationData/user/signalk-ui/1.0.0"
    private val boatHome = "/signalk/v1/applicationData/global/signalk-ui/1.0.0"
    private val ownDashboards = "POST $ownHome/home/pages"
    private val boatDashboards = "POST $boatHome/home/pages"
    private suspend fun Session.whenHomeIsRead() = withTimeout(5.seconds) { home.first { !it.isLoading } }.home!!
    private val Session.names get() = home.value.home!!.dashboards(null).map { it.name }

    @Test fun savesOnlyTheDashboards() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        val made = session.whenHomeIsRead().saved!!.adding("new")
        session.save(made)
        assertEquals(listOf("$ownDashboards ${JsonArray(made.pages)}"), boat.answers)
        assertEquals(listOf("Home", "Dashboard 2"), session.names)
        assertEquals(true, session.home.value.hasOwn)
        // The boat's are as they were.
        session.undoDashboards()
        assertEquals("$ownDashboards {}", boat.answers.last())
        assertEquals(listOf("Home"), session.names)
        assertEquals(false, session.home.value.hasOwn)
        session.saveForEveryone(made)
        assertEquals("$boatDashboards ${JsonArray(made.pages)}", boat.answers.last())
        assertEquals(listOf("Home", "Dashboard 2"), session.names)
    }

    @Test fun keepsDashboardsHereForSomeoneWhoCannotSaveThem() = runBlocking<Unit> {
        val boat = boat().apply { level = "readonly" }
        val session = add(boat.url).signedIn()
        session.save(session.whenHomeIsRead().saved!!.adding("new"))
        assertEquals(emptyList<String>(), boat.answers)
        session.reloadHome()
        assertEquals(listOf("Home", "Dashboard 2"), session.names)
        assertEquals(session.saved.value, SavedServer.from(session.saved.value.json, session.saved.value.signIns.mapValues { it.value.token }))
        session.undoDashboards()
        session.reloadHome()
        assertEquals(listOf("Home"), session.names)
    }

    @Test fun savesWhatIsBehindHome() = runBlocking<Unit> {
        val boat = boat()
        boat.instead[boatHome] = { boat.json("""{"home":{"pages":[{"items":[]}],"background":{"kind":"none"}}}""") }
        val session = add(boat.url).signedIn()
        val made = session.whenHomeIsRead().saved!!.adding("new")
        val background = { session.home.value.background!! }
        assertEquals(ChosenBackground(own = null, boat = Background.None, isBoatKnown = true), background())
        session.setBackground(Background.Automatic)
        assertEquals(listOf("""POST $ownHome/home/background {"kind":"auto"}"""), boat.answers)
        assertEquals(Background.Automatic, background().current)
        session.setBackground(null)
        assertEquals("POST $ownHome/home/background {}", boat.answers.last())
        // Saving dashboards leaves it as it is, for one person and for everyone.
        session.save(made)
        session.saveForEveryone(made)
        assertEquals(Background.None, background().current)
        // Without the boat's part, what it last had for everyone still counts.
        boat.instead[boatHome] = { boat.json("", 500) }
        session.reloadHome()
        assertEquals(Background.None, background().current)
    }

    @Test fun anAdminChoosesWhatIsBehindHomeForEveryone() = runBlocking<Unit> {
        val boat = boat()
        boat.instead[boatHome] = { boat.json("""{"home":{"pages":[{"items":[]}]}}""") }
        val session = add(boat.url).signedIn()
        val made = session.whenHomeIsRead().saved!!
        val background = { session.home.value.background!! }
        session.setDefaultBackground(Background.Chosen(7))
        assertEquals(listOf("""POST $boatHome/home/background {"kind":"photo","id":7}"""), boat.answers)
        assertEquals(ChosenBackground(own = null, boat = Background.Chosen(7), isBoatKnown = true), background())
        // One's own still comes first, and saving dashboards for everyone leaves the default as it is.
        session.setBackground(Background.None)
        assertEquals(Background.None, background().current)
        session.saveForEveryone(made)
        // A page from a proxy saved nothing.
        boat.instead["$boatHome/home/background"] = { boat.json("<html></html>") }
        session.chooseBackground(Background.Automatic, isDefault = true)
        val failed = withTimeout(5.seconds) { session.backgroundSave.first { it?.problem != null } }!!
        assertEquals(BackgroundSave(Background.Automatic, isDefault = true, failed.problem), failed)
        session.forgetBackgroundProblem()
        assertEquals(null, session.backgroundSave.value)
        assertEquals(Background.Chosen(7), background().boat)
        // Without the boat's part, what it last had for everyone still counts, and may have changed since.
        boat.instead.remove("$boatHome/home/background")
        boat.instead[boatHome] = { boat.json("", 500) }
        session.reloadHome()
        assertEquals(ChosenBackground(own = null, Background.Chosen(7), isBoatKnown = true, isBoatCurrent = false), background())
        val asked = boat.answers.size
        assertThrows(IOException::class.java) { runBlocking { session.setDefaultBackground(Background.Automatic) } }
        assertEquals(asked, boat.answers.size)
        // So does a read that fails before it gets there.
        boat.instead[boatHome] = { boat.json("""{"home":{"background":{"kind":"auto"}}}""") }
        session.reloadHome()
        assertEquals(true, background().isBoatCurrent)
        boat.instead["/skServer/loginStatus"] = { boat.json("", 503) }
        session.reloadHome()
        assertEquals(false, background().isBoatCurrent)
    }

    @Test fun savesOneBackgroundAtATime() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        session.whenHomeIsRead()
        val hold = CountDownLatch(1)
        boat.instead["$ownHome/home/background"] = { hold.await(5, TimeUnit.SECONDS); boat.json("\"ApplicationData saved\"") }
        session.chooseBackground(Background.Chosen(7), isDefault = false)
        session.chooseBackground(Background.None, isDefault = false)
        session.forgetBackgroundProblem()
        assertEquals(BackgroundSave(Background.Chosen(7), isDefault = false), session.backgroundSave.value)
        hold.countDown()
        withTimeout(5.seconds) { session.backgroundSave.first { it == null } }
        assertEquals(Background.Chosen(7), session.home.value.background!!.own)
    }

    @Test fun onlyAnAdminWhoKnowsTheDefaultChangesIt() = runBlocking<Unit> {
        val boat = boat().apply { level = "readwrite" }
        val session = add(boat.url).signedIn()
        session.whenHomeIsRead()
        assertThrows(IOException::class.java) { runBlocking { session.setDefaultBackground(Background.None) } }
        val unread = boat()
        unread.instead[boatHome] = { unread.json("", 500) }
        val other = add(unread.url).signedIn()
        other.whenHomeIsRead()
        assertThrows(IOException::class.java) { runBlocking { other.setDefaultBackground(Background.None) } }
        assertEquals(emptyList<String>(), boat.answers + unread.answers)
    }

    @Test fun keepsWhatIsBehindHomeHereForSomeoneWhoCannotSaveIt() = runBlocking<Unit> {
        val boat = boat().apply { level = "readonly" }
        val session = add(boat.url).signedIn()
        val made = session.whenHomeIsRead().saved!!.adding("new")
        session.setBackground(Background.None)
        session.save(made)
        assertEquals(emptyList<String>(), boat.answers)
        session.reloadHome()
        assertEquals(Background.None, session.home.value.background!!.own)
        assertEquals(listOf("Home", "Dashboard 2"), session.names)
        assertEquals(session.saved.value, SavedServer.from(session.saved.value.json, session.saved.value.signIns.mapValues { it.value.token }))
    }

    @Test fun showsNoPhotoUntilItKnowsSomeoneWantsOne() = runBlocking<Unit> {
        val boat = boat()
        boat.instead[boatHome] = { boat.json("", 500) }
        boat.instead["/signalk-ui/backgrounds"] = { boat.json("""{"photos":[{"id":1,"brightness":0.5,"by":"Someone"}]}""") }
        val session = add(boat.url).signedIn()
        session.whenHomeIsRead()
        val following = launch { session.followScene() }
        fun shown(look: Look = Look.LIGHT) = session.photos.value.shown(session.home.value.background, look, skipped = 0)?.photo?.by
        withTimeout(5.seconds) { session.photos.first { it.shown(ChosenBackground(Background.Automatic, null, false), Look.LIGHT, 0) != null } }
        following.cancel()
        // An admin may have chosen to have none for everyone.
        assertEquals(null, shown())
        session.setBackground(Background.Automatic)
        assertEquals("Someone", shown())
        assertEquals(null, shown(Look.NIGHT))
    }

    @Test fun changesNoDashboardsThatMayBeOld() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        val saved = session.whenHomeIsRead().saved!!
        assertEquals(true, session.home.value.canEdit)
        // It asks who is signed in first, which can fail by itself.
        boat.instead["/skServer/loginStatus"] = { boat.json("", 503) }
        session.reloadHome()
        assertEquals(false, session.home.value.canEdit)
        boat.instead.remove("/skServer/loginStatus")
        session.reloadHome()
        assertEquals(true, session.home.value.canEdit)
        boat.instead["/signalk/v1/applicationData/global/signalk-ui/1.0.0"] = { boat.json("", 500) }
        session.reloadHome()
        assertEquals(false, session.home.value.canEdit)
        assertTrue(runCatching { session.save(saved.adding()) }.exceptionOrNull() is IOException)
        assertEquals(emptyList<String>(), boat.answers)
    }

    @Test fun givesEveryoneTheirOwnDashboardsAndTakesTheirsAway() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        val made = session.whenHomeIsRead().saved!!.adding("new")
        session.save(made)
        // A proxy's page isn't an answer, and the only copy has to stay.
        for (page in listOf("<!doctype html>", "\uFEFF\n<!doctype html>", "", "{}")) {
            boat.instead[boatHome + "/home/pages"] = { boat.json(page) }
            assertTrue(runCatching { session.saveForEveryone(made) }.exceptionOrNull() is ServerError)
        }
        assertEquals(true, session.home.value.hasOwn)
        assertEquals(1, boat.answers.size)
        boat.instead.remove(boatHome + "/home/pages")
        boat.instead[ownHome + "/home/pages"] = { boat.json("""{"message":"Disk full"}""", 500) }
        assertEquals("Disk full", (runCatching { session.saveForEveryone(made) }.exceptionOrNull() as OwnDashboardsStay).message)
        assertEquals(true, session.home.value.hasOwn)
        boat.instead.remove(ownHome + "/home/pages")
        session.saveForEveryone(made)
        assertEquals("$ownDashboards {}", boat.answers.last())
        assertEquals(false, session.home.value.hasOwn)
        assertEquals(listOf("Home", "Dashboard 2"), session.names)
    }

    @Test fun keepsToWhatItKnowsOfTheBoatsDashboards() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        session.save(session.whenHomeIsRead().saved!!.adding("new"))
        boat.instead[ownHome] = { boat.json("""{"home":{"pages":[{"items":[]},{"items":[]}]}}""") }
        boat.instead[boatHome] = { boat.json("", 503) }
        session.reloadHome()
        assertEquals(true, session.home.value.canEdit)
        // What the boat has for everyone may be newer than what shows now.
        session.undoDashboards()
        assertEquals(listOf("Home"), session.names)
        assertEquals(false, session.home.value.canEdit)
        // A proxy's page doesn't say that someone has none of their own.
        boat.instead.remove(boatHome)
        boat.instead[ownHome] = { boat.json("<!doctype html>") }
        session.reloadHome()
        assertEquals(false, session.home.value.canEdit)
    }

    @Test fun keepsTheDashboardsWhenTheyCannotBeSaved() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        val saved = session.whenHomeIsRead().saved!!
        boat.instead["/signalk/v1/applicationData/user/signalk-ui/1.0.0/home/pages"] = { boat.json("""{"message":"Disk full"}""", 500) }
        assertEquals("Disk full", runCatching { session.save(saved.adding()) }.exceptionOrNull()?.message)
        assertEquals(listOf("Home"), session.names)
        assertEquals(true, session.home.value.canEdit)
    }

    @Test fun opensSettingsWithoutHome() = runBlocking<Unit> {
        val boat = boat()
        boat.instead["/skServer/webapps"] = { boat.json("", 500) }
        boat.instead["/ui/"] = { boat.json("<!doctype html>") }
        val session = add(boat.url).signedIn()
        val home = withTimeout(5.seconds) { session.home.first { it.hasWebUI != null } }
        assertEquals(true to "2.33.0", home.hasWebUI to home.serverVersion)
        // Disabled, it is still in the server's list, and answers nothing.
        boat.instead.clear()
        session.reloadHome()
        assertEquals(false, session.home.value.hasWebUI)
        assertEquals(listOf("kip"), session.home.value.home!!.items(null).map { it.id })
    }

    @Test fun onlyAnAdminHasSettings() = runBlocking<Unit> {
        val boat = boat()
        boat.level = "readwrite"
        val session = add(boat.url).signedIn()
        // Reading it again ends once everything has been asked.
        session.reloadHome()
        assertNull(session.home.value.hasWebUI)
    }

    @Test fun onlySomeoneWhoMayWriteHasAHomeOfTheirOwn() = runBlocking<Unit> {
        val boat = boat()
        boat.own = """{"home":{"pages":[{"items":[{"type":"app","id":"dock"}]}]}}"""
        val session = add(boat.url).signedIn()
        assertEquals(listOf("dock"), withTimeout(5.seconds) { session.home.first { !it.isLoading } }.home!!.items(null).map { it.id })
        boat.level = "readonly"
        session.reloadHome()
        assertEquals(listOf("kip"), session.home.value.home!!.items(null).map { it.id })
    }

    @Test fun keepsNoChangesForATreeThatNeverCame() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        boat.instead["/signalk/v1/api/vessels/self"] = { boat.json("", 504) }
        val session = add(boat.url)
        session.until { it.connection == Connection.OPEN }
        val reader = launch { session.data.collect {} }
        withTimeout(5.seconds) { session.data.first { it.error != null } }
        assertFalse(session.feed.isLoading)
        reader.cancel()
    }

    @Test fun anOlderTreeNeverTakesThePlaceOfANewerOne() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        val tree = { value: Int -> boat.json("""{"navigation":{"speedOverGround":{"value":$value,"${'$'}source":"gps"}}}""") }
        val asked = AtomicInteger()
        val first = CountDownLatch(1)
        boat.instead["/signalk/v1/api/vessels/self"] = { if (asked.incrementAndGet() == 1) tree(1).also { first.await(10, TimeUnit.SECONDS) } else tree(2) }
        val session = add(boat.url)
        session.until { it.connection == Connection.OPEN }
        val reader = launch { session.data.collect {} }
        until { asked.get() == 1 }
        session.reloadData()
        fun value() = session.data.value.data.items["navigation.speedOverGround"]?.text
        until { value() == "2" }
        first.countDown()
        delay(500.milliseconds)
        assertEquals("2", value())
        reader.cancel()
    }

    @Test fun waitsForAnAdmin() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url)
        session.until { it.connection == Connection.LOCKED }
        session.askForAccess("Signal K on a phone")
        boat.requestStatus = 500
        boat.requestAnswer = "Unable to check request: broken"
        delay(4.seconds)
        assertNull(session.state.value.refusal)
        for ((status, answer) in listOf(404 to "", 500 to "Unable to check request: not found")) {
            boat.requestAnswer = answer
            boat.requestStatus = status
            assertEquals(Refusal.LOST, session.until { it.refusal != null }.refusal)
            assertNull(session.saved.value.request)
            boat.requestStatus = 200
            boat.requestAnswer = """{"state":"PENDING"}"""
            session.askForAccess("Signal K on a phone")
        }
        session.askForAccess("Signal K on a phone")
        assertEquals("/signalk/v1/requests/7", store.kept.single().request?.href)
        boat.requestAnswer = """{"state":"COMPLETED","accessRequest":{"permission":"APPROVED","token":"good"}}"""
        session.until { it.connection == Connection.OPEN }
        assertEquals("Signal K on a phone", session.saved.value.signIns.getValue(boat.url).user)
    }

    @Test fun followsDataOnlyWhileItIsRead() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        val session = add(boat.url)
        session.until { it.connection == Connection.OPEN }
        assertFalse(boat.sent.any { "\"*\"" in it })
        val reader = launch { session.data.collect {} }
        withTimeout(5.seconds) { session.data.first { it.data.items.isNotEmpty() } }
        boat.say("navigation.speedOverGround", "3")
        withTimeout(5.seconds) { session.data.first { it.data.items["navigation.speedOverGround"]?.text == "3 m/s" } }
        assertFalse(session.data.value.isOld)
        reader.cancel()
        until { boat.sent.indexOfLast { "notifications.*" in it } > boat.sent.indexOfFirst { "unsubscribe" in it }.coerceAtLeast(0) }
        assertTrue(boat.sent.any { "unsubscribe" in it })
        assertTrue(session.data.value.isOld)
    }

    /** A Home of apps alone asks for no more than the line under the boat's name takes. */
    @Test fun followsWhatTheBoatIsDoingWithoutTheRest() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        val session = add(boat.url)
        session.until { it.connection == Connection.OPEN }
        val doing = launch { session.doing.collect {} }
        until { boat.sent.any { "courseOverGroundTrue" in it } }
        boat.say("navigation.speedOverGround", "3")
        withTimeout(5.seconds) { session.doing.first { it == "Under way · 5.8 kn" } }
        assertFalse(boat.sent.any { "\"*\"" in it })
        assertTrue(session.data.value.isLoading && session.data.value.data.items.isEmpty())
        val all = launch { session.data.collect {} }
        withTimeout(5.seconds) { session.data.first { !it.isLoading } }
        all.cancel()
        until { boat.sent.dropWhile { "unsubscribe" !in it }.any { "courseOverGroundTrue" in it } }
        assertTrue(session.data.value.isOld)
        boat.say("navigation.speedOverGround", "4")
        withTimeout(5.seconds) { session.doing.first { it == "Under way · 7.8 kn" } }
        doing.cancel()
    }

    @Test fun asksAgainForPhotosUntilTheBoatHasSaid() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        val asked = AtomicInteger()
        suspend fun read(body: String, status: Int = 200): Int {
            boat.instead["/signalk-ui/backgrounds"] = { asked.incrementAndGet(); boat.json(body, status) }
            session.loadPhotos()
            return session.photos.value.photos.all.size
        }
        // One that is still starting has no such page yet.
        assertEquals(0, read("{}", 404))
        assertEquals(0, read("{}", 429))
        assertEquals(0, read("""{"error":"Busy"}"""))
        assertEquals(1, read("""{"photos":[{"id":1,"brightness":0.5}]}"""))
        assertEquals(1, read("""{"photos":[]}"""))
        assertEquals(4, asked.get())
        // The list is asked for again once a photo fails, and a busy boat doesn't take it away.
        boat.instead["/signalk-ui/backgrounds"] = { asked.incrementAndGet(); boat.json("""{"error":"Busy"}""") }
        session.failed(session.photos.value.photos.all.first(), 503)
        assertEquals(5, asked.get())
        assertEquals(1, session.photos.value.photos.all.size)
    }

    /** What it said before can be from long ago by the time someone reads it again. */
    @Test fun dataIsOldOnceTheConnectionIsLost() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        val session = add(boat.url)
        val reader = launch { session.data.collect {} }
        withTimeout(5.seconds) { session.data.first { it.data.items.isNotEmpty() && !it.isOld } }
        boat.instead["/signalk/v1/api/vessels/self"] = { boat.json("Busy", 503) }
        boat.socket!!.close(1000, null)
        withTimeout(5.seconds) { session.data.first { it.isOld && it.error != null } }
        boat.instead.clear()
        session.reloadData()
        withTimeout(5.seconds) { session.data.first { !it.isOld } }
        reader.cancel()
    }

    @Test fun dropsWhatEndedWhileAway() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        val session = add(boat.url)
        session.until { it.connection == Connection.OPEN }
        until { boat.socket != null }
        boat.say("notifications.navigation.anchor", """{"state":"alarm","message":"Anchor dragging","method":["sound"]}""")
        assertEquals("Anchor dragging", session.until { it.notifications.ordered.isNotEmpty() }.notifications.mostUrgent?.title)
        // This connection may not have asked yet, and its answer would go nowhere once it is closed.
        until { boat.sayDone != null }
        boat.saysWhenDone = false
        boat.sayDone = null
        boat.socket!!.close(1000, null)
        until { boat.sayDone != null }
        // It may still be coming, so it stays until the server says it has sent them all.
        assertEquals(1, session.state.value.notifications.ordered.size)
        boat.sayDone!!()
        withTimeout(5.seconds) { session.state.first { it.notifications.ordered.isEmpty() } }
    }

    @Test fun looksForABoatTwiceBeforeItIsGone() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        val session = add(boat.url)
        session.until { it.connection == Connection.OPEN }
        var hasLooked = false
        session.stop()
        val looking = launch { session.lookTwice(); hasLooked = true }
        yield()
        boat.instead["/signalk"] = { boat.json("", 503) }
        session.start()
        session.until { it.connection == Connection.LOST }
        assertFalse("Gave up after one try", hasLooked)
        // The second fails about two seconds later, and that is too soon.
        delay(3.seconds)
        assertFalse("Gave up too soon", hasLooked)
        until { hasLooked }
        looking.join()
    }

    @Test fun climbsByTheBoatsClock() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        // Its clock is an hour behind, as a boat's computer can be until it has GPS.
        val behind = Instant.now().minusSeconds(3600)
        boat.time = behind.toString()
        val session = add(boat.url)
        session.until { it.connection == Connection.OPEN }
        until { boat.socket != null }
        val raised = behind.minusSeconds(90)
        boat.say("notifications.navigation.anchor", """{"state":"alarm","method":["sound"],"createdAt":"$raised"}""")
        val state = session.until { it.notifications.ordered.isNotEmpty() }
        val anchor = state.notifications.ordered.first()
        assertEquals(Attention.REACHING_OUT, state.climbs.attempt(anchor, System.currentTimeMillis()).attention)
        assertEquals(Attention.SOUNDING, state.climbs.attempt(anchor, System.currentTimeMillis() - 60_000).attention)
    }

    @Test fun saysWhatALimitIsInThePersonsUnits() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        val meta = "/signalk/v1/api/vessels/self/environment/depth/belowKeel/meta"
        val feet = """{"displayName":"Keel depth","units":"m","displayUnits":{"formula":"value * 3.28084","symbol":"ft","displayFormat":"0.0"},"zones":[{"upper":2,"state":"alarm"}]}"""
        boat.instead[meta] = { boat.json(feet) }
        val session = add(boat.url)
        session.until { it.connection == Connection.OPEN }
        until { boat.socket != null }
        val alarm = """{"state":"alarm","method":["sound"],"message":"Keel depth at or below 2"}"""
        boat.say("notifications.environment.depth.belowKeel", alarm, source = "self.notificationhandler")
        val state = session.until { it.notifications.ordered.isNotEmpty() && it.learning.isEmpty() && it.about.isNotEmpty() }
        assertEquals("Keel depth at or below 6.6 ft", state.titleOf(state.notifications.ordered.first()))
        // An alert waits for its words for a moment, and not for longer.
        boat.instead["/signalk/v1/api/vessels/self/tanks/fuel/meta"] = { boat.json("{}").newBuilder().headersDelay(20, TimeUnit.SECONDS).build() }
        boat.say("notifications.tanks.fuel", alarm)
        session.until { "tanks.fuel" in it.learning }
        session.until { "tanks.fuel" !in it.learning }
    }

    @Test fun waitsForNothingOnceTheConnectionIsLost() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        boat.saysWhenDone = false
        boat.instead["/signalk/v1/api/vessels/self/tanks/fuel/meta"] = { boat.json("{}").newBuilder().headersDelay(20, TimeUnit.SECONDS).build() }
        val session = add(boat.url)
        session.until { it.isCatchingUp }
        until { boat.socket != null }
        boat.say("notifications.tanks.fuel", """{"state":"alarm","method":["sound"],"message":""}""")
        session.until { "tanks.fuel" in it.learning && it.isCatchingUp }
        boat.close()
        val state = session.until { it.connection == Connection.LOST }
        assertTrue(state.learning.isEmpty())
        assertFalse(state.isCatchingUp)
    }

    @Test fun losesANameThatWasCleared() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        val session = add(boat.url)
        session.until { it.connection == Connection.OPEN }
        val reader = launch { session.data.collect {} }
        suspend fun name(name: String) = withTimeout(5.seconds) { session.data.first { it.data.items["navigation.speedOverGround"]?.name == name } }
        name("Speed over ground")
        boat.sayMeta("navigation.speedOverGround", """{"units":"m/s","displayName":"Boat speed"}""")
        name("Boat speed")
        boat.sayMeta("navigation.speedOverGround", """{"units":"m/s"}""")
        name("Speed over ground")
        reader.cancel()
    }

    @Test fun showsAPartInThePersonsUnits() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        boat.tree = """{"environment":{"current":{"value":{"drift":1.5},"${'$'}source":"gps","meta":{"properties":{"drift":{"units":"m/s"}}}}}}"""
        val api = "/signalk/v1/unitpreferences"
        boat.instead["$api/active"] = { boat.json("""{"categories":{"speed":{"targetUnit":"kn","displayFormat":"0.0"}}}""") }
        boat.instead["$api/categories"] = { boat.json("""{"categoryToBaseUnit":{"speed":"m/s"}}""") }
        boat.instead["$api/definitions"] = {
            boat.json("""{"m/s":{"conversions":{"kn":{"formula":"value * 1.94384","symbol":"kn"},"mph":{"formula":"value * 2.236936","symbol":"mph"}}}}""")
        }
        val session = add(boat.url)
        val reader = launch { session.data.collect {} }
        withTimeout(5.seconds) { session.data.first { it.data.items["environment.current"]?.text == "Drift 2.9 kn" } }
        // Someone's own choice comes before the boat's.
        boat.instead["/signalk/v1/applicationData/user/unitpreferences/1.0.0"] = { boat.json("""{"activePreset":"mine"}""") }
        boat.instead["$api/presets/mine"] = { boat.json("""{"categories":{"speed":{"targetUnit":"mph","displayFormat":"0.0"}}}""") }
        session.reloadData()
        withTimeout(5.seconds) { session.data.first { it.data.items["environment.current"]?.text == "Drift 3.4 mph" } }
        reader.cancel()
    }

    private val unitsApi = "/signalk/v1/unitpreferences"
    private val ownUnits = "/signalk/v1/applicationData/user/unitpreferences/1.0.0"

    private fun FakeBoat.haveUnits() {
        instead["$unitsApi/presets"] = { json("""{"builtIn":[{"name":"metric","displayName":"Metric System"},{"name":"nautical","displayName":"Nautical"}],"custom":[]}""") }
        instead["$unitsApi/active"] = { json("""{"name":"Nautical"}""") }
        instead["$unitsApi/definitions"] = { json("{}") }
        instead["$unitsApi/config"] = { json("""{"activePreset":"nautical"}""") }
        instead["$unitsApi/presets/metric"] = { json("""{"categories":{"speed":{"symbol":"km/h"},"depth":{"symbol":"m"}}}""") }
    }

    @Test fun choosesUnitsAndGoesBackToTheBoats() = runBlocking<Unit> {
        val boat = boat()
        boat.level = "readwrite"
        boat.haveUnits()
        val session = add(boat.url).signedIn()
        suspend fun name(expected: String) = withTimeout(5.seconds) { session.units.first { it.choice?.currentName == expected } }
        name("Nautical")
        session.loadUnitSamples()
        assertEquals(mapOf("metric" to "km/h · m"), session.units.value.samples)

        boat.own = """{"activePreset":"metric","primaryCategories":{}}"""
        session.chooseUnits("metric")
        name("Metric System")
        session.chooseUnits(null)
        assertEquals(
            listOf("""[{"op":"add","path":"/activePreset","value":"metric"}]""", """[{"op":"remove","path":"/activePreset"}]"""),
            boat.answers.filter { it.startsWith("POST $ownUnits") }.map { it.substringAfterLast(' ') },
        )
        // Another device chose while nobody looked, and the boat tells every device.
        boat.own = "{}"
        boat.socket!!.send("""{"context":"vessels.self","updates":[{"meta":[{"path":"a","value":{}},{"path":"b","value":{}}]}]}""")
        name("Nautical")
        val asked = boat.answers.size
        session.chooseUnits(null)
        assertEquals("Removed what isn’t there", asked, boat.answers.size)
    }

    @Test fun aChoiceThatIsNotSavedChangesNothing() = runBlocking<Unit> {
        val boat = boat()
        boat.haveUnits()
        val session = add(boat.url).signedIn()
        val before = withTimeout(5.seconds) { session.units.first { it.choice != null } }
        boat.instead[ownUnits] = { boat.json("Disk full", 500) }
        assertThrows(ServerError::class.java) { runBlocking { session.chooseUnits("metric") } }
        boat.instead["$unitsApi/config"] = { boat.json("Disk full", 500) }
        assertThrows(ServerError::class.java) { runBlocking { session.setBoatUnits("metric") } }
        assertEquals(before.choice, session.units.value.choice)
        session.signOut()
        assertNull(session.units.value.choice)
    }

    @Test fun anAnswerThatDoesNotComeSaysNothingAboutTheUnits() = runBlocking<Unit> {
        val boat = boat()
        boat.level = "readwrite"
        boat.haveUnits()
        val session = add(boat.url).signedIn()
        val before = withTimeout(5.seconds) { session.units.first { it.choice != null } }
        session.loadUnitSamples()
        boat.instead["$unitsApi/active"] = { boat.json("Starting", 503) }
        boat.instead["$unitsApi/presets/metric"] = { boat.json("Starting", 503) }
        session.loadUnits()
        session.loadUnitSamples()
        assertEquals(before.choice, session.units.value.choice)
        assertEquals("km/h · m", session.units.value.samples["metric"])
        // A page from something on the way is no answer either.
        boat.instead["$unitsApi/active"] = { boat.json("\"<html>\"") }
        boat.instead["$unitsApi/presets/metric"] = { boat.json("\"<html>\"") }
        session.loadUnits()
        session.loadUnitSamples()
        assertEquals(before.choice, session.units.value.choice)
        assertEquals("km/h · m", session.units.value.samples["metric"])
    }

    @Test fun aPresetThatIsRefusedIsNotSentAndLeavesWhatTheOthersLookLike() = runBlocking<Unit> {
        val boat = boat()
        boat.haveUnits()
        val session = add(boat.url).signedIn()
        withTimeout(5.seconds) { session.units.first { it.choice != null } }
        session.loadUnitSamples()
        val asked = boat.asked.size
        val preset = Json.parseToJsonElement("""{"version":"1.0.0","name":"Ours","categories":{"depth":{"baseUnit":"m","targetUnit":"ft"}}}""") as JsonObject
        val error = assertThrows(ServerError::class.java) { runBlocking { session.saveChangedUnitPreset("ours", preset) } }
        assertEquals("There’s no such preset", error.message)
        val since = boat.asked.drop(asked)
        // Once to check, and once more for the pages that list them.
        assertEquals(2, since.count { it == "$unitsApi/presets" })
        assertEquals(emptyList<String>(), since.filter { it.startsWith("$unitsApi/presets/") })
    }

    private suspend fun Session.seesSamples() = withTimeout(10.seconds) { units.first { it.samples == mapOf("metric" to "km/h · m") } }

    @Test fun readsWhatThePresetsLookLikeWhenABoatThatLeftIsBack() = runBlocking<Unit> {
        val boat = boat()
        boat.haveUnits()
        val session = add(boat.url).signedIn()
        withTimeout(5.seconds) { session.units.first { it.choice != null } }
        val definitions = boat.instead.getValue("$unitsApi/definitions")
        boat.instead["$unitsApi/definitions"] = { boat.json("Starting", 503) }
        session.loadUnitSamples()
        assertEquals(emptyMap<String, String>(), session.units.value.samples)
        boat.instead["$unitsApi/definitions"] = definitions
        boat.socket!!.close(1001, null)
        session.seesSamples()
    }

    @Test fun readsWhatThePresetsLookLikeWhenAskedWhileTheBoatIsAway() = runBlocking<Unit> {
        val boat = boat()
        boat.haveUnits()
        val session = add(boat.url).signedIn()
        withTimeout(5.seconds) { session.units.first { it.choice != null } }
        session.stop()
        session.loadUnitSamples()
        assertEquals(emptyMap<String, String>(), session.units.value.samples)
        session.start()
        session.seesSamples()
    }

    @Test fun readsTheUnitsNowAndThenWhileTheBoatSaysMuch() = runBlocking<Unit> {
        val boat = boat()
        boat.haveUnits()
        val session = add(boat.url).signedIn()
        withTimeout(5.seconds) { session.units.first { it.choice != null } }
        fun reads() = boat.asked.count { it == "$unitsApi/presets" }
        val before = reads()
        repeat(15) {
            boat.socket!!.send("""{"context":"vessels.self","updates":[{"meta":[{"path":"a","value":{}},{"path":"b","value":{}}]}]}""")
            delay(200.milliseconds)
        }
        val during = reads() - before
        assertTrue("Read $during times", during in 1..5)
    }

    @Test fun choosingTheBoatsKeepsItsOtherSettings() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        boat.haveUnits()
        var reads = 0
        boat.instead["$unitsApi/config"] = {
            reads++
            boat.json("""{"activePreset":"nautical","more":1}""")
        }
        val session = add(boat.url)
        val choice = withTimeout(5.seconds) { session.units.first { it.choice != null } }.choice!!
        assertTrue(choice.canSetBoat && !choice.canChooseOwn && choice.boat == "nautical")
        // It answers the read, and what comes after is kept as an answer.
        val seen = reads
        boat.instead["$unitsApi/config"] = {
            boat.instead.remove("$unitsApi/config")
            reads++
            boat.json("""{"activePreset":"nautical","more":1}""")
        }
        session.setBoatUnits("metric")
        assertEquals(seen + 1, reads)
        assertTrue("PUT $unitsApi/config {\"activePreset\":\"metric\",\"more\":1}" in boat.answers)
    }

    @Test fun asksForTheUnitsSomeoneStored() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        val session = add(boat.url)
        session.until { it.connection == Connection.OPEN }
        val reader = launch { session.data.collect {} }
        until { boat.askedForStored.containsAll(listOf("/signalk/v1/stream", "/signalk/v1/api/vessels/self")) }
        reader.cancel()
    }

    /** A boat with much to say can take a while, and an alarm that seems to end would sound again as it comes back. */
    @Test fun keepsAnAlarmUpUntilTheBoatHasSaidThemAll() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        val session = add(boat.url)
        until { boat.socket != null }
        val alarm = """{"state":"alarm","message":"Anchor dragging","method":["sound"]}"""
        boat.say("notifications.navigation.anchor", alarm)
        session.until { it.notifications.ordered.size == 1 }
        boat.saysWhenDone = false
        val counts = CopyOnWriteArrayList<Int>()
        val watching = launch { session.state.collect { counts += it.notifications.ordered.size } }
        yield()
        val last = boat.socket!!
        counts.clear()
        last.close(1000, null)
        until { boat.socket !== last }
        delay(3.seconds)
        boat.say("notifications.navigation.anchor", alarm)
        session.until { it.isCatchingUp && it.heardAgain.isNotEmpty() }
        boat.sayDone!!()
        assertEquals(1, session.until { !it.isCatchingUp }.notifications.ordered.size)
        yield()
        watching.cancel()
        assertFalse("It went away", 0 in counts)
    }

    @Test fun knowsWhichItHasHeardAgain() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        boat.saysWhenDone = false
        val session = add(boat.url)
        until { boat.socket != null }
        boat.say("notifications.tanks.fuel", """{"state":"emergency","message":"","method":["sound"]}""")
        val state = session.until { it.heardAgain.isNotEmpty() }
        assertTrue(state.isCatchingUp)
        assertEquals(state.notifications.ordered.map { it.key }.toSet(), state.heardAgain)
        until { boat.sayDone != null }
        boat.sayDone!!()
        assertTrue(session.until { !it.isCatchingUp }.heardAgain.isEmpty())
    }

    @Test fun keepsOneClosedUntilItIsRaisedAgain() = runBlocking<Unit> {
        val boat = boat(isLocked = false)
        val session = add(boat.url)
        val alarm = """{"state":"alarm","message":"Anchor dragging","method":["sound"]}"""
        suspend fun hear(isClosed: Boolean) = session.until { state -> state.notifications.ordered.any { state.notifications.isClosed(it) == isClosed } }
        suspend fun comeBack() {
            val last = boat.socket!!
            last.close(1000, null)
            until { boat.socket !== last }
        }
        until { boat.socket != null }
        boat.say("notifications.navigation.anchor", alarm)
        session.close(hear(isClosed = false).notifications.ordered.first())
        hear(isClosed = true)
        boat.raised += boat.message("notifications.navigation.anchor", alarm)
        comeBack()
        session.until { it.connection == Connection.OPEN && !it.isCatchingUp }
        hear(isClosed = true)
        boat.raised.clear()
        boat.raised += boat.message("notifications.navigation.anchor", alarm, at = "2026-06-01T10:05:00Z")
        comeBack()
        hear(isClosed = false)
    }

    @Test fun writesAValueAndWaitsUntilThatIsDone() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        val pump = "/signalk/v1/api/vessels/self/electrical/switches/bilge-pump/state"
        suspend fun put() = session.put("electrical.switches.bilge-pump.state", JsonPrimitive(true))
        suspend fun refused() = try {
            put()
            null
        } catch (error: ServerError) {
            error.status to error.message
        }
        boat.instead[pump] = { boat.json("""{"state":"COMPLETED","statusCode":405,"message":"PUT not supported for electrical.switches.bilge-pump.state"}""", 405) }
        assertEquals(405 to "PUT not supported for electrical.switches.bilge-pump.state", refused())
        boat.instead[pump] = { boat.json("""{"state":"COMPLETED","statusCode":200}""") }
        put()
        // One that takes its time is asked about until it is over.
        boat.instead[pump] = { boat.json("""{"state":"PENDING","statusCode":202,"href":"/signalk/v1/requests/1"}""", 202) }
        boat.instead["/signalk/v1/requests/1"] = { boat.json("""{"state":"COMPLETED","statusCode":502,"message":"The relay did not answer"}""") }
        assertEquals(502 to "The relay did not answer", refused())
        assertTrue("/signalk/v1/requests/1" in boat.asked)
        for (answer in listOf("""{"hello":true}""", """{"state":"COMPLETED","statusCode":1e20}""", """{"state":"COMPLETED","statusCode":200.5}""", """{"state":"COMPLETED"}""")) {
            boat.instead[pump] = { boat.json(answer) }
            assertEquals(200 to "Signal K answered with something else.", refused())
        }
        boat.instead.remove(pump)
        runCatching { put() }
        runCatching { session.put("electrical.pump#1.state", JsonPrimitive(false)) }
        assertEquals(
            listOf("""PUT $pump {"value":true}""", """PUT /signalk/v1/api/vessels/self/electrical/pump%231/state {"value":false}"""), boat.answers.toList(),
        )
    }

    @Test fun asksNothingMoreOfAWriteOnceTheDeviceLeftTheNetwork() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        val pump = "/signalk/v1/api/vessels/self/electrical/pump"
        boat.instead[pump] = { boat.json("""{"state":"PENDING","statusCode":202,"href":"/signalk/v1/requests/1"}""", 202) }
        val put = async { runCatching { session.put("electrical.pump", JsonPrimitive(true)) } }
        until { pump in boat.asked }
        // Long enough for the answer to arrive, and shorter than the wait after it.
        delay(300.milliseconds)
        servers.leave()
        assertEquals("Can’t reach Signal K.", put.await().exceptionOrNull()?.message)
        assertFalse("/signalk/v1/requests/1" in boat.asked)
    }

    @Test fun acknowledgesForEveryone() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        until { boat.socket != null }
        fun mob(status: String) = boat.say("notifications.mob", """{"state":"emergency","id":"a/b","message":"","status":{"canAcknowledge":true$status}}""")
        mob("")
        val seen = session.until { it.notifications.ordered.isNotEmpty() }
        assertEquals(listOf(Answer.ACKNOWLEDGE), seen.answersTo(seen.notifications.ordered.first()))
        session.answer(seen.notifications.ordered.first(), Answer.ACKNOWLEDGE)
        assertEquals(listOf("POST /signalk/v2/api/notifications/a%2Fb/acknowledge"), boat.answers.toList())
        mob(""","acknowledged":true""")
        val answered = session.until { it.notifications.ordered.first().isAcknowledged }
        assertEquals(emptyList<Answer>(), answered.answersTo(answered.notifications.ordered.first()))
        boat.instead["/signalk/v2/api/notifications/a%2Fb/acknowledge"] = { boat.json("""{"message":"gone"}""", 404) }
        assertEquals(404, (runCatching { session.answer(seen.notifications.ordered.first(), Answer.ACKNOWLEDGE) }.exceptionOrNull() as ServerError).status)
    }

    @Test fun silencesForEveryone() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        until { boat.socket != null }
        var said = 0
        suspend fun answersTo(level: String, status: String = ""): List<Answer> {
            val message = "${++said}"
            boat.say("notifications.navigation.anchor", """{"state":"$level","id":"7","method":["sound"],"message":"$message","status":{"canAcknowledge":true,"canSilence":true$status}}""")
            val state = session.until { it.notifications.ordered.firstOrNull()?.message == message }
            return state.answersTo(state.notifications.ordered.first())
        }
        val both = listOf(Answer.ACKNOWLEDGE, Answer.SILENCE)
        assertEquals(both, answersTo("warn"))
        // Neither can be silenced, whatever the server says about it.
        assertEquals(listOf(Answer.ACKNOWLEDGE), answersTo("alert"))
        assertEquals(listOf(Answer.ACKNOWLEDGE), answersTo("emergency"))
        assertEquals(both, answersTo("alarm"))
        boat.instead["/signalk/v2/api/notifications/7/silence"] = { boat.answers += "silence"; boat.json("{}") }
        session.answer(session.state.value.notifications.ordered.first(), Answer.SILENCE)
        assertEquals(listOf("silence"), boat.answers.toList())
        assertEquals(listOf(Answer.ACKNOWLEDGE), answersTo("alarm", ""","silenced":true"""))
    }

    /** Whoever only looks at a boat has nothing to answer, so nothing insists that they do. */
    @Test fun aVisitorIsOnlyTold() = runBlocking<Unit> {
        val boat = boat()
        boat.instead["/skServer/loginStatus"] = { boat.json("""{"status":"notLoggedIn","authenticationRequired":true,"readOnlyAccess":true}""") }
        boat.token = ""
        val session = add(boat.url)
        session.until { it.access != null }
        val state = SessionState(access = session.state.value.access)
        val mob = BoatNotification.read("notifications.mob", Json.parseToJsonElement("""{"state":"emergency","method":["sound"]}"""))!!
        assertEquals(Attention.SHOWN, state.attempt(mob, 0).attention)
        assertEquals(Attention.REACHING_OUT, state.copy(hasSignedIn = true).attempt(mob, 0).attention)
        assertEquals(Attention.REACHING_OUT, state.copy(access = null).attempt(mob, 0).attention)
    }

    @Test fun answersARequestForAccess() = runBlocking<Unit> {
        val boat = boat()
        val session = add(boat.url).signedIn()
        assertEquals(emptyList<AccessRequest>(), session.until { it.requests != null }.requests)
        until { boat.socket != null }
        boat.requests = """[{"requestId":"1","accessIdentifier":"a/b","accessDescription":"Tablet","requestedPermissions":true,"permissions":"readwrite"}]"""
        boat.say("notifications.security.accessRequest.readwrite.a/b", """{"state":"alert"}""")
        val state = session.until { it.requests?.size == 1 }
        assertEquals(0, state.notifications.ordered.size)
        session.answer(state.requests!!.single(), approves = true, Permission.READ_ONLY, Expiration.WEEK)
        assertEquals(listOf("""PUT /skServer/security/access/requests/a%2Fb/approved {"permissions":"readonly","expiration":"7d"}"""), boat.answers.toList())
        assertEquals(0, session.state.value.requests?.size)
        session.signOut()
        assertNull(session.state.value.requests)
    }

    /** The server would give it to whichever asked first. */
    @Test fun approvesNoneOfTwoWithTheSameName() = runBlocking<Unit> {
        val boat = boat()
        boat.requests = """[{"requestId":"1","accessIdentifier":"anna","accessDescription":"Tablet"},{"requestId":"2","accessIdentifier":"anna"}]"""
        val session = add(boat.url).signedIn()
        val requests = session.until { it.requests != null }.requests!!
        assertTrue(runCatching { session.answer(requests[1], approves = true, Permission.ADMIN, Expiration.NEVER) }.isFailure)
        assertEquals(emptyList<String>(), boat.answers.toList())
    }

    /** The server denies whichever asked first, so denying one could leave the other to be approved. */
    @Test fun deniesAllWithTheSameName() = runBlocking<Unit> {
        val boat = boat()
        val one = """{"requestId":"1","accessIdentifier":"anna"}"""
        boat.requests = "[$one]"
        val session = add(boat.url).signedIn()
        val seen = session.until { it.requests?.size == 1 }.requests!!.single()
        val denied = """PUT /skServer/security/access/requests/anna/denied {"permissions":"readonly","expiration":"NEVER"}"""
        suspend fun deny() = session.answer(seen, approves = false, Permission.READ_ONLY, Expiration.NEVER)
        // Counted from the server, which has one this phone hasn't heard of and one too broken to show.
        val all = """[$one,{"requestId":"2","accessIdentifier":"anna"},{"accessIdentifier":"anna"},{"requestId":"3","accessIdentifier":"ben"}]"""
        boat.requests = all
        deny()
        assertEquals(List(3) { denied }, boat.answers.toList())
        // Without the list, it is as many as this phone knows of.
        boat.answers.clear()
        boat.requests = all
        session.reloadRequests()
        session.until { it.requests?.size == 3 }
        boat.instead["/skServer/security/access/requests"] = { boat.json("<html>Marina Wi-Fi</html>") }
        deny()
        assertEquals(List(2) { denied }, boat.answers.toList())
        assertEquals(listOf("3"), session.state.value.requests?.map { it.id })
    }

    /** The server answers with a 500 when none is left, and also when it couldn't save. */
    @Test fun aDenialThatFailsHidesNoneStillWaiting() = runBlocking<Unit> {
        val boat = boat()
        boat.requests = """[{"requestId":"1","accessIdentifier":"anna"},{"requestId":"2","accessIdentifier":"anna"},{"requestId":"3","accessIdentifier":"anna"}]"""
        val session = add(boat.url).signedIn()
        // The server takes them in order, whichever is on the screen.
        val seen = session.until { it.requests?.size == 3 }.requests!!.last()
        var asked = 0
        boat.instead["/skServer/security/access/requests"] = { boat.json("<html>Marina Wi-Fi</html>") }
        boat.instead["/skServer/security/access/requests/anna/denied"] = {
            if (++asked == 1) boat.json("{}") else boat.json("""{"message":"Unable to save configuration change"}""", 500)
        }
        session.answer(seen, approves = false, Permission.READ_ONLY, Expiration.NEVER)
        assertEquals(2, asked)
        assertEquals(listOf("2", "3"), session.state.value.requests?.map { it.id })
    }

    @Test fun deniesNoneWhenItHasEnded() = runBlocking<Unit> {
        val boat = boat()
        boat.requests = """[{"requestId":"1","accessIdentifier":"anna"}]"""
        val session = add(boat.url).signedIn()
        val seen = session.until { it.requests?.size == 1 }.requests!!.single()
        boat.requests = "[]"
        val error = runCatching { session.answer(seen, approves = false, Permission.READ_ONLY, Expiration.NEVER) }.exceptionOrNull()
        assertEquals(404, (error as ServerError).status)
        assertEquals(emptyList<String>(), boat.answers.toList())
        assertEquals(emptyList<AccessRequest>(), session.state.value.requests)
    }

    @Test fun signingOutStopsTheOtherDenials() = runBlocking<Unit> {
        val boat = boat()
        boat.requests = """[{"requestId":"1","accessIdentifier":"anna"},{"requestId":"2","accessIdentifier":"anna"}]"""
        val session = add(boat.url).signedIn()
        val seen = session.until { it.requests?.size == 2 }.requests!!.first()
        var asked = 0
        boat.instead["/skServer/security/access/requests/anna/denied"] = {
            asked++
            runBlocking { session.signOut() }
            boat.json("{}")
        }
        session.answer(seen, approves = false, Permission.READ_ONLY, Expiration.NEVER)
        assertEquals(1, asked)
        assertNull(session.state.value.requests)
    }

    /** Another can take the name after this phone last read the list. */
    @Test fun approvesOnlyTheOneItShows() = runBlocking<Unit> {
        val boat = boat()
        boat.requests = """[{"requestId":"1","accessIdentifier":"anna"}]"""
        val session = add(boat.url).signedIn()
        val seen = session.until { it.requests?.size == 1 }.requests!!.single()
        for (now in listOf("""[{"requestId":"2","accessIdentifier":"anna"}]""", """[{"requestId":"2","accessIdentifier":"anna"},{"requestId":"1","accessIdentifier":"anna"}]""", """[{"requestId":3,"accessIdentifier":"anna"},{"requestId":"1","accessIdentifier":"anna"}]""", "[]")) {
            boat.requests = now
            val status = (runCatching { session.answer(seen, approves = true, Permission.ADMIN, Expiration.NEVER) }.exceptionOrNull() as ServerError).status
            assertEquals(if (now.count { it == '{' } > 1) 409 else 404, status)
        }
        assertEquals(emptyList<String>(), boat.answers.toList())
        assertEquals(emptyList<AccessRequest>(), session.state.value.requests)
    }

    @Test fun anAnsweredRequestGoesWithoutTheList() = runBlocking<Unit> {
        val boat = boat()
        boat.requests = """[{"requestId":"1","accessIdentifier":"a"},{"requestId":"2","accessIdentifier":"b"}]"""
        val session = add(boat.url).signedIn()
        val requests = session.until { it.requests != null }.requests!!
        boat.instead["/skServer/security/access/requests"] = { boat.json("<html>Marina Wi-Fi</html>") }
        // A yes goes by the newest list, and there is none.
        assertTrue(runCatching { session.answer(requests[0], approves = true, Permission.READ_ONLY, Expiration.NEVER) }.isFailure)
        assertEquals(emptyList<String>(), boat.answers.toList())
        session.answer(requests[0], approves = false, Permission.READ_ONLY, Expiration.NEVER)
        assertEquals(listOf("2"), session.state.value.requests?.map { it.id })
    }

    @Test fun onlyAnAdminHearsWhoAsks() = runBlocking<Unit> {
        val boat = boat()
        boat.level = "readwrite"
        val session = add(boat.url).signedIn()
        withTimeout(5.seconds) { session.home.first { !it.isLoading } }
        assertFalse("/skServer/security/access/requests" in boat.asked)
        assertFalse(session.state.value.answersRequests)
        boat.level = "admin"
        boat.instead["/skServer/security/access/requests"] = { boat.json("""{"message":"Busy"}""", 503) }
        session.reconnect()
        assertEquals("Busy", session.until { it.requestsError != null }.requestsError)
        boat.instead.clear()
        boat.instead["/skServer/security/access/requests"] = { boat.json("<html>Marina Wi-Fi</html>") }
        session.reloadRequests()
        session.until { it.requestsError == "Signal K answered with something else." }
        boat.instead.clear()
        session.reloadRequests()
        assertNull(session.until { it.requests != null }.requestsError)
    }

    @Test fun listsABoatOnce() = runBlocking<Unit> {
        val session = add(boat().url)
        val away = boat()
        assertEquals(session, add(away.url))
        assertEquals(2, session.saved.value.addresses.size)
        assertEquals(away.url, session.saved.value.addresses.first())
        assertEquals(store.kept, store.kept.map { SavedServer.from(it.json, it.signIns.mapValues { (_, signIn) -> signIn.token }) })
    }

    @Test fun findsTheAddressThatAnswers() = runBlocking<Unit> {
        val boat = boat()
        val urls = (Address.of("127.0.0.1:${boat.port}") as Address.Candidates).urls
        assertEquals(Reached.Boat("http://127.0.0.1:${boat.port}", AURORA), servers.reach(listOf("http://127.0.0.1:1") + urls, emptyMap()))
        assertEquals(Reached.Nobody, servers.reach(listOf("http://127.0.0.1:1"), emptyMap()))
    }

    companion object {
        const val SECURE = "https://192.168.1.4:3443"
        const val AURORA = "urn:mrn:signalk:uuid:aurora"
    }
}
