package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test

class ServerLogTest {
    private fun line(text: String) = LogLine("10:00", text)

    @Test fun readsALineWithoutTheColorsOfATerminal() {
        val line = LogLine.of(Json.parseToJsonElement("""{"ts":"2026-06-01T10:00:00.000Z","row":"\u001b[31msignalk-tides\u001b[0m failed  ","isError":true}"""))
        assertEquals(LogLine("2026-06-01T10:00:00.000Z", "signalk-tides failed", isError = true), line)
        assertEquals(LogLine("", ""), LogLine.of(Json.parseToJsonElement("{}")))
    }

    @Test fun findsTheLinesLabeledWithAPluginsPackageOrItsOwnId() {
        val log = listOf(
            "signalk-tides started", "tides: reading", "Tides: READING", "[tides] ok", "signalk-tides-extra started", "my/tides/path", "hightides rising",
            "at Object.start (node_modules/@signalk/charts-plugin/index.js)", "@signalk/charts-plugin: 3 charts", "wind started",
        ).map(::line)
        assertEquals(listOf("signalk-tides started", "tides: reading", "Tides: READING", "[tides] ok"), log.about("signalk-tides", "tides").map { it.text })
        // A scoped name has signs that mean something in a pattern. Inside a path it is no label.
        assertEquals(listOf("@signalk/charts-plugin: 3 charts"), log.about("@signalk/charts-plugin", null).map { it.text })
        assertEquals(emptyList<LogLine>(), log.about("@signalk/charts", null))
        assertEquals(emptyList<String>(), log.about("signalk-wind", null))
    }
}
