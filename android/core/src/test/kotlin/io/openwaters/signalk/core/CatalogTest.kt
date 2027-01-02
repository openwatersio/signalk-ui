package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** The cases of the web's src/plugins/catalog.test.ts, and what the app adds to them. */
class CatalogTest {
    private fun entry(name: String, more: String = "") = """{"name":"$name","version":"1.0.0"${if (more.isEmpty()) "" else ",$more"}}"""
    private fun metrics(downloads: Int, stars: Int = 0) = """"indicators":{"rawMetrics":{"downloadsPerWeek":$downloads,"stars":$stars}}"""
    private fun store(vararg available: String, installing: String = "") = Json.parseToJsonElement("""{"available":[${available.joinToString(",")}],"installed":[],"updates":[],"installing":[$installing]}""")
    private fun plugins(vararg installed: String) = Plugins().withLists(
        Json.parseToJsonElement(installed.joinToString(",", "[", "]") { """{"id":"$it","packageName":"$it","name":"$it","version":"1.0.0","data":{"enabled":true}}""" }),
        Json.parseToJsonElement("[]"),
    )
    private val List<Plugin>.ids get() = map { it.id }

    @Test fun popularCountsRecommendationsAsWellAsDownloadsAndSkipsWhatIsInstalledOrAbandoned() {
        val catalog = plugins("mine").catalog(store(
            entry("mine", metrics(9000)), entry("downloaded", metrics(100)), entry("recommended", metrics(90)),
            entry("abandoned", metrics(100) + ""","deprecated":true"""),
            entry("x", """"recommends":["recommended"]"""), entry("y", """"recommends":["recommended"]"""), entry("z", """"recommends":["recommended"]"""),
        ))
        assertEquals(listOf("recommended", "downloaded"), catalog.popular.ids.take(2))
        assertFalse("abandoned" in catalog.popular.ids)
        assertFalse("mine" in catalog.popular.ids)
    }

