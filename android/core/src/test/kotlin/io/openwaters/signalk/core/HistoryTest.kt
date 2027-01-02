package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The cases of the web's src/pages/HistoryPage.test.tsx, and what its page says in the states those leave out. */
class HistoryTest {
    private fun influx(data: String, more: String = "") = """{"id":"influx","packageName":"@signalk/influx","name":"InfluxDB","version":"1.0.0","data":$data$more}"""
    private val on = influx("""{"enabled":true,"configuration":{}}""")
    private val off = influx("""{"enabled":false,"configuration":{}}""")

    /** @param plugins nothing until the server has said what is installed. */
    private fun choice(ids: List<String>, plugins: String?, chosen: String? = "influx", isAvailable: Boolean = false): HistoryChoice {
        val data = """{"ids":[${ids.joinToString { "\"$it\"" }}]${ids.firstOrNull()?.let { ""","defaultId":"$it"""" }.orEmpty()}${chosen?.let { ""","configuredId":"$it"""" }.orEmpty()},"configuredAvailable":$isAvailable}"""
        val history = Housekeeping().hear(Json.parseToJsonElement("""{"type":"HISTORYPROVIDERS","data":$data}""")).history!!
        val installed = plugins?.let { Plugins().withLists(Json.parseToJsonElement("[$it]"), Json.parseToJsonElement("[]")).installed }
        return HistoryChoice(history, installed.orEmpty(), isListKnown = installed != null)
    }

    @Test fun isUnknownUntilTheServerSays() = assertNull(Housekeeping().history)

    @Test fun countsWhatTheServerSaysAlsoWhenItSaysTheSameAgain() {
        val event = Json.parseToJsonElement("""{"type":"HISTORYPROVIDERS","data":{"ids":["influx"],"defaultId":"influx","configuredAvailable":true}}""")
        val once = Housekeeping().hear(event)
        assertEquals(listOf(1, 2), listOf(once, once.hear(event)).map { it.history?.events })
    }

    @Test fun saysToEnableTheChosenPluginOnlyWhenItIsDisabled() {
        val choice = choice(emptyList(), off)
        assertEquals("InfluxDB isn’t running", choice.noneTitle)
        assertEquals("Enable it to get history back. No other installed plugin keeps history.", choice.noneText)
        assertEquals("@signalk/influx", choice.missing?.plugin?.id)
    }

    @Test fun leadsToThePageOfOneThatIsEnabledAndKeepsNothing() {
        val choice = choice(emptyList(), on)
        assertEquals("InfluxDB isn’t keeping history", choice.noneTitle)
        assertEquals("No other installed plugin keeps history.", choice.noneText)
        assertEquals("@signalk/influx", choice.missing?.plugin?.id)
    }

    @Test fun saysWhatStandsInForIt() {
        assertEquals("InfluxDB isn’t keeping history, so parquet is in use for now.", choice(listOf("parquet"), on).standIn)
        assertEquals("InfluxDB isn’t running, so parquet is in use for now. InfluxDB takes over when it’s enabled.", choice(listOf("parquet"), off).standIn)
        assertEquals("The chosen plugin isn’t installed, so parquet is in use for now. Choose one to keep.", choice(listOf("parquet"), "").standIn)
        assertNull(choice(listOf("influx"), on, isAvailable = true).standIn)
    }

    @Test fun givesNoAdviceUntilItKnowsWhetherThePluginIsEnabled() {
        val choice = choice(emptyList(), plugins = null)
        assertEquals("influx isn’t keeping history", choice.noneTitle)
        assertEquals("No other installed plugin keeps history.", choice.noneText)
        assertNull(choice.missing?.plugin)
    }

    @Test fun doesNotSayToEnableOneThatNeedsItsSettingsFirst() {
        val choice = choice(emptyList(), influx("{}", ""","schema":{"type":"object","properties":{"url":{"type":"string"}}}"""))
        assertEquals("No other installed plugin keeps history.", choice.noneText)
        assertEquals("@signalk/influx", choice.missing?.plugin?.id)
    }

    @Test fun waitsForOneThatIsStarting() {
        assertTrue(choice(emptyList(), on, isAvailable = true).isStarting)
        assertFalse(choice(listOf("influx"), on, isAvailable = true).isStarting)
        assertFalse(choice(emptyList(), on).isStarting)
    }

    @Test fun asksForAPluginWhenNoneIsChosenOrTheChosenOneIsGone() {
        for (choice in listOf(choice(emptyList(), on, chosen = null), choice(emptyList(), ""))) {
            assertEquals("Nothing is keeping history", choice.noneTitle)
            assertEquals("Install a plugin that keeps history, and enable it.", choice.noneText)
            assertNull(choice.missing?.plugin)
        }
    }

    @Test fun thereIsNothingToChangeWithOneUnlessItStandsIn() {
        assertFalse(choice(listOf("influx"), on, isAvailable = true).canChange)
        assertTrue(choice(listOf("influx", "parquet"), on, isAvailable = true).canChange)
        assertTrue(choice(listOf("parquet"), on).canChange)
        assertEquals(listOf("InfluxDB", "parquet"), choice(listOf("influx", "parquet"), on, isAvailable = true).providers.map { it.name })
    }

    @Test fun knowsWhichServersSayWhoKeepsHistory() {
        assertEquals(listOf(true, false, true, true, true), listOf(null, "2.30.1", "2.31.0-beta.1", "2.38.2", "3.0.0").map(BoatSettings::saysWhoKeepsHistory))
    }
}
