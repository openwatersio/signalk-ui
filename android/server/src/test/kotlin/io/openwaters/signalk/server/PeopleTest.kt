package io.openwaters.signalk.server

import io.openwaters.signalk.core.AccessDevice
import io.openwaters.signalk.core.BoatUser
import io.openwaters.signalk.core.Permission
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import kotlin.time.Duration.Companion.seconds

/** The users and devices an admin lets in. */
class PeopleTest {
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

    private fun has(users: String, devices: String = "[]") {
        boat.instead["/skServer/security/users"] = { boat.json(users) }
        boat.instead["/skServer/security/devices"] = { boat.json(devices) }
    }

    @Test fun readsWhoIsLetIn() = runBlocking<Unit> {
        has(
            """[{"userId":"skipper","type":"admin"},{"userId":"anna","type":"readonly"}]""",
            """[{"clientId":"b","permissions":"readwrite","description":"Tablet","tokenExpiry":1780272000},{"clientId":"a","permissions":"readonly"}]""",
        )
        val session = admin()
        assertEquals(People(listOf(BoatUser("anna", "readonly"), BoatUser("skipper", "admin")), isTurningOff = false), session.people())
        assertEquals(listOf(AccessDevice("a", "readonly"), AccessDevice("b", "readwrite", "Tablet", 1780272000.0)), session.accessDevices())
    }

    @Test fun sendsEachChangeAsTheWebDoes() = runBlocking<Unit> {
        has("""[{"userId":"skipper","type":"admin"}]""")
        val session = admin()
        session.addUser("anna/ö b", "secret", Permission.READ_AND_WRITE)
        session.saveUser("anna", Permission.READ_ONLY, "")
        session.saveUser("anna", Permission.ADMIN, "new one")
        session.saveUser("anna", null, "another")
        session.saveUser("anna", null, "")
        session.removeUser("anna")
        session.saveDevice("a b", Permission.READ_ONLY, "")
        session.saveDevice("a b", Permission.READ_AND_WRITE, "Galley tablet")
        session.saveDevice("a b", null, "Chart table")
        session.saveDevice("a b", null, null)
        session.removeDevice("a b")
        assertEquals(
            listOf(
                """POST /skServer/security/users/anna%2F%C3%B6%20b {"password":"secret","type":"readwrite"}""",
                """PUT /skServer/security/users/anna {"type":"readonly"}""",
                """PUT /skServer/security/users/anna {"type":"admin","password":"new one"}""",
                """PUT /skServer/security/users/anna {"password":"another"}""",
                "DELETE /skServer/security/users/anna",
                """PUT /skServer/security/devices/a%20b {"permissions":"readonly"}""",
                """PUT /skServer/security/devices/a%20b {"permissions":"readwrite","description":"Galley tablet"}""",
                """PUT /skServer/security/devices/a%20b {"description":"Chart table"}""",
                "DELETE /skServer/security/devices/a%20b",
            ),
            boat.answers.toList(),
        )
    }

    /** Security was disabled and Signal K has yet to restart: it has put its users away. */
    @Test fun changesNothingWhileSecurityIsBeingDisabled() = runBlocking<Unit> {
        has("[]")
        boat.instead["/skServer/security/hasBackup"] = { boat.json("""{"hasBackup":true}""") }
        val session = admin()
        assertEquals(People(emptyList(), isTurningOff = true), session.people())
        for (change in listOf<suspend () -> Unit>({ session.addUser("anna", "secret", Permission.ADMIN) }, { session.removeDevice("a") })) {
            assertEquals("Signal K has to restart first.", assertThrows(ServerError::class.java) { runBlocking { change() } }.message)
        }
        assertEquals(emptyList<String>(), boat.answers.toList())

        // An older server has nothing to say about it, and can't disable security.
        boat.instead.remove("/skServer/security/hasBackup")
        assertEquals(People(emptyList(), isTurningOff = false), session.people())
    }

    /** The page was opened while there was another admin, who has lost it since. The server would remove its last one. */
    @Test fun keepsTheOnlyAdminWhoeverElseChangedSince() = runBlocking<Unit> {
        has("""[{"userId":"skipper","type":"admin"},{"userId":"bo","type":"readonly"}]""")
        val session = admin()
        val only = "This is the only admin. Make someone else an admin first."
        val changes = listOf<Pair<String, suspend () -> Unit>>(
            "This is you. Sign in as another admin to change it." to { session.removeUser("skipper") },
            "This is you. Sign in as another admin to change it." to { session.saveUser("skipper", Permission.READ_ONLY, null) },
        )
        for ((why, change) in changes) assertEquals(why, assertThrows(ServerError::class.java) { runBlocking { change() } }.message)
        has("""[{"userId":"anna","type":"admin"},{"userId":"bo","type":"readonly"}]""")
        for (change in listOf<suspend () -> Unit>({ session.removeUser("anna") }, { session.saveUser("anna", Permission.READ_AND_WRITE, "new one") })) {
            assertEquals(only, assertThrows(ServerError::class.java) { runBlocking { change() } }.message)
        }
        assertEquals(emptyList<String>(), boat.answers.toList())
        // Their password is theirs to change, and so is anyone who isn't the last admin.
        session.saveUser("anna", null, "new one")
        session.removeUser("bo")
        assertEquals(listOf("""PUT /skServer/security/users/anna {"password":"new one"}""", "DELETE /skServer/security/users/bo"), boat.answers.toList())
    }

    @Test fun saysWhyTheServerRefused() = runBlocking<Unit> {
        has("""[{"userId":"skipper","type":"admin"}]""")
        boat.instead["/skServer/security/users/anna"] = { boat.json("User already exists", 400) }
        val session = admin()
        val refusal = assertThrows(ServerError::class.java) { runBlocking { session.addUser("anna", "secret", Permission.READ_ONLY) } }
        assertEquals("User already exists", refusal.message)
    }
}
