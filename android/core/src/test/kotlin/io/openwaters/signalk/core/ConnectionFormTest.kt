package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized
import java.io.File

private fun contract(name: String) = Json.parseToJsonElement(File(System.getProperty("contract"), "connections/$name.json").readText())
private fun form(c: JsonElement) = ConnectionForm(c["connection"]?.let(BoatConnection::from), c["ports"].array.map { it.string!! }, c["hasCanboat"].bool == true)
private fun connections(list: JsonElement?) = list.array.map { BoatConnection.from(it)!! }

/** Runs the web's cases for a connection's form, as its src/settings/connections.test.ts reads them. Null there is a setting that is empty. */
@RunWith(Parameterized::class)
class ConnectionCasesTest(@Suppress("unused") private val name: String, private val check: (JsonElement) -> Unit, private val case: JsonElement) {
    @Test fun matchesTheWeb() = check(case)

    companion object {
        private fun schemaFor(c: JsonElement) = form(c).schema(JsonObject(c.fields.filterKeys { it == "type" || it == "kind" }))

        private val checks: Map<String, (JsonElement) -> Unit> = mapOf(
            "choices" to { c -> assertEquals(c["expected"], schemaFor(c)["properties"][c["setting"].string!!]["oneOf"]) },
            "fields" to { c ->
                val schema = schemaFor(c)
                val shown = schema["properties"].fields
                val expected = c["expected"]
                assertEquals(expected["shows"].array.map { it.string }, shown.keys.toList())
                assertEquals(expected["required"], schema["required"])
                val defaults = (shown - setOf("type", "kind")).mapNotNull { (name, field) -> field["default"]?.let { name to it } }.toMap()
                assertEquals(expected["defaults"], JsonObject(defaults))
                val suggestions = form(c).suggestions.mapKeys { it.key.removePrefix(".") }.filter { (name, all) -> name in shown && all.isNotEmpty() }
                assertEquals(expected["suggestions"].fields, suggestions.mapValues { (_, all) -> JsonArray(all.map(::JsonPrimitive)) })
            },
            "errors" to { c ->
                val values = c["form"]!!.jsonObject
                assertEquals(c["expected"].fields.mapValues { it.value.string }, form(c).form(values).errors(values).mapKeys { it.key.removePrefix(".") })
            },
            "toForm" to { c -> assertEquals(c["expected"], ConnectionForm.valuesOf(BoatConnection.from(c["connection"]!!)!!)) },
            "toServer" to { c -> assertEquals(c["expected"], ConnectionForm.body(c["form"]!!.jsonObject, c["connection"]?.let(BoatConnection::from))) },
            "choose" to { c ->
                val values = c["values"]!!.jsonObject
                assertEquals("A case starts complete", values, form(c).filled(values))
                val (menu, choice) = c["change"].fields.entries.single()
                assertEquals(c["expected"], form(c).entering(choice, menu, values))
            },
            "found" to { c ->
                val others = c["existing"].array.map { BoatConnection(it.string!!, JsonObject(emptyMap())) }
                assertEquals(c["expected"], ConnectionForm.valuesOfFound(BoatConnection.from(c["connection"]!!)!!, others))
            },
            "notAdded" to { c ->
                assertEquals(c["expected"].array.map { it.string }, ConnectionForm.notAdded(connections(c["found"]), connections(c["existing"])).map { it.id })
            },
            "describeFound" to { c ->
                val rows = ConnectionForm.describe(connections(c["found"]))
                assertEquals(c["expected"].array.map { it["name"].string to it["line"].string }, rows.map { it.name to it.line })
            },
        )

        @JvmStatic
        @Parameterized.Parameters(name = "{0}")
        fun cases(): List<Array<Any>> = contract("cases").fields.filterKeys { it != "about" }.flatMap { (list, cases) ->
            val check = checks[list] ?: error("Nothing checks $list")
            cases.array.map { arrayOf("$list ${it["name"].string}", check, it) }
        }
    }
}

