package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test

class PluginStartTest {
    private fun start(schema: String?) = PluginStart.of(schema?.let(Json::parseToJsonElement)).let { it.configuration.text to it.isComplete }

    @Test fun aPluginWithoutSettingsStartsWithNone() {
        assertEquals("{}" to true, start(null))
        assertEquals("{}" to true, start("""{"type":"object","properties":{}}"""))
    }

    @Test fun fillsInTheDefaultsAndAnEmptyListForEachList() {
        val schema = """{"properties":{
            "port":{"type":"number","default":10110,"minimum":1},
            "name":{"type":"string"},
            "paths":{"type":"array","items":{"type":"string"}},
            "log":{"type":"object","properties":{"level":{"type":"string","enum":["info","debug"],"default":"info"}}},
            "spare":{"type":"object","properties":{"note":{"type":"string"}}},
            "nothing":{"type":"string","default":null}}}"""
        assertEquals("""{"port":10110,"paths":[],"log":{"level":"info"}}""" to true, start(schema))
    }

    @Test fun needsSomeoneWhenARequiredSettingHasNoDefault() {
        assertEquals("{}" to false, start("""{"type":"object","required":["host"],"properties":{"host":{"type":"string"}}}"""))
        assertEquals("""{"login":{}}""" to false, start("""{"required":["login"],"properties":{"login":{"type":"object","required":["user"],"properties":{"user":{"type":"string"}}}}}"""))
        // Nobody could fill in one that isn't described.
        assertEquals("{}" to true, start("""{"type":"object","required":["ghost"],"properties":{}}"""))
    }

    @Test fun needsSomeoneWhenADefaultBreaksItsOwnRule() {
        assertEquals(false, start("""{"properties":{"port":{"type":"integer","default":0,"minimum":1}}}""").second)
        assertEquals(false, start("""{"properties":{"name":{"type":"string","default":"","minLength":1}}}""").second)
        assertEquals(false, start("""{"properties":{"unit":{"type":"string","default":"x","enum":["a","b"]}}}""").second)
        assertEquals(false, start("""{"properties":{"list":{"type":"array","minItems":1}}}""").second)
        assertEquals(false, start("""{"properties":{"port":{"type":"number","default":"8080"}}}""").second)
    }

    @Test fun needsSomeoneWhenTheSchemaHasARuleItDoesNotCheck() {
        assertEquals(false, start("""{"properties":{"kind":{"oneOf":[{"const":"a"},{"const":"b"}]}}}""").second)
        assertEquals(false, start("""{"properties":{"a":{"type":"string"}},"dependencies":{"a":["b"]}}""").second)
        assertEquals(false, start("""{"properties":{"list":{"type":"array","items":{"${'$'}ref":"#/definitions/item"}}}}""").second)
        assertEquals(false, start("""{"properties":{"mail":{"type":"string","format":"email","default":"a@b.c"}}}""").second)
    }
}