    @Test fun findsByNameInAnyOrderWithOneWrongLetter() {
        val search = plugins().catalog(store(
            entry("signalk-node-red", """"displayName":"Node-RED""""), entry("hoekens-anchor-alarm"),
            entry("a", """"displayName":"Battery Guard","description":"Watches voltage""""),
        )).search()
        for ((query, id) in listOf("nodered" to "signalk-node-red", "node red" to "signalk-node-red", "alarm anchor" to "hoekens-anchor-alarm", "batery" to "a", "VOLTAGE" to "a")) {
            assertEquals(query, listOf(id), search.find(query).ids)
        }
        assertEquals(emptyList<String>(), search.find("submarine pizza").ids)
        assertEquals(3, search.find("  ").size)
    }

    @Test fun aCategoryHasOursFirstThenTheMostUsedAndItsNameFindsNothingInside() {
        val ours = StarterSet.entries.entries.first { it.value.category == 2 }.key
        val catalog = plugins().catalog(store(
            entry("little", """"categories":["AIS"],""" + metrics(10)), entry("big", """"categories":["AIS"],""" + metrics(1000)),
            entry(ours, metrics(1)), entry("elsewhere", """"categories":["Weather"]"""),
        ))
        assertEquals(listOf(ours, "big", "little"), catalog.inCategory(2).ids)
        val name = StarterSet.categories[2]
        assertEquals(3, catalog.search().find(name).size)
        // Inside the category its name says nothing, so it finds no plugin by it alone.
        assertEquals(emptyList<String>(), catalog.search(within = 2).find(name).ids.filter { it == "big" || it == "little" })
    }

    @Test fun readsWhatTheStoreSaysOfAPlugin() {
        val plugin = plugins().catalog(store(entry(
            "tides", """"version":"2.1.0","updated":"2026-05-01T00:00:00Z","requires":["charts"],"recommends":["wind"]""" +
                ""","indicators":{"rawMetrics":{"downloadsPerWeek":500,"stars":40},"checks":[{"id":"compatible","status":"ok"},{"id":"loads","status":"ok"},{"id":"activates","status":"ok"}]}""",
        ), entry("broken", """"indicators":{"checks":[{"id":"loads","status":"fail"}]}"""), entry("untried"), entry("@signalk/server-admin-ui"))).all
        val tides = plugin.first { it.id == "tides" }
        assertEquals("2.1.0", tides.version)
        assertEquals("2026-05-01T00:00:00Z", tides.updated)
        assertEquals(listOf("charts"), tides.requires)
        assertEquals(listOf("wind"), tides.recommends)
        assertEquals(500.0, tides.downloadsPerWeek, 0.0)
        assertEquals(40.0, tides.stars, 0.0)
        assertEquals(true, tides.starts)
        assertNull(tides.installed)
        assertEquals(false, plugin.first { it.id == "broken" }.starts)
        assertNull(plugin.first { it.id == "untried" }.starts)
        // The standard admin UI is what this app stands in for.
        assertEquals(listOf("broken", "tides", "untried"), plugin.ids)
    }

    @Test fun followsWhatIsInstalledAndChangingSinceTheStoreAnswered() {
        val catalog = plugins().catalog(store(entry("tides", """"displayName":"Tides""""), entry("wind")))
        assertNull(catalog.all.first().installed)
        val later = plugins("tides").hear(Json.parseToJsonElement("""{"type":"APP_STORE_CHANGED","data":{"installing":[{"name":"wind","isInstalling":true}],"installed":[],"updates":[]}}"""))
        val now = catalog.following(later)
        assertEquals("Tides", now.all.first().name)
        assertEquals("1.0.0", now.all.first().installed?.version)
        assertEquals(PluginChange.Step.WORKING, now.all.last().change?.step)
        assertEquals(PluginChange.Kind.INSTALL, now.all.last().change?.kind)
        assertTrue(now.popular.none { it.id == "tides" })
    }

    @Test fun saysWhatIsInstalledAlongWithAPlugin() {
        // The store's list doesn't say what Tides requires. The server's answer about Tides does.
        val catalog = plugins("have").catalog(store(entry("tides"), entry("charts", """"displayName":"Charts"""")))
        val detail = Json.parseToJsonElement(
            """{"name":"tides","requires":[{"name":"charts","installed":false},{"name":"have","installed":false},{"name":"there","installed":true},{"name":"unlisted","installed":false}]}""",
        )
        val tides = catalog.all.first { it.id == "tides" }
        val along = catalog.comesAlong(tides, detail, plugins("have"))
        // The server said "there" is installed, and the list of what is installed knows better.
        assertEquals(listOf("Charts", "there", "unlisted"), along)
        assertEquals(listOf("Charts", "have", "unlisted"), catalog.comesAlong(tides, detail, Plugins()))
        // Without an answer about the plugin, or with one that leaves it out, what the store's list says counts.
        val listed = tides.copy(requires = listOf("charts", "have"))
        assertEquals(listOf("Charts"), catalog.comesAlong(listed, null, plugins("have")))
        assertEquals(listOf("Charts"), catalog.comesAlong(listed, Json.parseToJsonElement("""{"name":"tides","requires":[]}"""), plugins("have")))
        assertEquals(emptyList<String>(), catalog.comesAlong(tides, Json.parseToJsonElement("\"<html>\""), plugins()))
        assertEquals("It needs Charts, there, and unlisted, which are installed with it.", Catalog.alongWith(along))
        assertEquals("It needs Charts, which is installed with it.", Catalog.alongWith(listOf("Charts")))
        assertEquals("It needs A, B, and C, which are installed with it.", Catalog.alongWith(listOf("A", "B", "C")))
    }

    @Test fun recentHasOursThatWorkAndHaveAnIconNewestFirstWithoutThePopularOnes() {
        val works = """"indicators":{"checks":[{"id":"compatible","status":"ok"},{"id":"loads","status":"ok"},{"id":"activates","status":"ok"}]}"""
        val ours = StarterSet.entries.keys.take(4)
        val catalog = plugins().catalog(store(
            *(1..12).map { entry("used$it", metrics(1000)) }.toTypedArray(),
            entry(ours[0], """"appIcon":"a.png","updated":"2026-01-01",$works"""), entry(ours[1], """"appIcon":"a.png","updated":"2026-03-01",$works"""),
            // Without an icon, or without having been seen to start, it isn't shown off.
            entry(ours[2], """"updated":"2026-04-01",$works"""), entry(ours[3], """"appIcon":"a.png","updated":"2026-04-01""""),
            entry("theirs", """"appIcon":"a.png","updated":"2026-05-01",$works"""),
        ))
        assertEquals(12, catalog.popular.size)
        assertEquals(listOf(ours[1], ours[0]), catalog.recent.ids)
    }

    @Test fun allOfThemAreByNameWithWhatIsInstalledFromElsewhere() {
        val catalog = plugins("from-a-file").catalog(store(entry("z", """"displayName":"Zebra""""), entry("a", """"displayName":"anchor"""")))
        assertEquals(listOf("anchor", "from-a-file", "Zebra"), catalog.all.map { it.name })
        // One installed since, from somewhere the store doesn't list, joins them.
        val later = catalog.following(plugins("from-a-file", "another"))
        assertEquals(listOf("anchor", "another", "from-a-file", "Zebra"), later.all.map { it.name })
        // One of those that was uninstalled since is not offered: the store never listed it.
        assertEquals(listOf("anchor", "Zebra"), later.following(plugins()).all.map { it.name })
        assertEquals(listOf("anchor", "Zebra"), catalog.following(plugins()).all.map { it.name })
    }

    @Test fun theStoresOwnWordOnWhatIsInstalledStandsUntilTheServerHasListedIt() {
        val answer = Json.parseToJsonElement("""{"available":[${entry("wind", """"version":"2.0.0"""")},${entry("tides")}],
            "installed":[{"name":"wind","installedVersion":"1.0.0"}],"updates":[],"installing":[{"name":"tides","isInstalling":true}]}""")
        val catalog = Plugins().catalog(answer)
        assertEquals("1.0.0", catalog.all.first { it.id == "wind" }.installed?.version)
        assertEquals(PluginChange.Step.WORKING, catalog.all.first { it.id == "tides" }.change?.step)
        // One on its way is still offered, and says so. One the boat has isn't.
        assertEquals(listOf("tides"), catalog.popular.ids)
        // Nothing is listed yet, which is not the same as nothing being installed.
        assertEquals("1.0.0", catalog.following(Plugins()).all.first { it.id == "wind" }.installed?.version)
        assertNull(catalog.following(plugins()).all.first { it.id == "wind" }.installed)
    }

    @Test fun whatIsInstalledOrChangingStaysTheSameWhileAPluginOnlySaysHowItIsDoing() {
        val before = plugins("tides")
        val after = before.hear(Json.parseToJsonElement("""{"type":"PROVIDERSTATUS","data":[{"id":"tides","statusType":"plugin","type":"status","message":"12 readings"}]}"""))
        assertEquals(before.packaged, after.packaged)
        assertFalse(before.packaged == plugins("tides", "wind").packaged)
        assertEquals("", Catalog.alongWith(emptyList()))
    }
}