/** What the web's cases don't say about a connection's form. */
class ConnectionFormTest {
    private fun json(text: String): JsonObject = Json.parseToJsonElement(text).jsonObject
    private fun connection(text: String) = BoatConnection.from(json(text))!!
    private fun ConnectionForm.ids(values: JsonObject) = form(values).groups(values).flatMap { it.fields }.map { it.id.drop(1) }

    private val server = connection("""{"id":"other","type":"SignalK","enabled":false,"options":{"type":"ws","host":"a","port":3000,"token":"abc"}}""")

    @Test fun readsTheWebsTable() {
        assertEquals(contract("kinds"), Json.parseToJsonElement(connectionKinds))
        val ways = contract("kinds")["types"].fields.flatMap { (type, each) -> each["kinds"].fields.keys.map { type to it } }
        val cases = contract("cases")["fields"].array.map { it["type"].string to it["kind"].string }
        assertEquals("Every way of connecting has a case", emptyList<Any>(), ways - cases.toSet())
    }

    @Test fun aNewOneStartsAsTheFirstTypeAndItsFirstWay() {
        val form = ConnectionForm()
        assertEquals(json("""{"enabled":true,"logging":false,"type":"NMEA2000","kind":"ngt-1-canboatjs","baudrate":115200}"""), form.start())
        assertEquals(listOf("id", "enabled", "logging", "type", "kind", "device", "baudrate"), form.ids(form.start()))
    }

    @Test fun aNewOneToAnotherServerTakesItsToken() {
        val form = ConnectionForm()
        val values = form.entering(JsonPrimitive("SignalK"), "type", form.start())
        assertEquals(listOf("id", "enabled", "logging", "type", "kind", "host", "port", "selfHandling", "token"), form.ids(values))
        assertFalse("token" in ConnectionForm.body(values)["options"].fields)
        assertEquals("abc", ConnectionForm.body(form.entering(JsonPrimitive(" abc "), "token", values))["options"]["token"].string)
        assertFalse("token" in form.ids(form.entering(JsonPrimitive("tcp"), "kind", values)))
    }

    @Test fun aSavedOneIsEnabledElsewhereAndHasItsTokenHere() {
        val form = ConnectionForm(server)
        assertEquals(listOf("id", "logging", "type", "kind", "host", "port", "selfHandling", "token"), form.ids(form.start()))
        val token = form.form(form.start()).groups(form.start()).single().fields.last()
        assertEquals("Authentication token" to SchemaForm.Kind.Text(isSecret = true), token.title to token.kind)
        assertFalse("token" in form.ids(form.entering(JsonPrimitive("tcp"), "kind", form.start())))
        assertEquals("It stays as it is", JsonPrimitive(false), ConnectionForm.body(form.start(), server)["enabled"])
    }

    @Test fun aTokenIsKeptWithoutTheSpaceAroundIt() {
        val form = ConnectionForm(server)
        assertEquals(JsonPrimitive("xyz"), form.entering(JsonPrimitive(" xyz\n"), "token", form.start())["token"])
        assertEquals(JsonNull, form.entering(JsonPrimitive(" "), "token", form.start())["token"])
    }

    @Test fun aChoiceWithADefaultCannotBeTakenBack() {
        fun fields(form: ConnectionForm) = form.start().let { form.form(it).groups(it) }.flatMap { it.fields }.associateBy { it.path.single() }
        val n2k = connection("""{"id":"n2k","type":"NMEA2000","options":{"type":"n2k-ip-gateway-canboatjs","host":"a","port":2000}}""")
        for ((name, form) in listOf("format" to ConnectionForm(n2k), "selfHandling" to ConnectionForm(server))) {
            val field = fields(form)[name]!!
            assertTrue(field.kind is SchemaForm.Kind.Choice)
            assertFalse(name, field.canBeEmpty)
        }
    }

