package io.openwaters.signalk.server

import io.openwaters.signalk.core.GraphLine
import io.openwaters.signalk.core.GraphPast
import io.openwaters.signalk.core.HistoryAnswer
import io.openwaters.signalk.core.HistoryQuestion
import io.openwaters.signalk.core.SeenValues
import io.openwaters.signalk.core.get
import io.openwaters.signalk.core.string
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.serialization.json.JsonElement
import java.io.IOException
import kotlin.time.Duration.Companion.milliseconds

/** The least time between two questions about one graph. */
private const val ASK_EVERY_MS = 60_000L
/** What a server answers that has no History API, or no provider behind it. */
private val NO_HISTORY = setOf(404, 501)

/** The past of the values that graphs show: what the server kept of them, and what this device has seen. */
class History(private val now: () -> Long = { System.nanoTime() / 1_000_000 }, private val ask: suspend (String) -> JsonElement) {
    private val _answers = MutableStateFlow(emptyMap<HistoryQuestion, HistoryAnswer>())
    /** What the server's History API answered, by what was asked of it. */
    val answers: StateFlow<Map<HistoryQuestion, HistoryAnswer>> = _answers.asStateFlow()
    private val seen = SeenValues()
    /** When each was last asked, by [now]. */
    private val asked = mutableMapOf<HistoryQuestion, Long>()
    /** Counts the boats and the people it was for, since an answer for one isn't for the next. */
    private var era = 0
    private val _provider = MutableStateFlow<String?>(null)
    /** The plugin that answers, once the server has told an admin, and empty when it has none. */
    val provider: StateFlow<String?> = _provider.asStateFlow()

    /** Notes what a graph's line is now, for the time the server keeps nothing of. */
    fun note(value: Double, line: GraphLine) = seen.note(value, line, System.currentTimeMillis().toDouble())

    /** The past of a graph's lines at a time in milliseconds. */
    fun past(question: HistoryQuestion, newest: List<Double?>, now: Long, answer: HistoryAnswer?) =
        GraphPast.of(question, newest, now.toDouble(), seen, answer)

    /** Keeps the server's history of a graph current until it is cancelled, or the server says that it keeps none. */
    suspend fun follow(question: HistoryQuestion) {
        if (question.provider == "") return
        val before = synchronized(asked) { era }
        while (true) {
            val wait = synchronized(asked) {
                if (era != before) return
                waitFor(question).also { if (it <= 0) asked[question] = now() }
            }
            if (wait > 0) {
                // Another graph of the same may have asked by then.
                delay(wait.milliseconds)
                continue
            }
            try {
                val answer = question.read(ask(question.path))
                synchronized(asked) { if (era == before) _answers.update { it + (question to answer) } }
            } catch (error: CancellationException) {
                synchronized(asked) { if (era == before) asked -= question }
                throw error
            } catch (error: ServerError) {
                if (error.status in NO_HISTORY) return
            } catch (_: IOException) {
                // It can pass, and the next answer may come.
            }
        }
    }

    /** How long until it may be asked again, in milliseconds. */
    private fun waitFor(question: HistoryQuestion) = asked[question]?.let { it + maxOf(ASK_EVERY_MS, question.step.toLong()) - now() } ?: 0

    /** Hears which providers the server has. */
    internal fun hear(providers: JsonElement?) { _provider.value = providers["defaultId"].string.orEmpty() }

    internal fun forget() = synchronized(asked) {
        era++
        seen.clear()
        asked.clear()
        _answers.value = emptyMap()
        _provider.value = null
    }

    companion object {
        /** Of no boat: nothing was kept or seen. */
        val NONE = History { throw IOException() }
    }
}
