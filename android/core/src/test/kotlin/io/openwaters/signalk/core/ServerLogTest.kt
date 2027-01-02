package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class ServerLogTest {
    private fun event(message: String) = ServerLog.Event.from(Json.parseToJsonElement(message))

    @Test fun readsALineWithoutTheColorsOfATerminal() {
        assertEquals(
            ServerLog.Event.Logged(ServerLog.Line("Jan 01 22:51:51", "It broke", isError = true)),
            event("""{"type":"LOG","data":{"ts":"Jan 01 22:51:51","row":"\u001b[31mIt broke\u001b[0m  \n","isError":true}}"""),
        )
        assertEquals(ServerLog.Event.Logged(ServerLog.Line("", "Started")), event("""{"type":"LOG","data":{"row":"Started"}}"""))
    }

    @Test fun hearsOnlyWhatThePagesShow() {
        assertEquals(ServerLog.Event.Cleared, event("""{"type":"LOG_CLEARED"}"""))
        assertEquals(
            ServerLog.Event.Debugging(ServerLog.Debug(listOf("a", "b"), isRemembered = true)),
            event("""{"type":"DEBUG_SETTINGS","data":{"debugEnabled":"a,b","rememberDebug":true}}"""),
        )
        assertEquals(ServerLog.Event.Debugging(ServerLog.Debug(listOf("a"))), event("""{"type":"DEBUG_SETTINGS","data":{"debugEnabled":"a,a"}}"""))
        assertEquals(ServerLog.Event.Debugging(ServerLog.Debug()), event("""{"type":"DEBUG_SETTINGS","data":{"debugEnabled":""}}"""))
        assertNull(event("""{"type":"SERVERSTATISTICS","data":{}}"""))
        assertNull(event("""{"type":"LOG","data":{}}"""))
        assertNull(event("""{"updates":[]}"""))
    }

    @Test fun keepsTheNewestLines() {
        val next = ServerLog.adding(ServerLog.Line("", "new"), List(ServerLog.LIMIT) { ServerLog.Line("", "$it") })
        assertEquals(ServerLog.LIMIT, next.size)
        assertEquals("1", next.first().text)
        assertEquals("new", next.last().text)
    }

    @Test fun sendsTheWholeListOfPartsThatLogMore() {
        val debug = ServerLog.Debug(listOf("a", "b"))
        assertEquals("""{"value":"a,b,c"}""", debug.body("c", true).text)
        assertEquals("""{"value":"a,b"}""", debug.body("a", true).text)
        assertEquals("""{"value":"b"}""", debug.body("a", false).text)
        assertEquals("""{"value":""}""", ServerLog.Debug(listOf("a")).body("a", false).text)
        assertEquals("""{"value":""}""", ServerLog.Debug(listOf("a", "a")).body("a", false).text)
    }

    @Test fun saysHowManyPartsLogMore() {
        assertEquals("Useful when reporting a problem", ServerLog.Debug().line)
        assertEquals("For 1 part of Signal K", ServerLog.Debug(listOf("a")).line)
        assertEquals("For 2 parts of Signal K", ServerLog.Debug(listOf("a", "b")).line)
    }

    @Test fun listsThePartsInOrderWithOnesTheServerDoesNotKnowYet() {
        val debug = ServerLog.Debug(listOf("zeta", "signalk-server:api"))
        val known = listOf("signalk-server:api", "express:router")
        assertEquals(listOf("express:router", "signalk-server:api", "zeta"), debug.parts(known))
        assertEquals(listOf("signalk-server:api"), debug.parts(known, " API "))
    }
}