    @Test fun aNumberTooLongToBeOneStaysTextThatTheFormRefuses() {
        val digits = "9".repeat(400)
        val saved = connection("""{"id":"gps","type":"NMEA0183","options":{"type":"tcp","host":"a","port":"$digits"}}""")
        val form = ConnectionForm(saved)
        val values = form.start()
        assertEquals(JsonPrimitive(digits), values["port"])
        assertEquals(mapOf(".port" to "Must be integer"), form.form(values).errors(values))
        val body = ConnectionForm.body(values, saved)
        assertEquals("It is still JSON", body, Json.parseToJsonElement(body.toString()))
        assertEquals(JsonPrimitive(digits), body["options"]["port"])
    }

    @Test fun whatSomeoneEmptiedStaysEmpty() {
        val form = ConnectionForm()
        val emptied = form.entering(null, "baudrate", form.start())
        assertEquals(JsonNull, emptied["baudrate"])
        assertEquals(emptied, form.filled(emptied))
        assertFalse("baudrate" in emptied.withoutEmpty())
    }

    @Test fun whatAnotherWayOfConnectingDoesNotShowIsDropped() {
        fun JsonObject.with(name: String, value: JsonElement) = JsonObject(this + (name to value))
        val old = connection("""{"id":"x","type":"NMEA0183","options":{"type":"tcp","host":"a","port":10110}}""")
        val new = connection("""{"id":"x","type":"NMEA0183","options":{"type":"serial","device":"b","baudrate":4800}}""")
        val edited = ConnectionForm(old).start().with("host", JsonPrimitive("c"))
        val now = ConnectionForm(new).start()
        assertEquals(now, ConnectionForm.moved(edited, old, new))
        assertEquals("A name stays", now.with("id", JsonPrimitive("y")), ConnectionForm.moved(edited.with("id", JsonPrimitive("y")), old, new))
        // A way that was chosen here stays, with what was entered for it.
        val chosen = ConnectionForm(old).run { entering(JsonPrimitive("udp"), "kind", start()) }.with("port", JsonPrimitive(2000))
        val moved = ConnectionForm.moved(chosen, old, new)
        assertEquals(listOf(JsonPrimitive("udp"), JsonPrimitive(2000)), listOf(moved["kind"], moved["port"]))
        // Only a way that takes a token shows one.
        val tcp = connection("""{"id":"other","type":"SignalK","enabled":false,"options":{"type":"tcp","host":"a","port":8375}}""")
        val typed = ConnectionForm(server).start().with("token", JsonPrimitive("xyz"))
        assertEquals(ConnectionForm(tcp).start(), ConnectionForm.moved(typed, server, tcp))
    }

    @Test fun aTokenThatIsSentIsShownAndCanBeCleared() {
        for (way in listOf("ws", "wss", "tcp", "udp", "serial")) {
            val form = ConnectionForm(server)
            val edited = form.entering(JsonPrimitive("b"), "host", form.entering(JsonPrimitive(way), "kind", form.start()))
            fun sent(values: JsonObject) = ConnectionForm.body(values, server)["options"]["token"]
            val field = form.form(edited).groups(edited).flatMap { it.fields }.find { it.id == ".token" }
            val isShown = way == "ws" || way == "wss"
            assertEquals(way, if (isShown) SchemaForm.Kind.Text(isSecret = true) else null, field?.kind)
            // Another address keeps it, in sight.
            assertEquals(way, if (isShown) JsonPrimitive("abc") else null, sent(edited))
            if (!isShown) continue
            assertEquals(JsonPrimitive("abc"), edited["token"])
            val cleared = form.entering(null, "token", edited)
            assertEquals(JsonPrimitive("b"), cleared["host"])
            assertEquals("The server keeps one that is left out", JsonPrimitive(""), sent(cleared))
        }
    }

    /** Another Signal K server and its token, and a gateway and its password. */
    private val withSecrets = listOf(Triple("SignalK", "ws", "token"), Triple("SignalK", "wss", "token"), Triple("NMEA2000", "maretron-ipg-canboatjs", "password"))

