package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.jsonObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** A form made from a schema: what it draws, fills in and refuses. */
class SchemaFormTest {
    private fun json(text: String): JsonObject = Json.parseToJsonElement(text).jsonObject

    private fun open(name: String, answer: String): Pair<SchemaForm, JsonObject> {
        val file = SettingsFile.all.getValue(name)
        return SchemaForm(file, json(answer)) to file.values(json(answer))
    }

    @Test fun drawsGroupsInTheFilesOrder() {
        val (form, values) = open("timeouts", """{"staleness":{"defaultTimeout":"45"},"pruneContextsMinutes":60}""")
        val groups = form.groups(values)
        assertEquals(listOf(null, "Other vessels"), groups.map { it.title })
        assertEquals(listOf("Clear values that stop arriving", "Time out everything", "Timeout (seconds)"), groups[0].fields.map { it.title })
        assertEquals(listOf(SchemaForm.Kind.Toggle, SchemaForm.Kind.Toggle, SchemaForm.Kind.Number(isWhole = false)), groups[0].fields.map { it.kind })
        assertEquals(listOf(".otherBoats.pruneContextsMinutes"), groups[1].fields.map { it.id })
        assertEquals(SchemaForm.Kind.Number(isWhole = true), groups[1].fields[0].kind)
    }

    @Test fun fillsInDefaultsOnlyWhereNothingIsSaved() {
        val (form, values) = open("timeouts", """{"staleness":{}}""")
        assertEquals(json("""{"useDefaultTimeouts":true}"""), form.filled(values))
        val (same, saved) = open("timeouts", """{"staleness":{"useDefaultTimeouts":false}}""")
        assertEquals(saved, same.filled(saved))
    }

    @Test fun leavesAChoiceNobodyMadeEmpty() {
        val (form, values) = open("boat", """{"name":"Tern"}""")
        assertEquals(values, form.filled(values))
        assertEquals(emptyMap<String, String>(), form.errors(values))
    }

    @Test fun saysWhatIsWrongInTheWebsWords() {
        val (form) = open("timeouts", """{"staleness":{}}""")
        assertEquals(
            listOf(".defaultTimeout" to "Must be <= 86400", ".otherBoats.pruneContextsMinutes" to "Must be integer"),
            form.errors(json("""{"defaultTimeout":86401,"otherBoats":{"pruneContextsMinutes":0.5}}""")).toList(),
        )
        assertEquals(mapOf(".defaultTimeout" to "Must be >= 0"), form.errors(json("""{"defaultTimeout":-1}""")))
        assertEquals(mapOf(".defaultTimeout" to "Must be number"), form.errors(json("""{"defaultTimeout":"4x"}""")))

        val (boat) = open("boat", "{}")
        assertEquals(mapOf(".mmsi" to "Use nine digits", ".length" to "Must be > 0"), boat.errors(json("""{"mmsi":"12","length":0}""")))
        assertEquals(mapOf(".hullType" to SchemaForm.NOT_LISTED), boat.errors(json("""{"mmsi":"123456789","hullType":"raft"}""")))
    }

    @Test fun showsWhatAChoiceBringsUp() {
        val (form, values) = open("data-logs", """{"keepMostRecentLogsOnly":true,"logCountToKeep":24,"options":{}}""")
        fun shown(values: JsonObject) = form.groups(values).flatMap { it.fields }.map { it.id }
        assertEquals(true, ".logCountToKeep" in shown(values))
        assertEquals(false, ".logCountToKeep" in shown(values.writing(JsonPrimitive(false), listOf("keepMostRecentLogsOnly"))))
    }

    @Test fun readsWhatSomeoneTypesForANumber() {
        assertEquals("12.5", enteredNumber(" 12,5 ")?.text)
        assertEquals("5", enteredNumber("5.")?.text)
        assertNull(enteredNumber(""))
        // Kotlin reads "12d", "0x1p3" and "NaN" as numbers, and a device takes the last for digits.
        for (typed in listOf("4x", "-", "12d", "0x1p3", "NaN", "١٢")) assertEquals(JsonPrimitive(typed), enteredNumber(typed))
        assertEquals("36", JsonPrimitive(36.0).entry)
        assertEquals("4x", JsonPrimitive("4x").entry)
    }

    @Test fun emptyingASettingAgainIsNoChange() {
        val path = listOf("otherBoats", "pruneContextsMinutes")
        val values = json("""{"useDefaultTimeouts":true}""")
        val typed = values.writing(enteredNumber("5"), path)
        assertEquals("""{"useDefaultTimeouts":true,"otherBoats":{"pruneContextsMinutes":5}}""", typed.text)
        assertEquals(values, typed.writing(null, path))
    }

    @Test fun readsASchemaThatIsNoPageOfSettings() {
        val schema = """{"required":["host","mode"],"properties":{"host":{"type":"string","minLength":2,"maxLength":3},"apiKey":{"type":"string"},
            "mode":{"enum":[1,"two"]},"code":{"type":"string","pattern":"(?<"}}}"""
        val form = SchemaForm(json(schema))
        val fields = form.groups(json("{}")).single().fields
        assertEquals(listOf("host", "apiKey", "mode", "code"), fields.map { it.title })
        assertEquals(SchemaForm.Kind.Text(isSecret = true), fields[1].kind)
        assertEquals(SchemaForm.Kind.Choice(listOf(SchemaForm.Option(JsonPrimitive(1), "1"), SchemaForm.Option(JsonPrimitive("two"), "two"))), fields[2].kind)
        assertEquals(mapOf(".host" to "Required", ".mode" to "Required"), form.errors(json("{}")))
        assertEquals(
            mapOf(".host" to "Must NOT have more than 3 characters", ".code" to "Must match pattern \"(?<\""),
            form.errors(json("""{"host":"boat","mode":1.0,"code":"a"}""")),
        )
    }

    @Test fun anEmptyTextThatIsThereMeetsTheSchemasRulesAndOneThatIsNotThereNeedsNone() {
        val form = SchemaForm(json("""{"properties":{"name":{"type":"string","default":"","minLength":1},"code":{"type":"string","pattern":"^[a-z]+$"},"note":{"type":"string"}}}"""))
        // The default is what "Save and enable" would start the plugin with.
        assertEquals(mapOf(".name" to "Must NOT have fewer than 1 characters"), form.errors(form.filled(JsonObject(emptyMap()), isPlugin = true)))
        assertEquals(mapOf(".code" to "Must match pattern \"^[a-z]+$\""), form.errors(json("""{"name":"a","code":"","note":""}""")))
        assertEquals(emptyMap<String, String>(), form.errors(json("""{"name":"a"}""")))
    }

}
