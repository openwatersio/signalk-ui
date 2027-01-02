package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.sin

class HistoryTest {
    private val wind = GraphLine("environment.wind.speedTrue")
    private val question = HistoryQuestion(listOf(wind), 3600.0)
    private val now = Instant.parse("2026-01-01T00:00:00Z").toEpochMilli().toDouble()

    private fun past(newest: Double?, answer: String? = null, seen: SeenValues = SeenValues(), question: HistoryQuestion = this.question) =
        GraphPast.of(question, listOf(newest), now, seen, answer?.let { question.read(Json.parseToJsonElement(it)) }).lines[0]

    @Test fun asksOnceForAllTheLines() = assertEquals(
        "/signalk/v2/api/history/values?paths=environment.wind.speedTrue%3Aaverage%2Cenvironment.wind.speedTrue%3Amin%2C" +
            "environment.wind.speedTrue%3Amax%2Ca.b%3Aaverage%7Cn2k.1%2B2&duration=3600&resolution=30",
        HistoryQuestion(listOf(wind, GraphLine("a.b", "n2k.1+2")), 3600.0).path,
    )

    @Test fun drawsWhatTheServerKeptAndWhatWasSeenSince() {
        val seen = SeenValues()
        for ((value, ago) in listOf(1.0 to 3_500_000, 4.0 to 60_000, 8.0 to 50_000)) seen.note(value, wind, now - ago)
        val named = listOf("average", "min", "max").joinToString { """{"path": "environment.wind.speedTrue", "method": "$it"}""" }
        val line = past(7.0, """{"values": [$named], "data": [["2025-12-31T23:01:40Z", 5, 3, 9]]}""", seen)
        assertEquals(listOf(120, 7.0, 7.0), listOf(line.average.size, line.average.last(), line.max!!.last()))
        // The newest stretch is still going, so the ones before it are two and a minute back.
        assertEquals(listOf(6.0, 4.0, 8.0), listOf(line.average[117], line.min!![117], line.max[117]))
        // The server's average counts, and the least and the most are of everything known.
        val old = line.average.indexOfFirst { it != null }
        assertEquals(listOf(5.0, 1.0, 9.0), listOf(line.average[old], line.min[old], line.max[old]))
    }

    @Test fun aColumnThatIsNotWhatWasAskedHasNothing() {
        val path = "environment.wind.speedTrue"
        for (named in listOf(""""path": "other", "method": "average"""", """"path": "$path", "method": "max"""", """"path": "$path", "method": "average", "${'$'}source": "a"""")) {
            assertTrue(named, past(null, """{"values": [{$named}], "data": [["2025-12-31T23:30:00Z", 5]]}""").average.all { it == null })
        }
        assertTrue(past(null, "\"<html>\"").average.all { it == null })
    }

    @Test fun averagesAnAngleAsADirection() {
        val heading = GraphLine("navigation.headingTrue", isAngle = true)
        val seen = SeenValues()
        for (angle in listOf(359.0, 1.0)) seen.note(Math.toRadians(angle), heading, now - 60_000)
        val average = past(null, seen = seen, question = HistoryQuestion(listOf(heading), 3600.0)).average[117]!!
        assertTrue(abs(sin(average)) < 1e-9 && cos(average) > 0)
    }

    @Test fun forgetsWhatIsOlderThanAWeek() {
        val day = 86_400_000.0
        val seen = SeenValues()
        for (at in listOf(0.0, 8 * day)) seen.note(1.0, wind, at)
        assertEquals(List(8) { null } + 1.0, seen.stretches(wind, 0.0, day, 9).map { it.give(Aggregate.AVERAGE, isAngle = false) })
    }
}
