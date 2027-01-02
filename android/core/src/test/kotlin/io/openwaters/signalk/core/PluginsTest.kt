package io.openwaters.signalk.core

import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test

/** The cases of the web's src/plugins/model.test.ts that the installed list needs, and the list's own. */
class PluginsTest {
    private fun json(text: String) = Json.parseToJsonElement(text)
    private fun plugin(name: String, more: String = "", data: String = """{"enabled":true}""") =
        """{"id":"$name","packageName":"$name","name":"$name","version":"1.0.0","data":$data${if (more.isEmpty()) "" else ",$more"}}"""
    private fun entry(name: String, more: String = "") = """{"name":"$name","version":"1.0.0"${if (more.isEmpty()) "" else ",$more"}}"""
    private fun store(installed: String = "", updates: String = "", installing: String = "", available: String = installed) =
        json("""{"available":[$available],"installed":[$installed],"updates":[$updates],"installing":[$installing]}""")

    private fun plugins(plugins: String = "", webapps: String = "", store: String? = null): Plugins {
        val listed = Plugins().withLists(json("[$plugins]"), json("[$webapps]"))
        return if (store == null) listed else listed.withStore(json(store))
    }
    private fun only(plugins: String = "", webapps: String = "", store: String? = null) = plugins(plugins, webapps, store).all.single()
    private val settings = """"schema":{"type":"object","properties":{"port":{"type":"string"}}}"""

    @Test fun worksFromTheInstalledPluginsAloneWithoutTheStore() {
        val found = only(plugin("signalk-tides"))
        assertEquals(listOf("signalk-tides", "Tides", true, "1.0.0"), listOf(found.id, found.name, found.inStarterSet, found.installed?.version))
        assertEquals("Tide predictions for where you are", found.line)
    }

    @Test fun hasNoLineForAPluginWhoseDescriptionIsOnlyItsName() {
        fun line(name: String, about: String) = json("""[${plugin("udp-nmea").replace(""""name":"udp-nmea"""", """"name":"$name","description":"$about"""")}]""")
            .let { Plugins().withLists(it, json("[]")).all.single().line }
        assertEquals("", line("UDP Sender", "UDP sender"))
        assertEquals("", line("UDP-Sender", "UDP sender."))
        assertEquals("Sends over UDP", line("UDP Sender", "Sends over UDP"))
        assertEquals("Logs trips", line("Trips", "Signal K plugin that logs trips"))
    }

