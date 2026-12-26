package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Which units someone sees, and which they may choose. */
class UnitChoiceTest {
    private fun json(text: String) = Json.parseToJsonElement(text)
    private val presets = json(
        """{"builtIn":[{"name":"metric","displayName":"Metric System"},{"name":"nautical-metric","displayName":"Nautical (Metric)"}],
            "custom":[{"name":"ours","displayName":"Our own"}]}""",
    )

    private fun choice(level: String?, active: String = "Nautical (Metric)", config: String? = null, own: String? = null) = UnitChoice.of(
        presets, json("""{"name":"$active"}"""), config?.let(::json), json(own?.let { """{"activePreset":"$it"}""" } ?: "{}"),
        Access.of(json(
            if (level == null) """{"status":"notLoggedIn","authenticationRequired":true,"readOnlyAccess":true}"""
            else """{"status":"loggedIn","authenticationRequired":true,"userLevel":"$level"}""",
        )),
    )!!

    @Test fun someoneWhoMayWriteChoosesTheirOwn() {
        val units = choice("readwrite", own = "metric")
        assertTrue(units.canChooseOwn && !units.canSetBoat && !units.canShareOwn)
        assertEquals("Metric System", units.currentName)
        assertEquals("Nautical (Metric)", units.boatName)
        assertEquals("nautical-metric", units.boat)
    }

    @Test fun whoeverMayOnlyLookSeesTheBoats() = listOf("readonly", null).forEach {
        val units = choice(it)
        assertFalse(units.canChange)
        assertNull(units.own)
        assertEquals("Nautical (Metric)", units.currentName)
    }

    /** The server still shows them what they chose while they could. */
    @Test fun whoeverMayNoLongerWriteKeepsTheirOwn() {
        val units = choice("readonly", own = "metric")
        assertFalse(units.canChange)
        assertEquals("Metric System", units.currentName)
    }

    @Test fun anAdminCanMakeTheirOwnTheBoats() {
        val units = choice("admin", config = """{"activePreset":"metric"}""", own = "ours")
        assertTrue(units.canShareOwn)
        assertEquals("metric", units.boat)
        assertFalse(units.copy(boat = "ours").canShareOwn)
        assertFalse(units.copy(own = null).canShareOwn)
    }

    @Test fun withSecurityOffThereIsOnlyTheBoats() {
        val access = Access.of(json("""{"authenticationRequired":false}"""))
        val units = UnitChoice.of(presets, json("{}"), json("""{"activePreset":"metric"}"""), json("""{"activePreset":"ours"}"""), access)!!
        assertTrue(!units.canChooseOwn && units.canSetBoat && !units.canShareOwn)
        assertEquals("Metric System", units.currentName)
    }

    @Test fun oneThatWasDeletedCountsAsNone() = assertNull(choice("readwrite", own = "gone").own)

    @Test fun aBoatWithNoneUsesTheServersOwn() = assertEquals("nautical-metric", choice("admin", active = "", config = "{}").boat)

    @Test fun theBoatsGoByNameWhereNoPresetHasIt() = assertEquals("Renamed", choice("readonly", active = "Renamed").currentName)

    @Test fun theBoatsThatWasDeletedGivesWayToTheOneInUse() {
        val units = choice("admin", active = "Metric System", config = """{"activePreset":"gone"}""")
        assertEquals("metric", units.boat)
        assertEquals("Metric System", units.boatName)
    }

    @Test fun aPageFromAProxyIsNoAnswer() {
        val access = Access.of(json("""{"status":"loggedIn","authenticationRequired":true,"userLevel":"readwrite"}"""))
        assertNull(UnitChoice.of(presets, json("{}"), null, json("\"<html>\""), access))
    }

    @Test fun oneMadeWithTheIdOfAnotherTakesItsPlace() = assertEquals(
        listOf(UnitPreset("metric", "Mine")),
        UnitPreset.all(json("""{"builtIn":[{"name":"metric","displayName":"Metric System"}],"custom":[{"name":"metric","displayName":"Mine"}]}""")),
    )

    @Test fun aSampleHasTheSymbolsOfAFewUnits() = assertEquals(
        "kt · fathom · mbar",
        UnitPreset.sample(
            json("""{"categories":{"pressure":{"symbol":"mbar"},"speed":{"baseUnit":"m/s","targetUnit":"kn"},"depth":{"baseUnit":"m","targetUnit":"fathom"},"area":{"baseUnit":"m2","targetUnit":"ha"}}}"""),
            json("""{"m/s":{"conversions":{"kn":{"symbol":"kt"}}}}"""),
        ),
    )
}
