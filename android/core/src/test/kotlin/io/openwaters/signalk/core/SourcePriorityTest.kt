package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The web's cases for the same rules are in src/settings/data.test.ts. */
class SourcePriorityTest {
    private fun group(vararg paths: String) = SourceGroup("x", sources = emptyList(), paths = paths.toList())
    private fun read(text: String) = Json.parseToJsonElement(text)

    @Test fun namesAFewValuesAndCountsTheRest() {
        assertEquals("Position", group("navigation.position").title)
        assertEquals("Position and Speed over ground", group("a.position", "b.position", "a.speedOverGround").title)
        assertEquals("Position, Course over ground true, and Speed over ground", group("a.position", "a.courseOverGroundTrue", "a.speedOverGround").title)
        assertEquals("One, Two and 2 more", group("a.one", "a.two", "a.three", "a.four").title)
        assertEquals("No values yet", group().title)
    }

    @Test fun movesOnePlaceAndNotPastEitherEnd() {
        assertEquals(listOf("a", "c", "b"), Priorities.move(listOf("a", "b", "c"), 2, -1))
        assertEquals(listOf("b", "a", "c"), Priorities.move(listOf("a", "b", "c"), 0, 1))
        assertEquals(listOf("a", "b"), Priorities.move(listOf("a", "b"), 0, -1))
        assertEquals(listOf("a", "b"), Priorities.move(listOf("a", "b"), 1, 1))
    }

    @Test fun readsTheGroupsTheServerFound() {
        val found = read(
            """
            [{"id":"a\u0001b","matchedSavedId":null,"sources":["a","b"],"paths":["navigation.position"],"newcomerSources":[]},
             {"id":"c+d","matchedSavedId":"saved","sources":["d","c"],"paths":[],"inactive":true},
             {"sources":["no id"]}]
            """,
        )
        assertEquals(
            listOf(
                SourceGroup("a\u0001b", sources = listOf("a", "b"), paths = listOf("navigation.position")),
                SourceGroup("c+d", "saved", listOf("d", "c"), isInactive = true),
            ),
            SourceGroup.all(found),
        )
        assertNull(SourceGroup.all(read("""{"error":"no"}""")))
    }

    private val saved = """{"groups":[{"id":"saved","sources":["e","f"]}],"overrides":{"navigation.position":[{"sourceRef":"x","timeout":0}]},"defaults":{}}"""
    private val found = listOf(
        SourceGroup("a+b", sources = listOf("b", "a")), SourceGroup("c+d", sources = listOf("c", "d")),
        SourceGroup("e+f", "saved", listOf("e", "f", "new")),
    )

    /** A source that turned up since a group was saved isn't put in its order by saving something else. */
    @Test fun savesTheGroupsChangedHereAndTheOnesAlreadySavedAsTheyWereAndKeepsPerValueOrders() {
        assertEquals(
            """{"groups":[{"id":"saved","sources":["e","f"]},{"id":"a+b","sources":["b","a"]}],""" +
                """"overrides":{"navigation.position":[{"sourceRef":"x","timeout":0}]},"defaults":{"fallbackMs":20000}}""",
            Priorities.toServer(read(saved), found, setOf("a+b"), 20_000).text,
        )
    }

    @Test fun keepsASavedGroupThatIsNotShownSuchAsBeforeAnyDataArrives() {
        val before = """{"groups":[{"id":"gps","sources":["x","y"]}],"overrides":{},"defaults":{"fallbackMs":5000,"other":1}}"""
        assertEquals(before, Priorities.toServer(read(before), emptyList(), emptySet(), null).text)
    }

    @Test fun saysWhenAGroupsOrderIsSetAside() {
        val sent = Priorities.toServer(read(saved), listOf(found[2].copy(isInactive = true)), setOf("e+f"), null)
        assertEquals("""[{"id":"saved","sources":["e","f","new"],"inactive":true}]""", sent["groups"]!!.text)
    }

    @Test fun takesADelayOfMoreThanNone() {
        assertEquals(15_000L, Priorities.delay("15"))
        assertEquals(2_500L, Priorities.delay(" 2.5 "))
        assertEquals(2_500L, Priorities.delay("2,5"))
        for (wrong in listOf("", "0", "-1", "soon", "0.0001", "NaN", "Infinity", "10000000000000000")) assertNull(wrong, Priorities.delay(wrong))
        assertEquals(15_000L, Priorities.delayOf(read(saved)))
        assertEquals(20_000L, Priorities.delayOf(read("""{"defaults":{"fallbackMs":20000}}""")))
        assertEquals(15_000L, Priorities.delayOf(read("""{"defaults":{"fallbackMs":1e19}}""")))
        assertEquals("15", Priorities.seconds(15_000))
        assertEquals("2.5", Priorities.seconds(2_500))
        assertEquals(1, Priorities.overridesOf(read(saved)))
    }
}