    @Test fun combinesAPluginItsWebAppAndItsStoreEntryIntoOne() {
        val found = only(
            plugin("some-app").replace(""""id":"some-app"""", """"id":"app""""),
            """{"name":"some-app","keywords":["signalk-webapp"],"signalk":{"displayName":"Signal K Some App","appIcon":"./icon.svg"}}""",
            store(installed = entry("some-app", """"version":"2.0.0","author":"Ada <ada@example.com>""""), updates = entry("some-app", """"version":"2.0.0"""")).toString(),
        )
        assertEquals("Some App", found.name)
        assertEquals("/some-app/icon.svg", found.icon)
        assertEquals("Ada", found.author)
        assertEquals("app", found.installed?.pluginId)
        assertEquals(listOf("1.0.0", "2.0.0"), listOf(found.installed?.version, found.installed?.update))
        assertTrue(found.hasUpdate)
    }

    @Test fun leavesOutTheStandardAdminUI() = assertEquals(emptyList<Plugin>(), plugins(webapps = """{"name":"@signalk/server-admin-ui","version":"1.0.0"}""").all)

    @Test fun readsHowAChangeIsGoing() {
        fun change(flags: String) = only(store = store(installing = entry("a", flags)).toString()).change
        assertEquals(PluginChange(PluginChange.Step.WAITING, PluginChange.Kind.INSTALL), change(""""isWaiting":true"""))
        assertEquals(PluginChange(PluginChange.Step.WORKING, PluginChange.Kind.INSTALL), change(""""isInstalling":true"""))
        assertEquals(PluginChange(PluginChange.Step.DONE, PluginChange.Kind.INSTALL), change(""))
        assertEquals(PluginChange(PluginChange.Step.FAILED, PluginChange.Kind.INSTALL), change(""""installFailed":true"""))
        assertEquals(PluginChange(PluginChange.Step.WORKING, PluginChange.Kind.UNINSTALL), change(""""isRemoving":true"""))
        assertEquals(PluginChange(PluginChange.Step.DONE, PluginChange.Kind.UNINSTALL), change(""""isRemove":true"""))
        // Installing over an installed version is an update.
        val update = only(plugin("a"), store = store(installing = entry("a", """"isInstalling":true,"pendingVersion":"2.0.0"""")).toString())
        assertEquals(PluginChange(PluginChange.Step.WORKING, PluginChange.Kind.UPDATE, "2.0.0"), update.change)
    }

    @Test fun prefersWhatAPluginSaysNowOverWhatCameWithTheList() {
        val listed = plugins("${plugin("a", """"statusMessage":"Started"""")},${plugin("b", """"statusMessage":"Started"""")}")
        assertEquals(Plugin.Status("Started"), listed.all.first().installed?.status)
        // A connection can have a plugin's ID.
        val heard = listed.hear(json("""{"type":"PROVIDERSTATUS","data":[
            {"id":"a","message":"No GPS","type":"error","statusType":"plugin","lastError":"No GPS","lastErrorTimeStamp":"2026-06-01T10:00:00Z"},
            {"id":"b","message":"Connected","statusType":"provider"}]}"""))
        val (a, b) = heard.all
        assertEquals(Plugin.Status("No GPS", isError = true, "No GPS", "2026-06-01T10:00:00Z"), a.installed?.status)
        assertEquals(Plugin.Words("No GPS", isProblem = true), a.statusLine)
        assertSame(listed.all[1], b)
    }

    @Test fun saysWhetherAPluginIsOnOffOrNeedsSetup() {
        fun state(more: String, data: String) = only(plugin("a", more, data)).installed?.state
        assertEquals(Plugin.State.ON, state("", """{"enabled":true}"""))
        assertEquals(Plugin.State.OFF, state(settings, """{"enabled":false,"configuration":{}}"""))
        assertEquals(Plugin.State.SETUP, state(settings, "null"))
        assertEquals(Plugin.State.OFF, state("", "null"))
        assertEquals(Plugin.State.OFF, state("""$settings,"bundled":true""", "null"))
        // A web app has nothing to turn on.
        assertNull(only(webapps = """{"name":"a","version":"1.0.0"}""").installed?.state)
    }

    @Test fun knowsAWebAssemblyPluginCannotRunWhenTheServerDidNotLoadIt() {
        assertFalse(only(plugin("a", """"type":"wasm"""")).installed!!.cantRun)
        val found = only(plugin("a", """"type":"wasm","state":"disabled""""))
        assertEquals(listOf(Plugin.Problem.CANT_RUN), found.problems)
        assertEquals(Plugin.Words("WebAssembly is disabled", isProblem = true), found.statusLine)
    }

    @Test fun countsAnAbandonedPluginAsAProblemButNotOneToActOn() {
        val found = only(plugin("a"), store = store(installed = entry("a", """"deprecated":true,"deprecationMessage":"Use b"""")).toString())
        assertEquals("Use b", found.deprecated)
        assertTrue(found.hasProblem)
        assertFalse(found.needsAttention)
    }

    @Test fun keepsAnUpdateTheServerHasTurnedOffApartFromOnesItOffers() {
        val found = only(plugin("a"), store = store(updates = entry("a", """"version":"2.0.0","updateDisabled":true""")).toString())
        assertEquals("2.0.0", found.installed?.blockedUpdate)
        assertFalse(found.hasUpdate)
    }

    @Test fun keepsWhatItKnewOfAPackageWhenTheServerSaysTheStoreChanged() {
        val before = plugins(plugin("a"), store = store(installed = entry("a", """"displayName":"Alpha","description":"Does things"""")).toString())
        // The event leaves out what can be installed.
        val after = before.hear(json("""{"type":"APP_STORE_CHANGED","data":{"installed":[${entry("a")}],"updates":[],"installing":[${entry("a", """"isInstalling":true""")},${entry("b", """"isWaiting":true""")}]}}"""))
        assertEquals(listOf("Alpha", "B"), after.all.map { it.name })
        assertEquals("Does things", after.all.first().line)
        assertEquals(listOf(Plugin.Words("Updating", isBusy = true), Plugin.Words("Waiting", isBusy = true)), after.all.map { it.mark })
        assertEquals(listOf("a", "b"), after.changed.map { it.id })
    }

    @Test fun showsASavedChangeUntilTheListIsReadAgain() {
        val saved = plugins(plugin("a")).withOptions("a", json("""{"enabled":false}""") as kotlinx.serialization.json.JsonObject)
        assertEquals(Plugin.State.OFF, saved.all.single().installed?.state)
        assertEquals(Plugin.Words("Disabled"), saved.all.single().mark)
    }

    @Test fun isPendingUntilTheServerSaysWhatIsInstalled() {
        assertTrue(Plugins().isPending)
        assertTrue(Plugins().withStore(store()).isPending)
        assertFalse(plugins().isPending)
    }

    private val some = plugins(
        listOf(
            plugin("on"), plugin("off", settings, """{"enabled":false,"configuration":{}}"""), plugin("fresh", settings, "null"),
            plugin("broken", """"description":"Reads the wind""""),
        ).joinToString(","),
        """{"name":"chart","version":"1.0.0"}""",
        store(installing = entry("coming", """"isInstalling":true""")).toString(),
    ).hear(json("""{"type":"PROVIDERSTATUS","data":[{"id":"broken","message":"No wind","type":"error","statusType":"plugin"}]}"""))

    private fun shown(query: String, filter: PluginFilter) = some.groups(query, filter).map { group -> group.title to group.plugins.map { it.id } }

    @Test fun groupsTheNewOnesThoseThatNeedSetupAndTheRest() {
        assertEquals(listOf("New" to listOf("coming"), "Needs setup" to listOf("fresh"), "Installed" to listOf("broken", "chart", "off", "on")), shown("", PluginFilter.ALL))
        assertEquals(listOf(false, true, true), some.groups("", PluginFilter.ALL).map { it.saysStatus })
    }

    @Test fun filtersByWhetherAPluginIsEnabledAndWhetherItHasAProblem() {
        // A web app has nothing to enable, so it is always working.
        assertEquals(listOf("Installed" to listOf("broken", "chart", "on")), shown("", PluginFilter.ON))
        assertEquals(listOf("Needs setup" to listOf("fresh"), "Installed" to listOf("off")), shown("", PluginFilter.OFF))
        assertEquals(listOf("Installed" to listOf("broken")), shown("", PluginFilter.PROBLEMS))
    }

    @Test fun searchesTheInstalledOnesAndTheOnesOnTheirWay() {
        assertEquals(listOf("Installed" to listOf("broken")), shown("wind", PluginFilter.ALL))
        assertEquals(listOf("New" to listOf("coming")), shown("comin", PluginFilter.ALL))
        assertEquals(emptyList<Any>(), shown("wind", PluginFilter.OFF))
        assertEquals(emptyList<Any>(), shown("nothing like it", PluginFilter.ALL))
    }

    @Test fun saysWhichVersionsAnUpdateGoesBetweenAndWhichPluginsHaveOne() {
        val lists = plugins(plugin("wind") + "," + plugin("depth") + "," + plugin("tides") + "," + plugin("same"))
        val found = lists.withStore(store(
            updates = entry("wind", """"version":"2.0.0"""") + "," + entry("depth", """"version":"1.5.0""""),
            installing = entry("depth", """"pendingVersion":"1.4.0","isInstalling":false,"installFailed":true""") + "," + entry("tides", """"pendingVersion":"3.0.0","isInstalling":true"""),
        ))
        fun versions(id: String) = found.all.first { it.id == id }.versions
        assertEquals("1.0.0 to 2.0.0", versions("wind"))
        // Trying again after a failure goes to the newest.
        assertEquals("1.0.0 to 1.5.0", versions("depth"))
        assertEquals("1.0.0 to 3.0.0", versions("tides"))
        assertEquals("1.0.0", versions("same"))
        assertEquals(listOf("depth", "tides", "wind"), found.updates.map { it.id })
        assertTrue(found.knowsUpdates)
        // Without the internet the server says so, and its news of a change leaves that as it was.
        val offline = lists.withStore(json("""{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":false}"""))
        assertFalse(offline.knowsUpdates)
        assertFalse(offline.hear(json("""{"type":"APP_STORE_CHANGED","data":{"installing":[],"installed":[],"updates":[]}}""")).knowsUpdates)
        assertFalse(lists.knowsUpdates)
        // Before the store has answered nothing is known, and news of a change doesn't say.
        assertTrue(lists.isStorePending)
        val event = json("""{"type":"APP_STORE_CHANGED","data":{"installing":[],"installed":[],"updates":[]}}""")
        assertTrue(lists.hear(event).hear(event).isStorePending)
        assertFalse(offline.isStorePending)
        assertFalse(found.isStorePending)
    }

    @Test fun anUpdateThatFailedIsStillAnUpdateThoughTheServerNoLongerListsItAsOne() {
        val lists = Plugins().withLists(
            Json.parseToJsonElement("""[{"id":"wind","packageName":"signalk-wind","name":"Wind","version":"1.0.0","data":{"enabled":true},"schema":{}},{"id":"depth","packageName":"signalk-depth","name":"Depth","version":"3.0.0","data":{},"schema":{}}]"""),
            Json.parseToJsonElement("[]"),
        )
        // What Signal K 2.39.0 says after a failure: the package is in `installing` and `available`, in neither `updates` nor `installed`.
        val failed = """{"available":[{"name":"signalk-wind","version":"2.0.0","installedVersion":"1.0.0"},{"name":"signalk-depth","version":"3.0.0","installedVersion":"3.0.0"}],"installed":[],"updates":[],
            "installing":[{"name":"signalk-wind","version":"2.0.0","installFailed":true},{"name":"signalk-depth","version":"3.0.0","installFailed":true}]}"""
        val after = lists.withStore(Json.parseToJsonElement(failed))
        val wind = after.all.single { it.id == "signalk-wind" }
        assertEquals("2.0.0", wind.installed?.update)
        assertTrue(wind.hasUpdate)
        assertEquals("1.0.0 to 2.0.0", wind.versions)
        // One that has nothing newer to go to failed at something else: it is listed, with nothing to try again.
        assertEquals(listOf("signalk-depth", "signalk-wind"), after.updates.map { it.id })
        assertFalse(after.all.single { it.id == "signalk-depth" }.hasUpdate)
        assertEquals(mapOf("signalk-wind" to "2.0.0"), failedUpdates(Json.parseToJsonElement(failed)))
    }

    @Test fun anUpdateThatFailedWithoutTheInternetCanStillBeTriedAgain() {
        val lists = Plugins().withLists(
            Json.parseToJsonElement("""[{"id":"wind","packageName":"signalk-wind","name":"Wind","version":"1.0.0","data":{"enabled":true},"schema":{}},{"id":"depth","packageName":"signalk-depth","name":"Depth","version":"3.0.0","data":{},"schema":{}},{"id":"tides","packageName":"signalk-tides","name":"Tides","version":"1.0.0","data":{},"schema":{}}]"""),
            Json.parseToJsonElement("[]"),
        )
        // What Signal K 2.39.0 says when it can't reach npm: nothing on offer, and what failed is still among what is changing, with the version that is installed and the one that was asked for.
        val offline = Json.parseToJsonElement(
            """{"available":[],"installed":[],"updates":[],"storeAvailable":false,"installing":[{"name":"signalk-wind","version":"1.0.0","pendingVersion":"2.0.0","installFailed":true},{"name":"signalk-depth","version":"3.0.0","pendingVersion":"3.0.0","installFailed":true},{"name":"signalk-tides","version":"2.0.0","installFailed":true,"isRemove":true}]}""",
        )
        fun Plugins.one(id: String) = all.single { it.id == id }
        // An app that starts then has only the version that failed to go by.
        val started = lists.withStore(offline)
        assertEquals("2.0.0", started.one("signalk-wind").installed?.update)
        assertEquals("1.0.0 to 2.0.0", started.one("signalk-wind").versions)
        // What failed at the version that is installed, or at being removed, has nothing to try again.
        assertFalse(started.one("signalk-depth").hasUpdate)
        assertFalse(started.one("signalk-tides").hasUpdate)
        // What the store last offered stands, which can be newer than what failed.
        val online = """{"available":[{"name":"signalk-wind","version":"2.5.0","installedVersion":"1.0.0"}],"installed":[],"updates":[],"installing":[{"name":"signalk-wind","version":"2.0.0","installFailed":true}]}"""
        val kept = lists.withStore(Json.parseToJsonElement(online)).withStore(offline)
        assertEquals("2.5.0", kept.one("signalk-wind").installed?.update)
        // The server's news of the failure says nothing of what is on offer either.
        val news = Json.parseToJsonElement("""{"type":"APP_STORE_CHANGED","data":{"installed":[],"updates":[],"installing":[{"name":"signalk-wind","version":"2.0.0","installFailed":true}]}}""")
        assertEquals("2.0.0", lists.withStore(Json.parseToJsonElement("""{"available":[],"installed":[],"updates":[],"installing":[]}""")).hear(news).one("signalk-wind").installed?.update)
        // With the internet back the store's word counts again: nothing newer is nothing to try.
        val back = """{"available":[{"name":"signalk-wind","version":"1.0.0","installedVersion":"1.0.0"}],"installed":[],"updates":[],"installing":[{"name":"signalk-wind","version":"2.0.0","installFailed":true}]}"""
        val refused = kept.withStore(Json.parseToJsonElement(back))
        assertFalse(refused.one("signalk-wind").hasUpdate)
        // Losing the internet again, or news of a change, doesn't bring back what the store had nothing newer for.
        assertFalse(refused.withStore(offline).one("signalk-wind").hasUpdate)
        assertFalse(refused.hear(news).withStore(offline).one("signalk-wind").hasUpdate)
        // One the server says not to update isn't offered again.
        assertEquals(emptyMap<String, String>(), failedUpdates(Json.parseToJsonElement(online.replace(""""installedVersion":"1.0.0"""", """"installedVersion":"1.0.0","updateDisabled":true"""))))
    }

    @Test fun oneSomeoneAskedToInstallCountsAsBeingInstalledUntilItIsLetGo() {
        val lists = plugins(plugin("wind") + "," + plugin("depth"), store = """{"available":[],"installed":[],"updates":[],"installing":[{"name":"depth","version":"2.0.0","installFailed":true}],"storeAvailable":false}""")
        // What was known of one the boat doesn't have, from the store's offer before npm's search went out of reach.
        val offered = plugins(store = """{"available":[{"name":"tides","version":"3.0.0","displayName":"Tides"}],"installed":[],"updates":[],"installing":[]}""").catalog(
            json("""{"available":[{"name":"tides","version":"3.0.0","displayName":"Tides"}],"installed":[],"updates":[],"installing":[]}"""),
        ).all.single()
        val held = lists.holding("wind", lists.all.first { it.id == "wind" }).holding("depth", null).holding("tides", offered).holding("moon", null)
        fun Plugins.one(id: String) = all.single { it.id == id }
        // One the boat has is being updated, and one it doesn't have is being installed and stays listed as it was known.
        assertEquals(PluginChange(PluginChange.Step.WORKING, PluginChange.Kind.UPDATE), held.one("wind").change)
        assertEquals(PluginChange(PluginChange.Step.WORKING, PluginChange.Kind.INSTALL), held.one("tides").change)
        assertEquals("Tides" to "3.0.0", held.one("tides").let { it.name to it.version })
        assertEquals(listOf("depth", "tides", "wind"), held.all.map { it.id })
        assertEquals(listOf("depth", "tides", "wind"), held.changed.map { it.id })
        // What the store says of one comes first, also how an earlier try ended. One nothing is known of isn't listed.
        assertEquals(PluginChange.Step.FAILED, held.one("depth").change?.step)
        // The store's next answer and the server's news leave the hold as it is.
        val later = held.withStore(json("""{"available":[],"installed":[],"updates":[],"installing":[],"storeAvailable":false}""")).hear(json("""{"type":"APP_STORE_CHANGED","data":{"installing":[],"installed":[],"updates":[]}}"""))
        assertEquals(listOf("depth", "tides", "wind"), later.changed.map { it.id })
        assertEquals(PluginChange.Step.WORKING, later.one("depth").change?.step)
        // Once the store lists one as changing, that is what it says.
        val listed = later.withStore(json("""{"available":[],"installed":[],"updates":[],"installing":[{"name":"tides","version":"3.0.0","isWaiting":true}]}"""))
        assertEquals(PluginChange.Step.WAITING, listed.one("tides").change?.step)
        val free = later.letGo("wind").letGo("depth").letGo("tides").letGo("moon")
        assertEquals(listOf("depth", "wind"), free.all.map { it.id })
        assertEquals(emptyList<String>(), free.changed.map { it.id })
        assertTrue(held.packaged != free.packaged)
    }

    @Test fun signalKsOwnUpdateIsNotAPlugin() {
        // What Signal K 2.39.0 lists of itself while it installs its own update: one entry among what is changing, and nowhere else.
        val itself = """{"name":"signalk-server","version":"99.0.0","isPlugin":false,"isWebapp":false,"npmUrl":null"""
        for (how in listOf(""""isInstalling":true""", """"isWaiting":true""", """"installFailed":true""")) {
            val found = plugins(plugin("wind"), store = """{"available":[],"installed":[],"updates":[],"installing":[$itself,$how}]}""")
            assertEquals(how, listOf("wind"), found.all.map { it.id })
            assertEquals(how, listOf("Installed"), found.groups("", PluginFilter.ALL).map { it.title })
            assertEquals(how, emptyList<Any>(), found.groups("server", PluginFilter.ALL))
            assertEquals(how, emptyList<Any>(), found.groups("", PluginFilter.PROBLEMS))
        }
    }
}