    private fun Triple<String, String, String>.at(host: String, port: Int, value: String) =
        connection("""{"id":"x","type":"$first","options":{"type":"$second","host":"$host","port":$port,"$third":"$value"}}""")

    /** What is entered in the form for [from], and the same once the connection is [to]. */
    private fun moved(name: String, value: JsonElement, from: BoatConnection, to: BoatConnection): Pair<JsonObject, JsonObject> {
        val entered = JsonObject(ConnectionForm(from).start() + (name to value))
        return entered to ConnectionForm.moved(entered, from, to)
    }

    /** A secret and an address that two people changed don't belong together. */
    @Test fun aSecretDoesNotGoToAServerItWasNotSeenWith() {
        for (way in withSecrets) {
            val secret = way.third
            fun gives(name: String, value: JsonElement, from: BoatConnection, to: BoatConnection) =
                moved(name, value, from, to).let { (entered, moved) -> ConnectionForm.givesSecretAway(entered, moved, to) }
            val b = JsonPrimitive("b")
            val abc = JsonPrimitive("abc")
            assertTrue("$way", gives("host", b, way.at("a", 1, ""), way.at("a", 1, "abc")))
            assertTrue("$way, one that was replaced", gives("host", b, way.at("a", 1, "abc"), way.at("a", 1, "xyz")))
            assertTrue("$way", gives("port", JsonPrimitive(2), way.at("a", 1, "abc"), way.at("a", 1, "xyz")))
            assertTrue("$way", gives(secret, abc, way.at("a", 1, ""), way.at("b", 1, "")))
            assertTrue("$way, only the port is another", gives(secret, abc, way.at("a", 1, ""), way.at("a", 2, "")))
            assertFalse("$way", gives("host", b, way.at("a", 1, "abc"), way.at("a", 1, "abc")))
            assertFalse("$way", gives(secret, JsonNull, way.at("a", 1, "abc"), way.at("b", 1, "abc")))
            assertFalse("$way, empty text is none", gives(secret, JsonPrimitive(""), way.at("a", 1, "abc"), way.at("b", 1, "abc")))
            assertFalse("$way", gives("id", JsonPrimitive("y"), way.at("a", 1, ""), way.at("b", 1, "abc")))
        }
    }

    /** Without encryption, or with any certificate, others can read it on the way. */
    @Test fun aSecretDoesNotGoAnotherWayThanItWasSeenWith() {
        fun server(way: String, token: String, accepts: Boolean? = null) =
            connection("""{"id":"x","type":"SignalK","options":{"type":"$way","host":"a","port":1,"token":"$token"${accepts?.let { ""","selfsignedcert":$it""" }.orEmpty()}}}""")
        fun gives(from: BoatConnection, to: BoatConnection, name: String, value: JsonElement): Boolean {
            val form = ConnectionForm(from)
            val entered = form.entering(value, name, form.start())
            return ConnectionForm.givesSecretAway(entered, ConnectionForm.moved(entered, from, to), to)
        }
        val ws = JsonPrimitive("ws")
        val accept = JsonPrimitive(true)
        assertTrue("The way changed here", gives(server("wss", ""), server("wss", "abc"), "kind", ws))
        assertTrue("One that was replaced", gives(server("wss", "abc"), server("wss", "xyz"), "kind", ws))
        assertTrue("The certificate's check changed here", gives(server("wss", ""), server("wss", "abc"), "selfsignedcert", accept))
        assertTrue("The way changed elsewhere", gives(server("wss", ""), server("ws", ""), "token", JsonPrimitive("abc")))
        assertTrue("The check changed elsewhere", gives(server("wss", ""), server("wss", "", true), "token", JsonPrimitive("abc")))
        assertFalse("The form showed the token", gives(server("wss", "abc"), server("wss", "abc"), "kind", ws))
        assertFalse("The form showed the token", gives(server("wss", "abc"), server("wss", "abc"), "selfsignedcert", accept))
        assertFalse("Only the name changed here", gives(server("wss", ""), server("wss", "abc", true), "id", JsonPrimitive("y")))
        assertFalse("Not set is off", gives(server("wss", ""), server("wss", "abc"), "selfsignedcert", JsonPrimitive(false)))
    }

