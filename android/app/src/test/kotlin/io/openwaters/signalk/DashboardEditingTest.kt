package io.openwaters.signalk

import io.openwaters.signalk.core.Home
import io.openwaters.signalk.server.HomeState
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class DashboardEditingTest {
    private fun editing(pages: String) =
        DashboardEditing.of(HomeState(home = Home.of(emptyList(), null, Json.parseToJsonElement("""{"pages":$pages}""")), canEdit = true), null)!!

    /** A dashboard from a template has what the template finds on the boat, which only the web shows. */
    @Test fun aDashboardFromATemplateIsNotEmpty() {
        assertTrue(editing("""[{"items":[]}]""").isEmpty)
        assertFalse(editing("""[{"name":"Electrical","preset":"electrical","items":[]}]""").isEmpty)
    }

    @Test fun nothingChangesWhileItIsSaved() {
        val editing = editing("""[{"id":"a","items":[]},{"id":"b","items":[]}]""").apply { isSaving = true }
        editing.rename("Helm")
        editing.setIcon("anchor")
        editing.add()
        editing.move("a", 1)
        editing.remove()
        assertFalse(editing.isChanged)
        assertEquals("a", editing.shown)
        editing.isSaving = false
        editing.rename("Helm")
        assertTrue(editing.isChanged)
    }
}
