package io.openwaters.signalk.server

import io.openwaters.signalk.core.GraphLine
import io.openwaters.signalk.core.HistoryQuestion
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import kotlin.time.Duration.Companion.seconds

/** How a graph's past is asked for, and when it isn't again. */
class HistoryTest {
    private val line = GraphLine("a")
    private val question = HistoryQuestion(listOf(line), 3600.0)
    private val answer = Json.parseToJsonElement("""{"values": [{"path": "a", "method": "average"}], "data": []}""")

    /** A minute has passed by every look at the clock. */
    private fun history(ask: suspend (String) -> JsonElement): History {
        var clock = 0L
        return History(now = { clock += 60_000; clock }, ask = ask)
    }

    private fun <T> within(what: suspend kotlinx.coroutines.CoroutineScope.() -> T) = runBlocking { withTimeout(10.seconds) { what() } }

    @Test fun asksAServerWithoutHistoryOnce() = within {
        for (status in listOf(404, 501)) {
            var asked = 0
            history { asked++; throw ServerError(status, "No") }.follow(question)
            assertEquals(1, asked)
        }
    }

    @Test fun asksAgainAfterAFailureThatCanPassAndKeepsWhatItHad() = within {
        var asked = 0
        val history = history {
            when (++asked) { 1 -> answer; 2 -> throw IOException(); 3 -> throw ServerError(500, "Busy"); else -> throw ServerError(404, "Gone") }
        }
        history.follow(question)
        assertEquals(4, asked)
        assertEquals(setOf(question), history.answers.value.keys)
    }

    @Test fun asksAgainWhenAProviderStartsAndNotWithoutOne() = within {
        val asked = mutableListOf<String>()
        val history = history { asked += it; throw ServerError(501, "No provider") }
        fun question() = question.copy(provider = history.provider.value)
        history.follow(question())
        history.hear(Json.parseToJsonElement("""{"ids": [], "defaultId": null}"""))
        history.follow(question())
        assertEquals(1, asked.size)
        history.hear(Json.parseToJsonElement("""{"ids": ["lake"], "defaultId": "lake"}"""))
        history.follow(question())
        assertEquals(2, asked.size)
        assertEquals(asked[0], asked[1])
    }

    @Test fun twoGraphsOfTheSameAskAsOne() = within {
        for (takes in listOf(0L, 150L)) {
            var (asked, onTheirWay) = 0 to 0
            val history = History(askEvery = 100) {
                asked++
                assertEquals("on their way", 1, ++onTheirWay)
                delay(takes)
                onTheirWay--
                answer
            }
            val following = List(2) { launch { history.follow(question.copy(span = 1.0)) } }
            delay(350)
            following.forEach { it.cancelAndJoin() }
            // At the start and after each pause, and fewer on a busy machine.
            assertTrue("$asked", asked in 1..4)
        }
    }

    @Test fun anAnswerForTheLastBoatIsNotForTheNext() = within {
        val (isAsked, goesOn) = CompletableDeferred<Unit>() to CompletableDeferred<Unit>()
        val history = history { isAsked.complete(Unit); goesOn.await(); answer }
        history.note(5.0, line)
        val following = launch { history.follow(question) }
        isAsked.await()
        history.forget()
        goesOn.complete(Unit)
        following.join()
        assertTrue(history.answers.value.isEmpty())
        assertTrue(history.past(question, listOf(null), System.currentTimeMillis(), null).lines[0].average.all { it == null })
    }
}
