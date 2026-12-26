package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AccessRequestTest {
    private fun read(json: String) = AccessRequest.of(Json.parseToJsonElement(json))

    @Test fun fromADevice() {
        val request = read(
            """{"requestId":"1","accessIdentifier":"abc","accessDescription":" Galley tablet ","requestedPermissions":true,"permissions":"readwrite",
            "ip":"::ffff:192.168.1.23","clientRequest":{"accessRequest":{"clientId":"abc"}}}""",
        )!!
        assertEquals("Galley tablet wants access", request.title)
        assertEquals(listOf(Permission.READ_AND_WRITE, Permission.READ_AND_WRITE), listOf(request.wanted, request.permission))
        assertEquals("From 192.168.1.23 · abc", request.origin)
    }

    /** The server gives every request a permission, which is only its own guess when the device named none. */
    @Test fun thatNamesNoPermission() {
        val request = read("""{"requestId":"1","accessIdentifier":"abc","accessDescription":7,"permissions":"readonly"}""")!!
        assertEquals("abc wants access", request.title)
        assertEquals(listOf(null, Permission.READ_ONLY), listOf(request.wanted, request.permission))
        assertEquals(Permission.READ_ONLY, read("""{"requestId":"1","accessIdentifier":"abc","requestedPermissions":true,"permissions":"captain"}""")!!.permission)
    }

    @Test fun fromAPerson() {
        val request = read(
            """{"requestId":"1","accessIdentifier":"anna","accessDescription":"New User Request","ip":"10.0.0.2",
            "clientRequest":{"accessRequest":{"userId":"anna","password":"secret"}}}""",
        )!!
        assertEquals("anna wants an account", request.title)
        assertTrue(request.isPerson)
        assertEquals("From 10.0.0.2", request.origin)
        assertFalse("secret" in request.toString())
    }

    @Test fun leavesOutWhatCannotBeAnswered() {
        fun all(json: String) = AccessRequest.all(Json.parseToJsonElement(json))?.map { it.id }
        assertEquals(listOf("2"), all("""[{"requestId":"1"},{"requestId":"2","accessIdentifier":"b"}]"""))
        assertEquals(emptyList<String>(), all("[]"))
        assertEquals(null, all("""{"error":"Busy"}"""))
    }

    /** The server gives a device access for it, so its access can run out. */
    @Test fun isADeviceWhenItSaysBoth() {
        val request = read(
            """{"requestId":"1","accessIdentifier":"x","accessDescription":"Tablet","clientRequest":{"accessRequest":{"userId":"anna","password":"p","clientId":"x"}}}""",
        )!!
        assertFalse(request.isPerson)
        assertEquals("Tablet wants access", request.title)
    }

    @Test fun aDeviceThatCannotAnswerIsNotPressed() {
        assertEquals(Attempt(Attention.SHOWN, true), Attempt(Attention.REACHING_OUT, true).plain)
        assertEquals(Attempt(Attention.SHOWN, false), Attempt(Attention.SOUNDING, false).plain)
        assertEquals(Attempt(Attention.LISTED, false), Attempt(Attention.LISTED, false).plain)
    }
}
