package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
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

    private val lists = SchemaForm(json("""{"properties":{"name":{"type":"string"},
        "ports":{"type":"array","title":"Ports","items":{"type":"integer","minimum":1}},
        "sensors":{"type":"array","title":"Sensors","description":"What to read","items":{"type":"object","title":"Sensor","required":["label"],"properties":{
            "label":{"type":"string","title":"Label"},"side":{"type":"string","default":"starboard"},"pin":{"type":"string","format":"password"},
            "unit":{"type":"string","oneOf":[{"const":"c","title":"Celsius"},{"const":"f","title":"Fahrenheit"}]}}}}}}"""))

    private fun list(name: String, values: JsonObject = json("{}")) = lists.groups(values).flatMap { it.fields }.first { it.path == listOf(name) }

    @Test fun aListIsOneSettingWithItemsThatAreASettingOrAGroup() {
        assertEquals(listOf("name", "ports", "sensors"), lists.groups(json("{}")).single().fields.map { it.path.single() })
        assertEquals(false, (list("ports").kind as SchemaForm.Kind.List).isGroup)
        assertEquals(true, (list("sensors").kind as SchemaForm.Kind.List).isGroup)
        assertEquals("What to read", list("sensors").help)
        assertNull(lists.itemForm(list("ports")))
        assertEquals(listOf("Label", "side", "pin", "unit"), lists.itemForm(list("sensors"))!!.groups(json("{}")).single().fields.map { it.title })
        assertEquals(SchemaForm.Kind.Number(isWhole = true), lists.itemField(list("ports"), JsonPrimitive(1), 0).kind)
    }

    @Test fun aListThatIsNotThereIsEmptyAndItsItemsGetTheirDefaults() {
        // The standard admin UI gives a plugin an empty list, and many would crash without one.
        assertEquals(json("""{"ports":[],"sensors":[]}"""), lists.filled(json("{}"), isPlugin = true))
        val saved = json("""{"ports":[80],"sensors":[{"label":"Fridge","side":"port"},{"label":"Cabin"}]}""")
        assertEquals(
            json("""{"ports":[80],"sensors":[{"label":"Fridge","side":"port","unit":"c"},{"label":"Cabin","side":"starboard","unit":"c"}]}"""), lists.filled(saved, isPlugin = true),
        )
        assertEquals(json("""{"ports":[80],"sensors":[{"label":"Fridge","side":"port"},{"label":"Cabin","side":"starboard"}]}"""), lists.filled(saved))
        val inGroup = SchemaForm(json("""{"properties":{"log":{"type":"object","properties":{"paths":{"type":"array","default":["a"],"items":{"type":"string"}}}}}}"""))
        assertEquals(json("""{"log":{"paths":["a"]}}"""), inGroup.filled(json("{}")))
        assertEquals(json("""{"log":{"paths":[]}}"""), inGroup.filled(json("""{"log":{"paths":[]}}""")))
        // What an older version of a plugin saved where a group is now stays as it is.
        assertEquals(json("""{"log":"legacy.log"}"""), inGroup.filled(json("""{"log":"legacy.log"}""")))
        assertEquals(json("""{"ports":null,"sensors":[]}"""), lists.filled(json("""{"ports":null}"""), isPlugin = true))
    }

    @Test fun anItemAddedToAListStartsAsThePluginsOtherSettingsDo() {
        assertEquals(json("""{"side":"starboard","unit":"c"}"""), lists.newItem(list("sensors"), isPlugin = true))
        assertEquals(json("""{"side":"starboard"}"""), lists.newItem(list("sensors")))
        assertEquals(JsonNull, lists.newItem(list("ports")))
        val withDefault = SchemaForm(json("""{"properties":{"hosts":{"type":"array","items":{"type":"string","default":"boat.local"}}}}"""))
        assertEquals(JsonPrimitive("boat.local"), withDefault.newItem(withDefault.groups(json("{}")).single().fields.single()))
        // A plugin's menu of titled choices starts at the first, in a list as outside one.
        val units = SchemaForm(json("""{"properties":{"units":{"type":"array","items":{"type":"string","oneOf":[{"const":"m","title":"Meters"},{"const":"ft","title":"Feet"}]}}}}"""))
        assertEquals(JsonPrimitive("m"), units.newItem(units.groups(json("{}")).single().fields.single(), isPlugin = true))
        assertEquals(JsonNull, units.newItem(units.groups(json("{}")).single().fields.single()))
    }

    @Test fun whatIsWrongInAListIsSaidOfTheItemItIsIn() {
        val values = json("""{"ports":[80,0,null,1.5],"sensors":[{"label":"Fridge"},{"side":"port"},"odd",{"label":"Cabin","unit":"k"}]}""")
        assertEquals(
            mapOf(
                ".ports.1" to "Must be >= 1", ".ports.2" to "Must be integer", ".ports.3" to "Must be integer",
                ".sensors.1.label" to "Required", ".sensors.2" to "Must be object", ".sensors.3.unit" to SchemaForm.NOT_LISTED,
            ),
            lists.errors(values),
        )
        assertEquals(emptyMap<String, String>(), lists.errors(json("""{"ports":[],"sensors":[]}""")))
        for (other in listOf("80", "null", "\"\"", "{}")) assertEquals(other, mapOf(".ports" to "Must be array"), lists.errors(json("""{"ports":$other}""")))
        // An item that was added and left empty is nothing, which a list of text can't hold either.
        val texts = SchemaForm(json("""{"properties":{"hosts":{"type":"array","items":{"type":"string","minLength":2}},"sides":{"type":"array","items":{"enum":["port","starboard"]}}}}"""))
        assertEquals(
            mapOf(".hosts.0" to "Must be string", ".hosts.2" to "Must NOT have fewer than 2 characters", ".hosts.3" to "Must NOT have fewer than 2 characters", ".sides.0" to SchemaForm.NOT_LISTED, ".sides.2" to SchemaForm.NOT_LISTED),
            texts.errors(json("""{"hosts":[null,"ok","a",""],"sides":[null,"port",""]}""")),
        )
        // An empty text is no number, though a setting outside a list that is emptied is only not there.
        assertEquals(mapOf(".ports.1" to "Must be integer"), lists.errors(json("""{"ports":[80,""]}""")))
    }

    @Test fun anItemIsCalledByItsOwnNameOrItsFirstTextAndNumberedWithoutOne() {
        val sensors = list("sensors")
        fun name(item: String, index: Int = 0) = lists.itemName(sensors, Json.parseToJsonElement(item), index)
        assertEquals("Fridge", name("""{"side":"port","label":"Fridge"}"""))
        assertEquals("port", name("""{"side":"port"}"""))
        // What it starts with says nothing about which one it is, a secret would show, and so might text the schema doesn't list.
        assertEquals("Sensor 1", name("""{"side":"starboard"}"""))
        assertEquals("Sensor 2", name("""{"pin":"1234","wifiLabel":"hunter2","label":"  "}""", 1))
        assertEquals("Sensor 3", name(""""odd"""", 2))
        val untitled = SchemaForm(json("""{"properties":{"antennas":{"type":"array","items":{"type":"object","properties":{"authToken":{"type":"string"}}}},"ports":{"type":"array","items":{"type":"integer"}}}}"""))
        val fields = untitled.groups(json("{}")).single().fields
        assertEquals("Item 1", untitled.itemName(fields[0], json("""{"authToken":"abc123"}"""), 0))
        assertEquals("Item 2", untitled.itemField(fields[1], JsonPrimitive(80), 1).title)
    }

    @Test fun whatWasWrongStaysWithItsItemWhenTheListChanges() {
        val errors = mapOf(".host" to "Required", ".sensors.0.label" to "Required", ".sensors.2" to "Must be object", ".sensors.2.log.keep" to "Must be number", ".sensorsToo.0" to "Must be string")
        // The first item moved to the end.
        assertEquals(
            mapOf(".host" to "Required", ".sensors.2.label" to "Required", ".sensors.1" to "Must be object", ".sensors.1.log.keep" to "Must be number", ".sensorsToo.0" to "Must be string"),
            errors.withItemsMoved(".sensors", listOf(1, 2, 0)),
        )
        // The first was removed, and one was added.
        assertEquals(
            mapOf(".host" to "Required", ".sensors.1" to "Must be object", ".sensors.1.log.keep" to "Must be number", ".sensorsToo.0" to "Must be string"),
            errors.withItemsMoved(".sensors", listOf(1, 2, null)),
        )
    }

    @Test fun aListThatWasPutBackInItsOrderIsNoChange() {
        val saved = json("""{"sensors":[{"label":"Fridge","port":36},{"label":"Cabin"}]}""")
        assertEquals(true, saved.holdsSameAs(json("""{"sensors":[{"port":36.0,"label":"Fridge"},{"label":"Cabin"}]}""")))
        assertEquals(false, saved.holdsSameAs(json("""{"sensors":[{"label":"Cabin"},{"label":"Fridge","port":36}]}""")))
        assertEquals(false, saved.holdsSameAs(json("""{"sensors":[{"label":"Fridge","port":36}]}""")))
    }

    /** A switch shows off where nothing is set. A required one that stayed unset could never be saved as off. */
    @Test fun aRequiredSwitchWithNoDefaultStartsOff() {
        val schema = """{"required":["log","relay"],"properties":{
            "log":{"type":"boolean"},"relay":{"type":"boolean","default":true},"beep":{"type":"boolean"},"nothing":{"type":"boolean","default":null},
            "alarm":{"type":"object","required":["sound","nothing"],"properties":{"sound":{"type":"boolean"},"flash":{"type":"boolean"},"nothing":{"type":"boolean","default":null}}},
            "zones":{"type":"array","items":{"type":"object","required":["on"],"properties":{"on":{"type":"boolean"},"name":{"type":"string"}}}}}}"""
        val form = SchemaForm(json(schema))
        val start = form.filled(json("""{"zones":[{"name":"Bow"}]}"""), isPlugin = true)
        assertEquals(json("""{"zones":[{"name":"Bow","on":false}],"log":false,"relay":true,"alarm":{"sound":false,"nothing":false}}"""), start)
        assertEquals(emptyMap<String, String>(), form.errors(start))
        // The server's own settings start the same way.
        assertEquals(json("""{"zones":[],"log":false,"relay":true,"nothing":null,"alarm":{"sound":false,"nothing":null}}"""), form.filled(json("{}")))
        // What was saved stays, and so does a switch nobody has to set.
        assertEquals(json("""{"log":true,"relay":false,"alarm":{"sound":true,"nothing":false},"zones":[]}"""), form.filled(json("""{"log":true,"relay":false,"alarm":{"sound":true}}"""), isPlugin = true))
        assertEquals(mapOf(".log" to "Must be boolean"), form.errors(form.filled(json("""{"log":"yes","alarm":{"sound":false,"nothing":false}}"""), isPlugin = true)))
    }
}
