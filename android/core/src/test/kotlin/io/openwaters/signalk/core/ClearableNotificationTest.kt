package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test

class ClearableNotificationTest {
    private fun canClear(status: String, id: String? = "7") = BoatNotifications().apply(Delta.from(Json.parseToJsonElement(
        """{"updates":[{"timestamp":"2026-06-01T10:00:00Z","values":[{"path":"notifications.navigation.anchor","value":{"state":"alarm",
            ${id?.let { """"id":"$it",""" }.orEmpty()}"message":"Anchor dragging","status":$status}}]}]}""",
    ))).ordered.single().canClear

    @Test fun `an acknowledged one that Signal K lets go can be cleared`() {
        assertEquals(true, canClear("""{"canClear":true,"acknowledged":true,"acknowledgedAt":"2026-06-01T10:01:00Z"}"""))
    }

    @Test fun `one that still waits can't`() {
        assertEquals(false, canClear("""{"canClear":true,"acknowledged":false}"""))
        // Signal K keeps the time on one that got worse.
        assertEquals(false, canClear("""{"canClear":true,"acknowledged":false,"acknowledgedAt":"2026-06-01T10:01:00Z"}"""))
    }

    @Test fun `one Signal K holds on to can't`() {
        assertEquals(false, canClear("""{"canClear":false,"acknowledged":true}"""))
        assertEquals(false, canClear("""{"acknowledged":true}"""))
    }

    @Test fun `one without an id can't`() {
        assertEquals(false, canClear("""{"canClear":true,"acknowledged":true}""", id = null))
    }
}
