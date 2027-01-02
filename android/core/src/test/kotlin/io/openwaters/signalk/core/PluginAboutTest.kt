package io.openwaters.signalk.core

import io.openwaters.signalk.core.PluginAbout.Fact
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PluginAboutTest {
    private fun json(text: String) = Json.parseToJsonElement(text)
    private fun plugin(entry: String, installed: Boolean = true, updates: String = ""): Plugin {
        val lists = Plugins().withLists(json(if (installed) """[{"id":"wind","packageName":"signalk-wind","name":"Wind","version":"1.4.0","data":{"enabled":true}}]""" else "[]"), json("[]"))
        val listed = """{"name":"signalk-wind","version":"1.5.0",$entry}"""
        val store = json("""{"available":[$listed],"installed":[${if (installed) listed else ""}],"updates":[$updates],"installing":[]}""")
        // One that isn't installed is only in what the store offers.
        return lists.withStore(store).let { found -> found.all.find { it.id == "signalk-wind" } ?: found.catalog(store).all.single() }
    }
    private val day = { written: String -> written.take(10) }

    @Test fun saysTheFactsOfAPluginInTheOrderOfThePage() {
        val entry = """"author":"Ada <ada@example.com>","updated":"2026-03-04T10:00:00Z","categories":["Weather","Utility"],"isPlugin":true,"isWebapp":true,"isWasm":true,
            "npmUrl":"https://www.npmjs.com/package/signalk-wind","githubUrl":"https://www.github.com/ada/wind","indicators":{"checks":[{"id":"compatible","status":"ok"},{"id":"loads","status":"ok"},{"id":"activates","status":"ok"}]}"""
        val wind = plugin(entry, updates = """{"name":"signalk-wind","version":"1.5.0","updateDisabled":true}""")
        assertEquals(
            listOf(
                Fact("Checks", "Installs and starts"), Fact("Author", "Ada"), Fact("Updated", "2026-03-04"), Fact("Version", "1.4.0"),
                Fact("Newest version", "1.5.0, but updates are disabled on this server"), Fact("Type", "Plugin with an app, built as WebAssembly"),
                Fact("Categories", "Weather, Utility"), Fact("Package", "signalk-wind", "https://www.npmjs.com/package/signalk-wind"),
                Fact("Website", "github.com", "https://www.github.com/ada/wind"),
            ),
            PluginAbout.facts(wind, null, isPending = false, date = day),
        )
        // While the store is asked, and once it has checks of its own to show, the list's word on the tests is left out.
        assertFalse(PluginAbout.facts(wind, null, isPending = true, date = day).any { it.label == "Checks" })
        val checked = PluginAbout(json("""{"indicators":{"checks":[{"id":"installs","status":"ok","title":"Installs"}]},"githubUrl":"https://example.com/elsewhere"}"""))
        val facts = PluginAbout.facts(wind, checked, isPending = false, date = day)
        assertFalse(facts.any { it.label == "Checks" })
        // The store's own word on where its code is comes first.
        assertEquals(Fact("Website", "example.com", "https://example.com/elsewhere"), facts.last())
    }

    @Test fun saysOnlyWhatIsKnownOfAPluginTheStoreSaysLittleAbout() {
        val bare = plugin(""""indicators":{"checks":[{"id":"loads","status":"fail"}]}""", installed = false)
        assertEquals(
            listOf(Fact("Checks", "Problems found", isProblem = true), Fact("Version", "1.5.0"), Fact("Package", "signalk-wind")),
            PluginAbout.facts(bare, null, isPending = false, date = day),
        )
        // An address that is no web page is no link, and a day that can't be read is left out.
        val odd = plugin(""""npmUrl":"javascript:alert(1)","githubUrl":"ftp://example.com","updated":"soon"""", installed = false)
        assertEquals(listOf(Fact("Version", "1.5.0"), Fact("Package", "signalk-wind")), PluginAbout.facts(odd, null, isPending = false) { null })
        // An address nothing can read gives way to one that can be, and its case says nothing.
        val mixed = plugin(""""npmUrl":"HTTPS://www.npmjs.com/package/signalk-wind","githubUrl":"https://exa mple.com/x"""", installed = false)
        assertEquals(Fact("Website", "npmjs.com", "https://www.npmjs.com/package/signalk-wind"), PluginAbout.facts(mixed, null, isPending = false) { null }.last())
        assertEquals("mywww.example.com", PluginAbout.hostOf("https://mywww.example.com/x"))
        assertEquals("example.com", PluginAbout.hostOf("https://WWW.Example.com/x"))
    }

    @Test fun knowsWhatTheAuthorWroteAtLength() {
        val full = PluginAbout(json("""{"readme":"# Wind","changelog":"## 1.5.0","changelogFormat":"markdown","screenshots":["/a.png","https://example.com/b.png",3]}"""))
        assertTrue(full.hasReadme)
        assertTrue(full.hasChanges)
        assertEquals(listOf("/a.png", "https://example.com/b.png"), full.screenshots)
        // Without release notes the server makes a list of version numbers, which Versions already shows.
        val made = PluginAbout(json("""{"readme":"","changelog":"1.5.0","changelogFormat":"synthesized"}"""))
        assertFalse(made.hasReadme)
        assertFalse(made.hasChanges)
        assertFalse(PluginAbout(json("""{"changelog":"  ","changelogFormat":"markdown"}""")).hasChanges)
        assertEquals(null, made.screenshots)
        assertFalse(PluginAbout(null).hasReadme)
        // The pictures the boat serves itself come first, and one listed twice is one.
        assertEquals(listOf("/p/a.png"), PluginAbout(json("""{"screenshots":["https://unpkg.com/a.png"],"installedScreenshotUrls":["/p/a.png","/p/a.png"]}""")).screenshots)
        assertEquals(listOf("/p/a.png"), PluginAbout.onBoat(listOf("https://unpkg.com/a.png", "/p/a.png", "//cdn.example.com/a.png", "/p/a.png")))
        // The store names what a plugin requires as names or as things with a name.
        val named = PluginAbout(json("""{"requires":[{"name":"charts","installed":false},"depth"],"recommends":[{"name":"log"}]}"""))
        assertEquals(listOf("depth", "charts"), PluginAbout.others(listOf("depth"), named.requires))
        assertEquals(listOf("log"), PluginAbout.others(emptyList(), named.recommends))
        assertEquals(listOf("depth"), PluginAbout.others(listOf("depth", "depth"), null))
    }
}
