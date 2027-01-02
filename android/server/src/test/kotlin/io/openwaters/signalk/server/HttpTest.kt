package io.openwaters.signalk.server

import kotlinx.coroutines.runBlocking
import mockwebserver3.MockResponse
import mockwebserver3.MockWebServer
import okhttp3.OkHttpClient
import org.junit.Assert.assertEquals
import org.junit.Assert.fail
import org.junit.Test

class HttpTest {
    @Test fun saysARefusalInWordsForAPerson() {
        for (words in listOf("Unauthorized", "bad auth token")) assertEquals("You’re signed out.", plainly(401, words))
        val page = "You do not have permission to view this resource, <a href='/admin/#/login'>Please Login</a>"
        for (words in listOf(page, "Permission Denied")) assertEquals("You don’t have permission.", plainly(401, words))
        for (words in listOf("Unauthorised", "Unauthorized")) assertEquals("You don’t have permission.", plainly(403, words))
    }

    @Test fun leavesWhatElseTheServerSays() {
        for (words in listOf("Invalid username/password", "Restart not allowed", "unauthorized", "Unauthorized plugin", "")) {
            for (status in listOf(401, 403)) assertEquals(words, plainly(status, words))
        }
        for (words in listOf("Unauthorized", "bad auth token", "Permission Denied")) assertEquals(words, plainly(500, words))
        assertEquals("bad auth token", plainly(403, "bad auth token"))
    }

    /** What the server answers a refused request with, and what the app then says. */
    @Test fun saysSoForEveryRequest() {
        val cases = listOf(
            Triple(401, "Unauthorized", "You’re signed out."),
            Triple(401, "bad auth token", "You’re signed out."),
            Triple(401, """{"error":"Permission Denied"}""", "You don’t have permission."),
            // What the newer APIs answer a change with, to someone signed in who may not make it and to someone who isn't.
            Triple(403, """{"state":"FAILED","statusCode":403,"message":"Unauthorised"}""", "You don’t have permission."),
            Triple(403, """{"message":"Unauthorized"}""", "You don’t have permission."),
            Triple(403, "Security already enabled", "Security already enabled"),
            Triple(401, "You do not have permission to view this resource, <a href='/admin/#/login'>Please Login</a>", "You don’t have permission."),
            Triple(401, """{"statusCode":401,"message":"Invalid username/password"}""", "Invalid username/password"),
            Triple(401, "\"Restart not allowed\"", "Restart not allowed"),
            Triple(500, "", "Signal K answered with an error (500)."),
            Triple(500, "false", "Signal K answered with an error (500)."),
            Triple(502, "404", "Signal K answered with an error (502)."),
            Triple(500, "null", "Signal K answered with an error (500)."),
            Triple(502, "<html><body>Bad Gateway</body></html>", "Signal K answered with an error (502)."),
            Triple(500, "[1]", "Signal K answered with an error (500)."),
        )
        MockWebServer().use { server ->
            server.start()
            val http = Http(OkHttpClient(), server.url("/").toString().removeSuffix("/"), "token")
            for ((status, body, said) in cases) {
                server.enqueue(MockResponse.Builder().code(status).body(body).build())
                try {
                    runBlocking { http.ask("/skServer/plugins") }
                    fail("$status should be an error")
                } catch (error: ServerError) {
                    assertEquals(status, error.status)
                    assertEquals(said, error.message)
                }
            }
        }
    }
}
