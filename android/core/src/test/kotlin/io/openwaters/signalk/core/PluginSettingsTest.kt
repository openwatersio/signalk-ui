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
            "side":{"type":"string","default":null,"oneOf":[{"const":"port"},{"const":"starboard"}]},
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
            """{"${'$'}ref":"#/definitions/host"}""", """{"type":["string","null"]}""", """{"type":"string","format":"uri"}""",
            """{"type":"number","multipleOf":5}""", """{"type":"object"}""", """{"type":"object","properties":{"a":{"type":"string"}},"default":{"a":"b"}}""",
            """{"oneOf":[{"type":"string"},{"type":"number"}]}""", """{"type":"string","const":"x"}""", """{"title":"Anything"}""",
            // Rules the form doesn't check for a choice, choices that can't be told apart, and none to choose from.
            """{"type":"integer","enum":[0,80],"minimum":1}""", """{"type":"string","enum":["a","bb"],"minLength":2}""", """{"type":"string","enum":[]}""",
            """{"type":"string","oneOf":[{"const":"a"},{"const":"a"}]}""", """{"type":"number","minimum":0,"exclusiveMinimum":true}""",
            // A choice of null, which the form takes for a setting nobody filled in.
            """{"enum":[null,"auto"]}""", """{"oneOf":[{"const":null,"title":"None"},{"const":"auto","title":"Auto"}]}""",
            // A group that must be there, that needs something once it is, or that says what it is for.
            """{"type":"object","properties":{"a":{"type":"string"}},"required":["a"]}""", """{"type":"object","description":"Why","properties":{"a":{"type":"string"}}}""",
            """{"type":"object","additionalProperties":true,"properties":{"a":{"type":"string"}}}""",
        )) assertEquals(setting, PluginSettings.WEB, of("""{"properties":{$host,"other":$setting}}"""))
        assertEquals(PluginSettings.WEB, of("""{"required":["log"],"properties":{"log":{"type":"object","properties":{"keep":{"type":"integer"}}}}}"""))
        for (more in listOf(""""dependencies":{"host":["port"]}""", """"allOf":[{"required":["host"]}]""", """"patternProperties":{"^x":{"type":"string"}}""", """"additionalProperties":{"type":"string"}""")) {
            assertEquals(more, PluginSettings.WEB, of("""{"properties":{$host},$more}"""))
        }
    }

    @Test fun theAppDrawsListsOfOneSettingOrOfAGroupOfThem() {
        val host = """"host":{"type":"string"}"""
        for (list in listOf(
            """{"type":"array","items":{"type":"string"}}""", """{"type":"array","title":"Ports","description":"To listen on","default":[1],"items":{"type":"integer","minimum":1}}""",
            """{"type":"array","items":{"type":"string","enum":["a","b"]}}""",
            """{"type":"array","items":{"type":"object","required":["name"],"properties":{"name":{"type":"string"},"log":{"type":"object","properties":{"keep":{"type":"number"}}}}}}""",
            """{"type":"array","items":{"title":"Sensor","description":"One of them","properties":{"name":{"type":"string"}}}}""",
        )) assertEquals(list, PluginSettings.FORM, of("""{"properties":{$host,"other":$list}}"""))
        assertEquals(PluginSettings.FORM, of("""{"properties":{"log":{"type":"object","properties":{"paths":{"type":"array","items":{"type":"string"}}}}}}"""))
        for (list in listOf(
            // How many there may be, that they differ, and items that are each described on their own.
            """{"type":"array","minItems":1,"items":{"type":"string"}}""", """{"type":"array","maxItems":3,"items":{"type":"string"}}""",
            """{"type":"array","uniqueItems":true,"items":{"type":"string","enum":["a","b"]}}""", """{"type":"array","items":[{"type":"string"}]}""",
            """{"type":"array"}""", """{"type":"array","items":{"type":"string"},"default":"a"}""",
            // A switch, which an item that was only added has no side of, and a list in a list.
            """{"type":"array","items":{"type":"boolean"}}""", """{"type":"array","items":{"type":"array","items":{"type":"string"}}}""",
            """{"type":"array","items":{"type":"object","properties":{"paths":{"type":"array","items":{"type":"string"}}}}}""",
            """{"type":"array","items":{"type":"object","properties":{"log":{"type":"object","properties":{"paths":{"type":"array","items":{"type":"string"}}}}}}}""",
            // An item the form doesn't draw.
            """{"type":"array","items":{"type":"string","format":"uri"}}""", """{"type":"array","items":{"type":"object","additionalProperties":true,"properties":{"a":{"type":"string"}}}}""",
            """{"type":"array","items":{"type":"object"}}""", """{"type":"array","items":{"type":"object","additionalProperties":false,"properties":{"a":{"type":"string"}}}}""",
        )) assertEquals(list, PluginSettings.WEB, of("""{"properties":{$host,"other":$list}}"""))
    }

    @Test fun aPluginsSettingsStartAsTheStandardAdminUIStartsThem() {
        val form = SchemaForm(Json.parseToJsonElement("""{"properties":{
            "unit":{"type":"string","oneOf":[{"const":"m","title":"Meters"},{"const":"ft","title":"Feet"}]},
            "side":{"type":"string","default":null,"oneOf":[{"const":"port"},{"const":"starboard"}]},
            "level":{"type":"string","enum":["info","debug"]},
            "days":{"type":"number","default":null},
            "port":{"type":"number","default":10110}}}""") as kotlinx.serialization.json.JsonObject)
        assertEquals("""{"unit":"m","side":"port","port":10110}""", form.filled(kotlinx.serialization.json.JsonObject(emptyMap()), isPlugin = true).text)
        // The app's own forms choose nothing until someone does.
        assertEquals("""{"side":null,"days":null,"port":10110}""", form.filled(kotlinx.serialization.json.JsonObject(emptyMap())).text)
    }

    @Test fun aChoiceOfAnotherTypeThanTheSettingsOwnGoesToTheWebUi() {
        fun one(setting: String) = of("""{"type":"object","properties":{"rate":$setting}}""")
        assertEquals(PluginSettings.FORM, one("""{"type":"number","enum":[1,2.5]}"""))
        assertEquals(PluginSettings.FORM, one("""{"enum":[1,"two"]}"""))
        for (mixed in listOf(
            """{"type":"number","enum":[1,"2"]}""", """{"type":"integer","enum":[1,2.5]}""", """{"type":"integer","enum":["",1],"default":""}""",
            """{"type":"string","oneOf":[{"const":1,"title":"One"},{"const":2,"title":"Two"}]}""", """{"type":"array","enum":[1,[1]]}""", """{"enum":[1,[1]]}""", """{"enum":[{"a":1},{"a":2}]}""", """{"type":["string","null"],"enum":["a"]}""",
        )) assertEquals(mixed, PluginSettings.WEB, one(mixed))
    }
}
