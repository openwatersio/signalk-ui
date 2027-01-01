package io.openwaters.signalk.server

import io.openwaters.signalk.core.SourceGroup
import io.openwaters.signalk.core.text
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Test
import kotlin.time.Duration.Companion.seconds

/** Which source Signal K prefers, and whether instruments set the course. */
class SourcePriorityTest {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val store = object : ServerStore {
        var kept = emptyList<SavedServer>()
        override fun load() = kept
        override fun save(servers: List<SavedServer>) { kept = servers }
        override var openId: String? = null
    }
    private val servers = Servers(store, Clients(), scope).apply { isRunning = true }
    private val boat = FakeBoat(ServersTest.AURORA)

    @After fun close() {
        scope.cancel()
        boat.close()
    }

    private suspend fun admin(): Session {
        val session = servers.add(servers.reach(listOf(boat.url)) as Reached.Boat, "boat")!!
        withTimeout(20.seconds) { session.state.first { it.connection == Connection.LOCKED } }
        session.signIn(session.state.value.url!!, "skipper", "right")
        withTimeout(20.seconds) { session.state.first { it.connection == Connection.OPEN } }
        return session
    }

    @Test fun readsTheOrderTheSourcesAndTheirNames() = runBlocking<Unit> {
        val saved = """{"groups":[{"id":"gps","sources":["b","a"]}],"overrides":{},"defaults":{"fallbackMs":5000}}"""
        boat.instead["/skServer/priorities"] = { boat.json(saved) }
        boat.instead["/skServer/reconciledGroups"] = { boat.json("""[{"id":"a+b","matchedSavedId":"gps","sources":["b","a"],"paths":["navigation.position"]}]""") }
        boat.instead["/skServer/sourceAliases"] = { boat.json("""{"a":"Bow GPS"}""") }
        val session = admin()
        assertEquals(saved, session.priorities().text)
        assertEquals(listOf(SourceGroup("a+b", "gps", listOf("b", "a"), listOf("navigation.position"))), session.sourceGroups())
        assertEquals(mapOf("a" to "Bow GPS"), session.sourceNames())
    }

    @Test fun onlyTheNamesCanBeMissing() = runBlocking<Unit> {
        for (path in listOf("priorities", "reconciledGroups", "sourceAliases")) boat.instead["/skServer/$path"] = { boat.json("""{"message":"Broken"}""", 500) }
        val session = admin()
        assertEquals(emptyMap<String, String>(), session.sourceNames())
        for (read in listOf<suspend () -> Any>({ session.priorities() }, { session.sourceGroups() }))
            assertEquals("Broken", assertThrows(ServerError::class.java) { runBlocking { read() } }.message)
    }

    @Test fun sendsEachChangeAsTheWebDoes() = runBlocking<Unit> {
        val session = admin()
        val priorities = """{"groups":[{"id":"gps","sources":["a","b"]}],"overrides":{},"defaults":{}}"""
        session.savePriorities(Json.parseToJsonElement(priorities))
        session.ignoreInstrumentCourses(true)
        session.ignoreInstrumentCourses(false)
        val course = "/signalk/v2/api/vessels/self/navigation/course/_config/apiOnly"
        assertEquals(listOf("PUT /skServer/priorities $priorities", "POST $course", "DELETE $course"), boat.answers.toList())
    }

    @Test fun knowsWhetherInstrumentsSetTheCourseOnlyFromAServerThatSays() = runBlocking<Unit> {
        var settings = """{"courseApi":{"apiOnly":true}}"""
        boat.instead["/skServer/settings"] = { boat.json(settings) }
        val session = admin()
        assertEquals(true, session.ignoresInstrumentCourses())
        settings = """{"courseApi":{}}"""
        assertEquals(false, session.ignoresInstrumentCourses())
        settings = """{"port":3000}"""
        assertNull(session.ignoresInstrumentCourses())
    }
}
