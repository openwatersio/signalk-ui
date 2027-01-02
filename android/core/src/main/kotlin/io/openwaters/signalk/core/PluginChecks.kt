package io.openwaters.signalk.core

import java.net.URI
import java.time.Instant
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

/**
 * What automatic tests found out about a plugin, from the server's answer about it. The web's is src/plugins/checks.ts.
 */
class PluginChecks(detail: JsonElement?) {
    enum class Result(val word: String) { PASSED("passed"), WARNING("warning"), FAILED("failed"), UNKNOWN("unknown") }

    /** One check, in plain words. */
    data class Check(val result: Result, val title: String, val line: String)

    /** One test job, with where its log is when that is a web page. */
    data class Job(val label: String, val outcome: String, val url: String? = null) {
        /** `passed`, `failed`, or neither, with why in [outcome]. */
        val result get() = when (outcome) {
            "passed" -> Result.PASSED
            "failed" -> Result.FAILED
            else -> Result.UNKNOWN
        }
    }

    /** The jobs of one test run on one kind of computer. */
    data class Platform(val name: String, val jobs: List<Job>)

    /** The author's own tests of the published version, when they use the registry's shared workflow. */
    data class Run(val status: String, val runUrl: String?, val commitUrl: String?, val testedAt: String?, val platforms: List<Platform>)

    private val raw = detail["indicators"]["checks"].array.orEmpty()

    val checks: List<Check> = raw.map { check ->
        val id = check["id"].string.orEmpty()
        val status = check["status"].string
        val words = WORDS[id]
        val title = words?.title ?: check["title"].string.orEmpty()
        val subtitle = check["subtitle"].string.orEmpty()
        // The registry sends an audit it couldn't run as a warning.
        if (check["unknown"].bool == true || (id == "audit" && subtitle.contains("unknown", ignoreCase = true))) Check(Result.UNKNOWN, title, "Not known")
        else Check(
            when (status) {
                "ok" -> Result.PASSED
                "warn" -> Result.WARNING
                "fail" -> Result.FAILED
                else -> Result.UNKNOWN
            },
            title,
            when (status) {
                "ok" -> words?.ok
                "warn" -> words?.warn
                "fail" -> words?.fail
                else -> null
            } ?: subtitle,
        )
    }

    /** Whether these come from the registry's tests. Without them the server judges the package by its description alone. */
    val isTested = raw.any { it["id"].string == "compatible" }

    val run: Run? = (detail["pluginCi"] as? JsonObject)?.let { ci ->
        Run(ci["status"].string.orEmpty(), webAddress(ci["workflow_run_url"].string), webAddress(ci["commit_url"].string), ci["tested_at"].string, byPlatform(ci["jobs"].array.orEmpty()))
    }

    /** How much it is used, in the order the page shows it, with what each is called. */
    val numbers: List<Pair<String, Long>> = detail["indicators"]["rawMetrics"].let { metrics ->
        listOf("Weekly downloads" to "downloadsPerWeek", "GitHub stars" to "stars", "Contributors" to "contributors", "Open issues" to "openIssues")
            .mapNotNull { (label, key) -> metrics[key].number?.let { label to it.toLong() } }
    }

    /** Whether there is anything to show: checks, the author's test results, or how much the plugin is used. */
    val hasAny get() = raw.isNotEmpty() || run != null || numbers.isNotEmpty()

    private class Words(val title: String, val ok: String? = null, val warn: String? = null, val fail: String? = null)

    /** Whether the server couldn't reach the store and answered from what it had saved, which may be out of date. */
    val isSaved: Boolean = detail["fromCache"].bool == true && detail["storeAvailable"].bool == false
    /** When it saved that. Signal K 2.39.0 writes it as milliseconds, and a day written out is read too. */
    val savedAt: String? = detail["fetchedAt"].let { at -> at.string ?: at.number?.let { Instant.ofEpochMilli(it.toLong()).toString() } }

    companion object {
        // The registry words its checks for plugin authors. Checks it adds later keep its wording.
        private val WORDS = mapOf(
            "compatible" to Words("Installs", ok = "npm installed it without errors", fail = "npm couldn’t install it"),
            "loads" to Words("Loads", ok = "Signal K can load it", fail = "Signal K couldn’t load it", warn = "Not tried, because it didn’t install"),
            "activates" to Words("Starts", ok = "It starts with its default settings", fail = "It didn’t start with its default settings", warn = "Not tried, because it didn’t load"),
            "webapp" to Words("App only", ok = "Nothing runs on the server, so there is nothing to load or start"),
            "tested" to Words("Its own tests", ok = "It has tests, and they pass", fail = "It has tests, and they fail", warn = "It has no tests of its own"),
            "audit" to Words("Security audit"),
            "has-providers" to Words("Serves other plugins", ok = "It offers something others can use, such as weather, charts or history"),
        )

        private val PLATFORMS = linkedMapOf(
            "linux-x64" to "Linux", "linux-arm64" to "Linux on ARM, such as a Raspberry Pi", "armv7-cerbo" to "Victron Cerbo", "macos" to "macOS", "windows" to "Windows",
            "integration" to "Inside Signal K",
        )

        private val OUTCOMES = mapOf("success" to "passed", "failure" to "failed", "skipped" to "skipped", "cancelled" to "cancelled", "in_progress" to "still running")

        /** An address that opens as a web page, or nothing. */
        /** An address that is a web page on some computer, as the web's `webAddress` has it. Anything else is no link. */
        fun webAddress(address: String?) = address?.takeIf { WEB.containsMatchIn(it) && runCatching { URI(it).host }.getOrNull() != null }
            // Android finds a browser by the scheme as written, in small letters.
            ?.let { it.substringBefore("://").lowercase() + "://" + it.substringAfter("://") }
        private val WEB = Regex("^https?://", RegexOption.IGNORE_CASE)

        /** The jobs of one test run, by the kind of computer they ran on, in the order of the list above. */
        fun byPlatform(jobs: List<JsonElement>): List<Platform> {
            val order = PLATFORMS.keys.toList()
            fun rank(platform: String) = order.indexOf(platform).let { if (it < 0) order.size else it }
            return jobs.sortedWith(compareBy({ rank(it["platform"].string.orEmpty()) }, { it["node"].number?.toDouble() ?: 0.0 }))
                .groupBy { it["platform"].string.orEmpty() }
                .map { (platform, found) ->
                    Platform(
                        PLATFORMS[platform] ?: platform,
                        found.map { job ->
                            val conclusion = job["conclusion"].string
                            Job(
                                listOfNotNull(job["node"].number?.let { "Node ${it.toLong()}" }, job["server_version"].string?.takeIf { it.isNotEmpty() }?.let { "Signal K $it" }).joinToString(", "),
                                // GitHub has more conclusions than the registry lists, such as `timed_out`.
                                if (conclusion == null) "no result" else OUTCOMES[conclusion] ?: conclusion.replace('_', ' '),
                                webAddress(job["job_url"].string),
                            )
                        },
                    )
                }
        }
    }
}
