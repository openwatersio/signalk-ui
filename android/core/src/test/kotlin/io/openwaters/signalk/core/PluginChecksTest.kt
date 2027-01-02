package io.openwaters.signalk.core

import io.openwaters.signalk.core.PluginChecks.Check
import io.openwaters.signalk.core.PluginChecks.Job
import io.openwaters.signalk.core.PluginChecks.Platform
import io.openwaters.signalk.core.PluginChecks.Result
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** The cases of the web's src/plugins/checks.test.ts. */
class PluginChecksTest {
    private fun detail(text: String) = PluginChecks(Json.parseToJsonElement(text))
    private fun one(check: String) = detail("""{"indicators":{"checks":[$check]}}""").checks.single()
    private fun jobs(text: String) = PluginChecks.byPlatform(Json.parseToJsonElement(text) as List<kotlinx.serialization.json.JsonElement>)

    @Test fun saysWhatARegistryCheckFoundInPlainWords() {
        assertEquals(
            Check(Result.FAILED, "Starts", "It didn’t start with its default settings"),
            one("""{"id":"activates","status":"fail","title":"Activates","subtitle":"start() did not complete"}"""),
        )
    }

    @Test fun keepsTheServersWordingForACheckItHasNoWordsFor() {
        assertEquals(Check(Result.PASSED, "Registers providers", "One or more"), one("""{"id":"plotter-extension","status":"ok","title":"Registers providers","subtitle":"One or more"}"""))
        assertEquals(Check(Result.WARNING, "Security audit", "High severity"), one("""{"id":"audit","status":"warn","title":"Registers providers","subtitle":"High severity"}"""))
    }

    @Test fun doesNotCallACheckWithNothingToJudgeByOrAnAuditThatNeverRanAWarning() {
        assertEquals(Check(Result.UNKNOWN, "Open issues", "Not known"), one("""{"id":"open-issues","status":"warn","title":"Open issues","subtitle":"Unable","unknown":true}"""))
        assertEquals(Result.UNKNOWN, one("""{"id":"audit","status":"warn","title":"Security audit","subtitle":"Audit status unknown"}""").result)
    }

    @Test fun tellsTheRegistrysTestsFromTheServersOwnReadingOfAPackage() {
        fun checks(vararg ids: String) = detail("""{"indicators":{"checks":[${ids.joinToString(",") { """{"id":"$it","status":"ok","title":"","subtitle":""}""" }}]}}""")
        assertTrue(checks("compatible", "audit").isTested)
        assertFalse(checks("documentation", "visual-assets").isTested)
    }

    @Test fun namesAResultTheRegistryHasNoWordForAndCopesWithARunThatListsNoJobs() {
        assertEquals("timed out", jobs("""[{"platform":"macos","node":24,"conclusion":"timed_out"}]""")[0].jobs[0].outcome)
        assertEquals(emptyList<Platform>(), detail("""{"pluginCi":{"status":"ok"}}""").run!!.platforms)
    }

    @Test fun hasSomethingToShowWhenThereAreOnlyNumbersButNotForADateAlone() {
        assertTrue(detail("""{"indicators":{"rawMetrics":{"stars":0}}}""").hasAny)
        assertFalse(detail("""{"indicators":{"checks":[],"rawMetrics":{"lastReleaseDate":"2026-01-02"}}}""").hasAny)
        assertTrue(detail("""{"pluginCi":{"status":"no-run"}}""").hasAny)
        assertFalse(PluginChecks(null).hasAny)
    }

    @Test fun groupsTestJobsByTheComputerTheyRanOn() {
        assertEquals(
            listOf(
                Platform("Linux", listOf(Job("Node 24", "passed"), Job("Node 26", "failed", "https://example.com/1"))),
                Platform("Inside Signal K", listOf(Job("Node 24, Signal K latest", "passed"))),
                Platform("freebsd", listOf(Job("Node 24", "no result"))),
            ),
            jobs(
                """[{"platform":"integration","node":24,"conclusion":"success","server_version":"latest"},{"platform":"freebsd","node":24,"conclusion":null},
                {"platform":"linux-x64","node":26,"conclusion":"failure","job_url":"https://example.com/1"},{"platform":"linux-x64","node":24,"conclusion":"success"}]""",
            ),
        )
    }

    @Test fun saysHowMuchItIsUsedInTheOrderOfThePage() {
        val found = detail("""{"indicators":{"rawMetrics":{"stars":12,"downloadsPerWeek":340,"openIssues":0}}}""")
        assertEquals(listOf("Weekly downloads" to 340L, "GitHub stars" to 12L, "Open issues" to 0L), found.numbers)
        // A run that doesn't say how it went is still a run with nothing to show for it.
        assertTrue(detail("""{"pluginCi":{"jobs":[]}}""").hasAny)
    }

    @Test fun namesAJobByWhatItSaysOfItselfAndKnowsDetailsTheServerHadSaved() {
        assertEquals(listOf(Platform("Linux", listOf(Job("", "passed"), Job("Signal K latest", "passed")))), jobs("""[{"platform":"linux-x64","conclusion":"success"},{"platform":"linux-x64","conclusion":"success","server_version":"latest"}]"""))
        val saved = detail("""{"fromCache":true,"storeAvailable":false,"fetchedAt":"2026-06-01T10:00:00Z"}""")
        assertTrue(saved.isSaved)
        assertEquals("2026-06-01T10:00:00Z", saved.savedAt)
        // Signal K 2.39.0 writes the moment as milliseconds.
        assertEquals("2026-06-01T10:00:00Z", detail("""{"fromCache":true,"storeAvailable":false,"fetchedAt":1780308000000}""").savedAt)
        // What the store just answered, and what was saved while the store can be reached, are as good as new.
        assertTrue(!detail("""{"fromCache":true,"storeAvailable":true}""").isSaved)
        assertTrue(!detail("""{"storeAvailable":false}""").isSaved)
    }
}