    /** Dots look the same whatever they hide, so after a refusal it has to be entered again. */
    @Test fun aSecretThatIsEmptiedIsNotSent() {
        for (way in withSecrets) {
            fun sent(name: String, value: JsonElement, from: BoatConnection, to: BoatConnection) =
                ConnectionForm.body(ConnectionForm.withoutSecrets(moved(name, value, from, to).second), to)["options"]
            val replaced = sent("host", JsonPrimitive("b"), way.at("a", 1, "abc"), way.at("a", 1, "xyz"))
            assertEquals("$way", listOf("b", ""), listOf("host", way.third).map { replaced[it].string })
            val typed = sent(way.third, JsonPrimitive("abc"), way.at("a", 1, ""), way.at("a", 2, ""))
            assertEquals("$way", JsonPrimitive(2), typed["port"])
            assertEquals("$way", "", typed[way.third].string.orEmpty())
        }
    }

    @Test fun whatSomeoneEnteredStaysWhenTheConnectionChanges() {
        val new = connection("""{"id":"other","type":"SignalK","enabled":false,"logging":true,"options":{"type":"ws","host":"b","port":3000,"token":"abc"}}""")
        val start = ConnectionForm(server).start()
        val now = ConnectionForm(new).start()
        assertEquals(now, ConnectionForm.moved(start, server, new))
        val typed = JsonObject(start + mapOf("host" to JsonPrimitive("c"), "port" to JsonNull))
        assertEquals(JsonObject(now + mapOf("host" to JsonPrimitive("c"), "port" to JsonNull)), ConnectionForm.moved(typed, server, new))
    }

    @Test fun choosingWhatIsChosenChangesNothing() {
        val start = ConnectionForm(server).start()
        for (menu in listOf("type", "kind")) assertEquals(start, ConnectionForm(server).entering(start[menu], menu, start))
    }

    @Test fun aTypeTheFormDoesNotHaveCanBeLeftAndTakenAgain() {
        val shell = connection("""{"id":"shell","type":"Execute","enabled":true,"logging":false,"options":{"command":"ls"}}""")
        val form = ConnectionForm(shell)
        val other = form.entering(JsonPrimitive("SignalK"), "type", form.start())
        val again = form.entering(JsonPrimitive("Execute"), "type", other)
        assertEquals(form.start().withoutEmpty(), again.withoutEmpty())
        assertEquals(shell.fields["options"], ConnectionForm.body(again, shell)["options"])
    }

    @Test fun aNameMadeElsewhereIsReadAsItIsWritten() {
        for (name in listOf("a.b+(c)", """C:\a b""", "[x] $1|y", "{2} ^/é.")) {
            val form = ConnectionForm(BoatConnection(name, JsonObject(server.fields + ("id" to JsonPrimitive(name)))))
            fun errors(id: String) = form.start().let { form.form(it).errors(JsonObject(it + ("id" to JsonPrimitive(id)))) }
            assertEquals(name, emptyMap<String, String>(), errors(name))
            assertEquals(name, setOf(".id"), errors("$name.").keys)
        }
    }

    @Test fun onlyAnotherServerThatCanBeAskedLacksAccess() {
        fun lacks(options: String, type: String = "SignalK") = connection("""{"id":"a","type":"$type","options":$options}""").lacksAccess
        assertTrue(lacks("""{"type":"ws","host":"a","port":3000}"""))
        assertTrue(lacks("""{"type":"wss","host":"a","port":"3443","token":""}"""))
        assertFalse(server.lacksAccess)
        assertFalse(lacks("""{"type":"ws","port":3000}"""))
        assertFalse(lacks("""{"type":"tcp","host":"a","port":8375}"""))
        assertFalse(lacks("""{"type":"ws","host":"a","port":3000}""", type = "NMEA0183"))
    }
}
