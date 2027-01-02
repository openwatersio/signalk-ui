package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Test

class PluginSettingsTest {
    private fun of(schema: String, more: String = "") = PluginSettings.of(Json.parseToJsonElement("""{"id":"tides","schema":$schema$more}"""))

    @Test fun aPluginWithoutSettingsHasNone() {
        assertEquals(PluginSettings.NONE, of("{}"))
        assertEquals(PluginSettings.NONE, of("""{"type":"object","properties":{}}"""))
        assertEquals(PluginSettings.NONE, PluginSettings.of(null))
    }

    @Test fun theAppDrawsTextNumbersSwitchesChoicesAndGroupsOfThem() {
        val schema = """{"type":"object","title":"Tides","required":["host"],"properties":{
            "host":{"type":"string","title":"Host","minLength":1,"pattern":"^[a-z.]+$"},
            "token":{"type":"string","format":"password"},
            "port":{"type":"integer","default":10110,"minimum":1,"maximum":65535},
            "on":{"type":"boolean","default":true},
            "level":{"type":"string","enum":["info","debug"]},
            "unit":{"type":"string","oneOf":[{"const":"m","title":"Meters"},{"const":"ft","title":"Feet"}]},
            "log":{"type":"object","title":"Log","properties":{"keep":{"type":"number","description":"Days"}}}}}"""
        assertEquals(PluginSettings.FORM, of(schema))
        // Plugins often leave out that their settings are an object.
        assertEquals(PluginSettings.FORM, of("""{"properties":{"host":{"type":"string"}}}"""))
    }

    @Test fun theWebUIShowsWhatThePluginDrawsItselfOrSaysInAWayTheFormDoesNot() {
        val host = """"host":{"type":"string"}"""
        assertEquals(PluginSettings.WEB, of("""{"properties":{$host}}""", ""","keywords":["signalk-plugin-configurator"]"""))
        assertEquals(PluginSettings.WEB, of("""{"properties":{$host}}""", ""","uiSchema":{"host":{"ui:widget":"textarea"}}"""))
        for (setting in listOf(
            """{"type":"array","items":{"type":"string"}}""", """{"${'$'}ref":"#/definitions/host"}""", """{"type":["string","null"]}""", """{"type":"string","format":"uri"}""",
            """{"type":"number","multipleOf":5}""", """{"type":"object"}""", """{"type":"object","properties":{"a":{"type":"string"}},"default":{"a":"b"}}""",
            """{"oneOf":[{"type":"string"},{"type":"number"}]}""", """{"type":"string","const":"x"}""", """{"title":"Anything"}""",
        )) assertEquals(setting, PluginSettings.WEB, of("""{"properties":{$host,"other":$setting}}"""))
        for (more in listOf(""""dependencies":{"host":["port"]}""", """"allOf":[{"required":["host"]}]""", """"patternProperties":{"^x":{"type":"string"}}""", """"additionalProperties":{"type":"string"}""")) {
            assertEquals(more, PluginSettings.WEB, of("""{"properties":{$host},$more}"""))
        }
    }
}
