package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ClosedNotificationTest {
    private var boat = BoatNotifications().hear("alarm")

    private fun BoatNotifications.hear(state: String, more: String = "", at: String = "10:00") = apply(Delta.from(Json.parseToJsonElement(
        """{"updates":[{"timestamp":"2026-06-01T$at:00Z","values":[{"path":"notifications.navigation.anchor","value":{"state":"$state","message":"Anchor dragging"$more}}]}]}""",
    )))

    private val isClosed get() = boat.ordered.firstOrNull()?.let(boat::isClosed) == true

    private fun close() {
        boat = boat.close(boat.ordered.first())
    }

    @Test fun `stays closed while it goes on`() {
        assertFalse(isClosed)
        close()
        boat = boat.hear("alarm", at = "10:05")
        assertTrue(isClosed)
    }

    @Test fun `comes back when it gets more urgent`() {
        close()
        boat = boat.hear("warn")
        assertTrue(isClosed)
        boat = boat.hear("alarm")
        assertFalse(isClosed)
    }

    @Test fun `comes back when it is raised again`() {
        close()
        boat = boat.hear("normal").hear("alarm")
        assertFalse(isClosed)
        close()
        boat = boat.hear("alarm", ""","status":{"acknowledged":true}""").hear("alarm")
        assertFalse(isClosed)
    }

    @Test fun `comes back as another`() {
        for (next in listOf(""","id":"b","createdAt":"1"""", ""","id":"a","createdAt":"2"""")) {
            boat = boat.hear("alarm", ""","id":"a","createdAt":"1"""")
            close()
            boat = boat.hear("alarm", next)
            assertFalse(next, isClosed)
        }
    }

    @Test fun `stays closed over a gap, unless it changed in it`() {
        close()
        boat = boat.startOver().hear("alarm")
        assertTrue(isClosed)
        boat = boat.startOver().hear("alarm", at = "10:05")
        assertFalse(isClosed)
    }

    @Test fun `closes only what was seen`() {
        val seen = boat.ordered.first()
        boat = boat.hear("emergency").close(seen)
        assertFalse(isClosed)
    }
}
