package io.openwaters.signalk.core

import java.io.File
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.junit.runners.Parameterized

/** Runs the unit preset cases in test/contract/saved where they are, beside the web's own tests of them. */
@RunWith(Parameterized::class)
class SavedUnitPresetsTest(private val list: String, private val name: String, private val case: JsonElement) {
    @Test fun `agrees with the web`() = assertEquals(name, case["expected"], when (list) {
        "ids" -> JsonPrimitive(UnitPresets.id(case["displayName"].string!!, case["taken"].array.map { it.string!! }))
        "names" -> JsonPrimitive(UnitPresets.isTaken(case["typed"].string!!, case["id"].string!!.ifEmpty { null }, case["list"]))
        "shown" -> JsonArray(UnitPresets.kinds(case["preset"]["categories"], case["definitions"]).map { kind ->
            JsonObject(mapOf(
                "category" to JsonPrimitive(kind.category), "title" to JsonPrimitive(kind.title),
                "units" to JsonArray(kind.units.map { (unit, label) -> JsonArray(listOf(JsonPrimitive(unit), JsonPrimitive(label))) }),
                "hasDecimals" to JsonPrimitive(kind.hasDecimals),
            ))
        })
        "saves" -> sent()
        "files" -> JsonPrimitive(UnitPresets.fromFile(case["text"].string!!) != null)
        "imports" -> UnitPresets.importTarget(case["file"].string!!, case["preset"] as JsonObject, case["list"]).let {
            JsonObject(mapOf("id" to JsonPrimitive(it.id), "replaces" to JsonPrimitive(it.replaces), "preset" to it.preset))
        }
        else -> JsonPrimitive(UnitPresets.whatDeletingDoes(case["id"].string!!, case["boat"].string, case["list"]))
    })

    private fun sent(): JsonElement {
        val preset = case["preset"] as JsonObject
        var categories = preset["categories"] as JsonObject
        for ((category, change) in case["change"].fields) for ((key, value) in change.fields) {
            categories = UnitPresets.with(categories, category, key, value.takeIf { it !is JsonNull }.string)
        }
        val typed = case["typed"].string!!.trim()
        val from = case["from"].string
        return JsonObject(
            if (from == null) mapOf("id" to case["id"]!!, "preset" to UnitPresets.changed(preset, typed, categories))
            else mapOf("id" to JsonPrimitive(UnitPresets.id(typed, UnitPresets.ids(case["list"]))), "preset" to UnitPresets.copied(preset, from, typed, categories)),
        )
    }

    companion object {
        private val file get() = Json.parseToJsonElement(File(System.getProperty("saved"), "unit-presets.json").readText())
        private val lists = listOf("ids", "names", "shown", "saves", "deletes", "files", "imports")

        @JvmStatic @Parameterized.Parameters(name = "{0}: {1}")
        fun cases(): List<Array<Any>> = lists.flatMap { list ->
            file[list].array.also { check(it.isNotEmpty()) { "$list has no cases" } }.map { arrayOf(list, it["name"].string!!, it) }
        }
    }

    /** A new list fails here until something runs it. */
    class Whole {
        @Test fun `a file nested too far to read is no preset`() {
            fun file(depth: Int) = """{"name":"Feet","extra":${"[".repeat(depth)}${"]".repeat(depth)},"categories":{"depth":{"baseUnit":"m","targetUnit":"foot"}}}"""
            assertTrue(UnitPresets.fromFile(file(200)) != null)
            assertEquals(null, UnitPresets.fromFile(file(20_000)))
            // A bracket in a name is not a list.
            assertTrue(UnitPresets.fromFile(file(1).replace("Feet", "[".repeat(300) + "\\\"")) != null)
        }

        @Test fun `every list is run`() {
            assertEquals(setOf("about") + lists, file.fields.keys)
            assertTrue(file["about"] is JsonPrimitive)
        }
    }
}
