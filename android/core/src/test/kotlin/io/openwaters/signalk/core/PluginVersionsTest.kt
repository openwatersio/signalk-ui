package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The cases of the web's src/plugins/versions.test.ts. */
class PluginVersionsTest {
    private val names = listOf("1.0.0", "1.1.0", "1.2.0", "1.3.0", "1.4.0", "1.4.0-beta.1", "1.5.0", "2.0.0-beta.1", "2.0.0-beta.2")
    private fun packument(more: String = "", change: (Map<String, String>) -> Map<String, String> = { it }) =
        Json.parseToJsonElement("""{"versions":{${change(names.associateWith { "{}" }).entries.joinToString(",") { """"${it.key}":${it.value}""" }}}$more}""")

    @Test fun ordersByNumberAndNotByText() {
        assertTrue(PluginVersions.compare("1.10.0", "1.9.0") > 0)
        assertTrue(PluginVersions.compare("2.0.0", "10.0.0") < 0)
        assertEquals(0, PluginVersions.compare("1.2.3", "1.2.3"))
    }

    @Test fun putsATestVersionBeforeItsReleaseAndOrdersTestVersionsAmongThemselves() {
        for ((older, newer) in listOf("2.0.0-beta.1" to "2.0.0", "2.0.0-beta.2" to "2.0.0-beta.10", "2.0.0-alpha" to "2.0.0-beta", "2.0.0-beta" to "2.0.0-beta.1", "2.0.0-1" to "2.0.0-beta", "2.0.0-beta.1" to "2.0.0-beta.9223372036854775808", "2.0.0-beta.09" to "2.0.0-beta.10"))
            assertTrue("$older < $newer", PluginVersions.compare(older, newer) < 0)
    }

    @Test fun showsTheLastFewReleasesAndOnlyTheTestVersionsNewerThanThem() {
        val found = PluginVersions.from(packument())
        assertEquals(listOf("2.0.0-beta.2", "2.0.0-beta.1", "1.5.0", "1.4.0", "1.3.0", "1.2.0", "1.1.0"), found.recent)
        assertTrue("1.4.0-beta.1" in found.all)
        assertEquals("1.0.0", found.all.last())
    }

    @Test fun leavesOutVersionsTheAuthorHasWithdrawn() {
        assertFalse("1.5.0" in PluginVersions.from(packument { it + ("1.5.0" to """{"deprecated":"broken"}""") }).all)
    }

    @Test fun namesTheVersionsTheAuthorTaggedOtherThanTheNewest() {
        val found = PluginVersions.from(packument(""","dist-tags":{"latest":"1.5.0","beta":"2.0.0-beta.2"}"""))
        assertEquals(mapOf("2.0.0-beta.2" to listOf("beta")), found.tags)
        assertEquals("1.5.0", found.newest)
        assertEquals("1.5.0", PluginVersions.from(packument()).newest)
    }

    @Test fun showsWhatThereIsWhenNothingHasBeenReleasedYet() {
        assertEquals(listOf("0.1.0-beta.1"), PluginVersions.from(Json.parseToJsonElement("""{"versions":{"0.1.0-beta.1":{}}}""")).recent)
        assertEquals(emptyList<String>(), PluginVersions.from(Json.parseToJsonElement("{}")).all)
    }
}
