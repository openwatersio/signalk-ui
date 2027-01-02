package io.openwaters.signalk.pages

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row as Line
import androidx.compose.foundation.layout.size
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import io.openwaters.signalk.ListPage
import io.openwaters.signalk.Loading
import io.openwaters.signalk.Message
import io.openwaters.signalk.R
import io.openwaters.signalk.Row
import io.openwaters.signalk.core.PluginChecks
import io.openwaters.signalk.group
import io.openwaters.signalk.server.Session
import io.openwaters.signalk.server.pluginDetail
import io.openwaters.signalk.single
import java.io.IOException
import java.text.DateFormat
import java.text.NumberFormat
import java.time.Instant
import java.util.Date

private const val REGISTRY = "https://signalk.org/signalk-plugin-registry/"
private const val FOR_AUTHORS = "https://demo.signalk.org/documentation/develop/plugins/publishing.html#ci-test-results-in-the-app-store"

/** What automatic tests found out about a plugin. The web's is src/pages/ChecksPage.tsx. */
@Composable
fun PluginChecksPage(session: Session, id: String, onBack: () -> Unit) {
    AdminsOnly(session, onBack)
    val state by session.plugins.collectAsStateWithLifecycle()
    val store by session.catalog.collectAsStateWithLifecycle()
    val name = (state.plugins.all.find { it.id == id } ?: store.catalog?.all?.find { it.id == id })?.name ?: id
    var tries by remember { mutableIntStateOf(0) }
    var checks by remember { mutableStateOf<Result<PluginChecks>?>(null) }
    LaunchedEffect(id, tries) {
        checks = null
        checks = try {
            Result.success(PluginChecks(session.pluginDetail(id)))
        } catch (error: IOException) {
            Result.failure(error)
        }
    }
    PluginCheckList(name, checks, onBack) { tries++ }
}

@Composable
internal fun PluginCheckList(name: String, checks: Result<PluginChecks>?, onBack: () -> Unit, onRetry: () -> Unit) {
    val browser = LocalUriHandler.current
    // A device without a browser has nowhere to open it.
    val open = { url: String -> try { browser.openUri(url) } catch (_: IllegalArgumentException) {} }
    val found = checks?.getOrNull()
    ListPage("Checks", onBack) {
        when {
            checks == null -> item { Loading() }
            found == null -> item {
                Message("Couldn’t load the details", wordsFor(checks.exceptionOrNull() as? IOException ?: IOException()), Modifier.fillParentMaxHeight(0.7f)) {
                    FilledTonalButton(onRetry) { Text("Try again") }
                }
            }
            !found.hasAny -> item { Message("No checks", "Nothing has tested $name automatically.", Modifier.fillParentMaxHeight(0.7f)) }
            else -> {
                // Under what the details are about.
                val saved = savedNotice(found)?.let { "\n\n$it" }.orEmpty()
                val lead = (if (found.isTested || found.run != null) "What the Signal K plugin registry found when it tried $name: whether it works, not whether it suits your boat."
                else "The Signal K plugin registry hasn’t tried $name yet. This is what Signal K can tell from its package alone, which says little about whether it works.") + saved
                if (found.checks.isNotEmpty()) group(found.checks, footer = lead) { check, index ->
                    Row(check.title, index, found.checks.size, leading = { Mark(check.result) }, line = { Text(check.line) })
                } else single(footer = lead) { Row("Signal K plugin registry", onClick = { open(REGISTRY) }, icon = R.drawable.ic_external) }
                if (found.checks.isNotEmpty()) single { Row("Signal K plugin registry", onClick = { open(REGISTRY) }, icon = R.drawable.ic_external) }
                found.run?.let { run -> tests(run, open) }
                if (found.numbers.isNotEmpty()) group(found.numbers, "Statistics", "How much it’s used says little about how good it is.") { (label, count), index ->
                    Row(label, index, found.numbers.size, value = { Text(NumberFormat.getIntegerInstance().format(count)) })
                }
            }
        }
    }
}

/** The author's own tests, on each kind of computer Signal K runs on. */
private fun androidx.compose.foundation.lazy.LazyListScope.tests(run: PluginChecks.Run, onOpen: (String) -> Unit) {
    val title = "The author’s tests"
    when {
        run.status == "in-progress" -> single(title) { Row("The tests of this version are still running.", onClick = run.runUrl?.let { { onOpen(it) } }) }
        run.status != "ok" -> group(listOf(false, true), title) { isLink, index ->
            if (isLink) Row("How authors add them", index, 2, { onOpen(FOR_AUTHORS) }, icon = R.drawable.ic_external)
            else Row("There are no results for this version from tests on different kinds of computer.", index, 2)
        }
        else -> {
            val on = run.testedAt?.let { runCatching { DateFormat.getDateInstance(DateFormat.LONG).format(Date.from(Instant.parse(it))) }.getOrNull() }
            if (run.platforms.isEmpty()) single(title, footer = on?.let { "Run on $it." }) { Row("The tests ran, but none of them reported a result.") }
            else group(run.platforms, title, footer = on?.let { "Run on $it." }) { platform, index ->
                Row(platform.name, index, run.platforms.size, line = {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        for (job in platform.jobs) Line(
                            // A job's own log, where it has one.
                            job.url?.let { Modifier.clickable(role = Role.Button) { onOpen(it) } } ?: Modifier,
                            horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Mark(job.result, 18)
                            Text(job.label + if (job.result == PluginChecks.Result.UNKNOWN) ", ${job.outcome}" else "")
                        }
                    }
                })
            }
            val links = listOfNotNull(run.runUrl?.let { "Run" to it }, run.commitUrl?.let { "This code" to it })
            if (links.isNotEmpty()) group(links) { (label, url), index -> Row(label, index, links.size, { onOpen(url) }, icon = R.drawable.ic_external) }
        }
    }
}

/** How a check went, in a shape as well as a color. */
@Composable
private fun Mark(result: PluginChecks.Result, size: Int = 24) = Icon(
    painterResource(
        when (result) {
            PluginChecks.Result.PASSED -> R.drawable.ic_check
            PluginChecks.Result.WARNING -> R.drawable.ic_warning
            PluginChecks.Result.FAILED -> R.drawable.ic_close
            PluginChecks.Result.UNKNOWN -> R.drawable.ic_info
        },
    ),
    result.word, Modifier.size(size.dp),
    tint = when (result) {
        PluginChecks.Result.FAILED -> MaterialTheme.colorScheme.error
        PluginChecks.Result.PASSED -> MaterialTheme.colorScheme.onSurface
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    },
)

/** The web's words for details the server couldn't ask the store for and had saved. Nothing when they are new. */
internal fun savedNotice(checks: PluginChecks): String? {
    if (!checks.isSaved) return null
    val on = checks.savedAt?.let { DateFormat.getDateInstance(DateFormat.LONG).format(Date(it)) }
    return "The plugin store can’t be reached. These details were saved ${if (on != null) "on $on" else "earlier"} and may be out of date."
}

/** A day as the store writes it, the way the person reads one. Nothing for what isn't a day. */
internal fun longDate(written: String) = runCatching { DateFormat.getDateInstance(DateFormat.LONG).format(Date.from(Instant.parse(written))) }.getOrNull()
