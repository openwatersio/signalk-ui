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

    /** The settings form starts such a switch off and saves it, so turning the plugin on does too. */
    @Test fun startsARequiredSwitchWithNoDefaultOff() {
        val schema = """{"required":["log","relay","nothing"],"properties":{
            "log":{"type":"boolean"},"relay":{"type":"boolean","default":true},"beep":{"type":"boolean"},"nothing":{"type":"boolean","default":null},
            "alarm":{"type":"object","required":["sound"],"properties":{"sound":{"type":"boolean"},"flash":{"type":"boolean"}}}}}"""
        assertEquals("""{"log":false,"relay":true,"nothing":false,"alarm":{"sound":false}}""" to true, start(schema))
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

    @Test fun needsSomeoneWhenARuleHasNoTypeToCheckItFor() {
        assertEquals("""{"host":""}""" to false, start("""{"properties":{"host":{"default":"","minLength":1}}}"""))
        // Any value will do for one that says nothing about it.
        assertEquals("""{"host":""}""" to true, start("""{"properties":{"host":{"default":""}}}"""))
    }

    @Test fun needsSomeoneWhenARuleIsWrittenAsAnOlderDraftDid() {
        assertEquals("""{"port":0}""" to false, start("""{"properties":{"port":{"type":"number","minimum":0,"exclusiveMinimum":true,"default":0}}}"""))
        assertEquals("{}" to false, start("""{"properties":{"host":{"type":"string","required":true}}}"""))
        assertEquals("""{"channels":[1]}""" to false, start("""{"properties":{"channels":{"type":"array","default":[1],"items":false}}}"""))
    }

    @Test fun needsSomeoneWhenAListStartsWithThingsThatHaveSettingsOfTheirOwn() {
        val item = """"items":{"type":"object","properties":{"port":{"type":"number","default":10110}}}"""
        assertEquals("""{"servers":[{}]}""" to false, start("""{"properties":{"servers":{"type":"array","default":[{}],$item}}}"""))
        assertEquals("""{"servers":[]}""" to true, start("""{"properties":{"servers":{"type":"array",$item}}}"""))
        assertEquals("""{"paths":["a"]}""" to true, start("""{"properties":{"paths":{"type":"array","default":["a"],"items":{"type":"string"}}}}"""))
    }
}
