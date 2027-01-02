import Foundation
import Testing

@testable import SignalKCore

private func json(_ text: String) -> JSON { try! JSON.parse(text) }

/// A value with more fields, written as JSON.
private func with(_ base: JSON.Object, _ more: String) -> JSON { .object(base.merging(json(more).object!)) }

private func plugin(_ package: String, _ more: String = "{}") -> JSON {
    with(["id": .string(package), "packageName": .string(package), "name": .string(package), "version": "1.0.0", "data": json(#"{"enabled": true}"#)], more)
}

private func entry(_ name: String, _ more: String = "{}") -> JSON { with(["name": .string(name), "version": "1.0.0"], more) }

private func store(available: [JSON] = [], installed: [JSON] = [], updates: [JSON] = [], installing: [JSON] = []) -> JSON {
    .object(["available": .array(available), "installed": .array(installed), "updates": .array(updates), "installing": .array(installing)])
}

private func only(plugins: [JSON] = [], webapps: [JSON] = [], store: JSON? = nil, statuses: JSON? = nil) -> Plugin {
    Plugin.withStatuses(Plugin.all(plugins: .array(plugins), webapps: .array(webapps), store: store), statuses)[0]
}

/// The web's cases for the same rules are in src/plugins/model.test.ts.
struct PluginTests {
    // The web's cases are in src/plugins/catalog.test.ts.
    @Test func ranksByRecommendationsAsWellAsDownloads() {
        func metrics(_ downloads: Int) -> String { #"{"indicators": {"rawMetrics": {"downloadsPerWeek": \#(downloads), "stars": 0}}}"# }
        let available =
            [
                entry("mine", metrics(9000)), entry("downloaded", metrics(100)), entry("recommended", metrics(90)),
                with(entry("abandoned", metrics(100)).object!, #"{"deprecated": true}"#)
            ] + ["x", "y", "z"].map { entry($0, #"{"recommends": ["recommended"]}"#) }
        let plugins = Plugin.all(plugins: .array([plugin("mine")]), webapps: .array([]), store: store(available: available))
        let popular = Plugin.offered(plugins, rank: Plugin.rank(plugins)).popular.map(\.id)
        #expect(Array(popular.prefix(2)) == ["recommended", "downloaded"])
        #expect(!popular.contains("abandoned"))
        #expect(!popular.contains("mine"))
    }

    @Test func listsACategoryWithTheStarterSetFirst() {
        let starters = StarterSet("## Charts\n| Plugin | Name | Short line |\n| --- | --- | --- |\n| [ours](https://example.com) | Ours | Draws |\n")
        func charts(_ downloads: Int) -> String {
            #"{"categories": ["Chart Plotters"], "indicators": {"rawMetrics": {"downloadsPerWeek": \#(downloads)}}}"#
        }
        let available = [entry("small", charts(10)), entry("ours"), entry("big", charts(1000)), entry("elsewhere")]
        let plugins = Plugin.all(plugins: .array([]), webapps: .array([]), store: store(available: available), starters: starters)
        #expect(Plugin.inCategory(0, of: plugins, rank: Plugin.rank(plugins)).map(\.id) == ["ours", "big", "small"])
    }

    @Test func saysWhatIsInstalledAlongWithAPlugin() {
        let available = [entry("a", #"{"requires": ["b", "c", "unknown"]}"#), entry("b", #"{"displayName": "Bee"}"#), entry("c")]
        let plugins = Plugin.all(plugins: .array([plugin("c")]), webapps: .array([]), store: store(available: available))
        let names = plugins.first { $0.id == "a" }!.comesAlong(among: plugins)
        #expect(names == ["Bee", "unknown"])
        // The store's details say what the server installs by, when its list of everything leaves that out.
        let quiet = plugins.first { $0.id == "b" }!
        #expect(quiet.comesAlong(among: plugins).isEmpty)
        #expect(quiet.comesAlong(among: plugins, required: ["c", "a"]) == ["A"])
        #expect(plugins.first { $0.id == "a" }!.comesAlong(among: plugins, required: []).isEmpty)
        #expect(Plugin.alongWith(names) == "It needs Bee and unknown, which are installed with it.")
        #expect(Plugin.alongWith(["Bee"]) == "It needs Bee, which is installed with it.")
        #expect(Plugin.alongWith(["a", "b", "c"]) == "It needs a, b, and c, which are installed with it.")
    }

    @Test func saysWhichVersionAnUpdateGoesTo() {
        let plugins = json(#"[{"id": "a", "packageName": "a", "name": "A", "version": "1.0.0", "data": {}}]"#)
        func one(_ store: String) -> Plugin { Plugin.all(plugins: plugins, store: json(store))[0] }
        #expect(one(#"{"installed": [{"name": "a"}], "updates": [{"name": "a", "version": "1.2.0"}], "installing": []}"#).updateVersion == "1.2.0")
        #expect(one(#"{"installed": [{"name": "a"}], "updates": [], "installing": []}"#).updateVersion == nil)
        // Signal K lists one whose update failed as changing, and no longer among its updates.
        let failed = one(#"{"installed": [{"name": "a", "version": "1.2.0"}], "updates": [], "installing": [{"name": "a", "installFailed": true, "pendingVersion": "1.2.0"}]}"#)
        #expect(failed.updateVersion == "1.2.0" && failed.versions == "1.0.0 to 1.2.0")
        // Not while it is on its way or done, and not one the server holds back.
        #expect(one(#"{"installed": [{"name": "a"}], "updates": [], "installing": [{"name": "a", "isInstalling": true, "pendingVersion": "1.2.0"}]}"#).updateVersion == nil)
        #expect(one(#"{"installed": [{"name": "a"}], "updates": [{"name": "a", "version": "1.2.0"}], "installing": [{"name": "a", "pendingVersion": "1.2.0"}]}"#).updateVersion == nil)
        #expect(one(#"{"installed": [{"name": "a"}], "updates": [{"name": "a", "version": "1.2.0", "updateDisabled": true}], "installing": []}"#).updateVersion == nil)
        // Whatever version failed, trying again goes to the newest.
        #expect(one(#"{"installed": [{"name": "a", "version": "1.2.0"}], "updates": [], "installing": [{"name": "a", "installFailed": true, "pendingVersion": "1.1.0"}]}"#).updateVersion == "1.2.0")
        // The newest is no update of something newer, such as a beta someone chose.
        #expect(one(#"{"installed": [{"name": "a", "version": "0.9.0"}], "updates": [], "installing": [{"name": "a", "installFailed": true, "pendingVersion": "0.9.0"}]}"#).updateVersion == nil)
        #expect(one(#"{"installed": [{"name": "a", "version": "1.0.0"}], "updates": [], "installing": [{"name": "a", "installFailed": true, "pendingVersion": "0.9.0"}]}"#).updateVersion == nil)
        // An uninstall that failed isn't an update to try again.
        #expect(one(#"{"installed": [{"name": "a"}], "updates": [], "installing": [{"name": "a", "isRemove": true, "installFailed": true}]}"#).updateVersion == nil)
    }

    /// Signal K lists its own update among what it installs, and nowhere else.
    @Test func leavesSignalKItselfOutOfThePlugins() {
        for flags in [#""isWaiting": true"#, #""isInstalling": true"#, #""installFailed": true"#] {
            let store = json(#"{"available": [], "installed": [], "updates": [], "installing": [{"name": "signalk-server", "version": "2.40.0", "isPlugin": false, "isWebapp": false, "npmUrl": null, \#(flags)}]}"#)
            #expect(Plugin.all(plugins: json("[]"), webapps: json("[]"), store: store).isEmpty)
            var plugins = Plugins()
            plugins.hear(plugins: json("[]"), webapps: json("[]"))
            plugins.hear(store: store)
            #expect(plugins.all.isEmpty && plugins.changed.isEmpty && Plugin.search(plugins.all)("server").isEmpty)
        }
    }

    /// An install someone asked for here counts as under way until the store says what became of it.
    @Test func saysThatAnInstallAskedForIsUnderWay() {
        var plugins = Plugins()
        plugins.hear(plugins: json(#"[{"id": "a", "packageName": "a", "name": "A", "version": "1.0.0", "data": {}}]"#), webapps: json("[]"))
        plugins.hear(store: json(#"{"available": [{"name": "b", "version": "1.0.0", "isPlugin": true}], "installed": [{"name": "a"}], "updates": [], "installing": []}"#))
        func one(_ id: String) -> Plugin? { plugins.all.first { $0.id == id } }
        #expect(one("b")?.change == nil && plugins.changed.isEmpty)
        plugins.hear(held: ["a", "b"])
        #expect(one("b")?.change == Plugin.Change(step: .working, kind: .install) && one("b")?.changeInProgress == "Installing…")
        #expect(one("a")?.change == Plugin.Change(step: .working, kind: .update))
        #expect(plugins.popular.first { $0.id == "b" }?.change?.step == .working)
        #expect(plugins.changed.map(\.id).sorted() == ["a", "b"])
        // What the store says of one that waits its turn stays.
        plugins.hear(store: json(#"{"available": [{"name": "b", "version": "1.0.0", "isPlugin": true}], "installed": [{"name": "a"}], "updates": [], "installing": [{"name": "b", "isWaiting": true}]}"#))
        #expect(one("b")?.changeInProgress == "Waiting…")
        // While it is held, how a try ended is an earlier one's: this one is on its way.
        plugins.hear(store: json(#"{"available": [{"name": "b", "version": "1.0.0", "isPlugin": true}], "installed": [{"name": "a"}], "updates": [], "installing": [{"name": "b", "installFailed": true}]}"#))
        #expect(one("b")?.changeInProgress == "Installing…")
        // Let go of, it shows how it ended.
        plugins.hear(held: ["a"])
        #expect(one("b")?.change?.step == .failed)
        plugins.hear(held: ["a", "b"])
        // A server that lost the internet leaves out what isn't installed. The one asked for stays, as it was known.
        plugins.hear(store: json(#"{"available": [], "installed": [{"name": "a"}], "updates": [], "installing": [], "storeAvailable": false}"#))
        #expect(one("b")?.changeInProgress == "Installing…" && one("b")?.version == "1.0.0")
        plugins.hear(held: ["a"], removing: ["a"])
        #expect(one("a")?.change == Plugin.Change(step: .working, kind: .uninstall) && one("b") == nil)
        plugins.hear(held: [])
        #expect(one("a")?.change == nil)
    }

    @Test func saysWhatHappensToOneInTheStore() {
        let one = only(store: store(available: [entry("a")], installing: [entry("a", #"{"isInstalling": true}"#)]))
        #expect(one.storeMark == "Installing")
        #expect(one.changeInProgress == "Installing…")
        #expect(only(store: store(available: [entry("a")], installing: [entry("a", #"{"isWaiting": true}"#)])).changeInProgress == "Waiting…")
        #expect(only(plugins: [plugin("a")]).storeMark == "Installed")
        #expect(only(store: store(available: [entry("a")])).storeMark == nil)
    }

    @Test func worksFromTheInstalledPluginsAlone() {
        let one = only(plugins: [plugin("signalk-tides")])
        #expect(one.id == "signalk-tides")
        #expect(one.name == "Tides")
        #expect(one.inStarterSet)
        #expect(one.installed?.version == "1.0.0")
    }

    @Test func hasNoLineForOneWhoseDescriptionIsOnlyItsName() {
        #expect(only(plugins: [plugin("udp-nmea", #"{"name": "UDP Sender", "description": "UDP sender"}"#)]).line == "")
        #expect(only(plugins: [plugin("udp-nmea", #"{"name": "UDP-Sender", "description": "UDP sender."}"#)]).line == "")
        #expect(only(plugins: [plugin("udp-nmea", #"{"name": "UDP Sender", "description": "Sends over UDP"}"#)]).line == "Sends over UDP")
    }

    @Test func combinesAPluginItsWebAppAndItsCatalogEntry() {
        let all = Plugin.all(
            plugins: .array([plugin("some-app", #"{"id": "app"}"#)]),
            webapps: json(#"[{"name": "some-app", "keywords": ["signalk-webapp"], "signalk": {"displayName": "Some App"}}]"#),
            store: store(available: [entry("some-app", #"{"version": "2.0.0"}"#)], updates: [entry("some-app", #"{"version": "2.0.0"}"#)]))
        #expect(all.count == 1)
        #expect(all[0].name == "Some App")
        #expect(all[0].installed?.open == "/some-app/")
        #expect(all[0].installed?.update == "2.0.0")
        #expect(all[0].installed?.version == "1.0.0")
        #expect(all[0].installed?.plugin?.id == "app")
    }

    @Test func opensAWebAppOnlyWhereItCan() {
        let off = only(plugins: [plugin("a", #"{"data": {"enabled": false}}"#)], webapps: [json(#"{"name": "a", "keywords": ["signalk-webapp"]}"#)])
        #expect(off.installed?.open == nil)
        // One made for the standard admin UI opens inside it.
        let inside = only(webapps: [json(#"{"name": "@a/b-c", "version": "1.0.0", "keywords": ["signalk-embeddable-webapp"]}"#)])
        #expect(inside.installed?.open == "/admin/#/e/_a_b_c")
        let this = only(webapps: [json(#"{"name": "signalk-ui", "version": "1.0.0", "keywords": ["signalk-webapp"]}"#)])
        #expect(this.installed?.open == nil)
    }

    @Test func leavesOutTheStandardAdminUI() {
        #expect(Plugin.all(webapps: json(#"[{"name": "@signalk/server-admin-ui", "version": "1.0.0"}]"#)).isEmpty)
    }

    @Test(arguments: [
        (#"{"isWaiting": true}"#, Plugin.Change(step: .waiting, kind: .install)),
        (#"{"isInstalling": true}"#, Plugin.Change(step: .working, kind: .install)),
        ("{}", Plugin.Change(step: .done, kind: .install)),
        (#"{"installFailed": true}"#, Plugin.Change(step: .failed, kind: .install)),
        (#"{"isRemoving": true}"#, Plugin.Change(step: .working, kind: .uninstall)),
        (#"{"isRemove": true}"#, Plugin.Change(step: .done, kind: .uninstall))
    ])
    func readsWhatIsHappening(flags: String, change: Plugin.Change) {
        #expect(only(store: store(installing: [entry("a", flags)])).change == change)
    }

    @Test func saysWhereAnUpdateGoes() {
        func line(_ more: String) -> String? { only(plugins: [plugin("a")], store: store(installing: [entry("a", more)])).versions }
        #expect(line(#"{"isInstalling": true, "pendingVersion": "2.0.0"}"#) == "1.0.0 to 2.0.0")
        #expect(line(#"{"pendingVersion": "2.0.0"}"#) == "1.0.0 to 2.0.0")
        #expect(line("{}") == nil)
        // An older version than the newest, chosen on its page, is what it goes to.
        let updates = [entry("a", #"{"version": "2.0.0"}"#)]
        let chosen = only(plugins: [plugin("a")], store: store(updates: updates, installing: [entry("a", #"{"pendingVersion": "1.5.0"}"#)]))
        #expect(chosen.versions == "1.0.0 to 1.5.0")
        let failed = only(
            plugins: [plugin("a")], store: store(updates: updates, installing: [entry("a", #"{"pendingVersion": "1.5.0", "installFailed": true}"#)]))
        #expect(failed.versions == "1.0.0 to 2.0.0")
    }

    @Test func callsInstallingOverAnInstalledVersionAnUpdate() {
        let one = only(plugins: [plugin("a")], store: store(installing: [entry("a", #"{"isInstalling": true}"#)]))
        #expect(one.change == Plugin.Change(step: .working, kind: .update))
        #expect(one.mark == "Updating")
    }

    @Test func takesTheLiveStatusOverTheOneListed() {
        let list = Plugin.all(plugins: .array([plugin("a"), plugin("b", #"{"statusMessage": "Started"}"#)]))
        let said = Plugin.withStatuses(
            list,
            json(
                #"""
                [{"id": "a", "message": "No GPS", "type": "error", "statusType": "plugin"},
                 {"id": "b", "message": "Connected", "statusType": "provider"}]
                """#))
        #expect(said[0].installed?.status?.message == "No GPS")
        #expect(said[0].statusLine == ("No GPS", true))
        #expect(list[0].installed?.status == nil)
        // A connection can have a plugin's ID.
        #expect(said[1] == list[1])
        #expect(said[1].installed?.status?.message == "Started")
    }

    private static let settings = #""schema": {"type": "object", "properties": {"port": {"type": "string"}}}"#

    @Test(arguments: [
        (#"{"data": {"enabled": true}}"#, Plugin.State.on),
        // Off once it has been set up.
        ("{\(settings), \"data\": {\"enabled\": false, \"configuration\": {}}}", .off),
        // In need of setup when its settings were never saved.
        ("{\(settings), \"data\": null}", .setup),
        // Off when it has no settings to save, or came with the server.
        (#"{"data": null}"#, .off),
        ("{\(settings), \"data\": null, \"bundled\": true}", .off)
    ])
    func saysWhetherAPluginIsOn(more: String, state: Plugin.State) {
        #expect(only(plugins: [plugin("a", more)]).installed?.state == state)
    }

    @Test func givesAWebAppNothingToTurnOn() {
        let app = only(webapps: [json(#"{"name": "a", "version": "1.0.0"}"#)])
        #expect(app.installed != nil)
        #expect(app.installed?.state == nil)
        #expect(app.mark == nil)
        #expect(PluginFilter.on.matches(app))
        #expect(!PluginFilter.off.matches(app))
    }

    @Test func knowsAWebAssemblyPluginThatCantRun() {
        #expect(only(plugins: [plugin("a", #"{"type": "wasm"}"#)]).installed?.cantRun == false)
        let one = only(plugins: [plugin("a", #"{"type": "wasm", "state": "disabled"}"#)])
        #expect(one.installed?.cantRun == true)
        #expect(one.hasProblem)
        #expect(one.needsAttention)
        #expect(one.statusLine == ("WebAssembly is disabled", true))
    }

    @Test func countsAnAbandonedPluginAsAProblemButNotOneToActOn() {
        let one = only(store: store(available: [entry("a", #"{"deprecated": true}"#)]))
        #expect(one.hasProblem)
        #expect(!one.needsAttention)
        #expect(PluginFilter.problems.matches(one))
    }

    @Test func saysWhatKindOfThingItIs() {
        #expect(only(plugins: [plugin("a")]).kind == .plugin)
        #expect(only(plugins: [plugin("a", #"{"type": "wasm"}"#)]).isWasm)
        #expect(only(plugins: [plugin("a")], webapps: [json(#"{"name": "a"}"#)]).kind == .both)
        #expect(only(store: store(available: [entry("a", #"{"isWebapp": true}"#)])).kind == .app)
        #expect(only(store: store(available: [entry("a")])).kind == nil)
    }

    @Test func linksOnlyToWebPages() {
        let npm = "https://www.npmjs.com/package/a"
        let listed = only(store: store(available: [entry("a", #"{"npmUrl": "\#(npm)", "categories": ["AIS", "Utility"]}"#)]))
        #expect(listed.npm == npm)
        #expect(listed.website == npm)
        #expect(listed.categories == ["AIS", "Utility"])
        #expect(listed.category == 2)
        #expect(only(plugins: [plugin("a")]).npm == nil)
        // An author can put anything in a package's addresses.
        let unsafe = only(store: store(available: [entry("a", #"{"npmUrl": "javascript:alert(1)", "githubUrl": "javascript:alert(2)"}"#)]))
        #expect(unsafe.npm == nil)
        #expect(unsafe.website == nil)
    }

    @Test func keepsAnUpdateTheServerTurnedOffApart() {
        let one = only(plugins: [plugin("a")], store: store(updates: [entry("a", #"{"version": "2.0.0", "updateDisabled": true}"#)]))
        #expect(one.installed?.blockedUpdate == "2.0.0")
        #expect(!one.hasUpdate)
    }

    @Test(arguments: [("{}", false, true), (#"{"isInstalling": true}"#, true, false), ("{}", true, false), (#"{"installFailed": true}"#, true, true)])
    func knowsWhetherToOfferAnUpdate(flags: String, isChanging: Bool, expected: Bool) {
        let updates = [entry("a", #"{"version": "2.0.0"}"#)]
        let one = only(plugins: [plugin("a")], store: store(updates: updates, installing: isChanging ? [entry("a", flags)] : []))
        #expect(one.hasUpdate == expected)
    }

    @Test func makesNamesAndLines() {
        #expect(withoutPrefix("Signal K Tides") == "Tides")
        #expect(withoutPrefix("SignalK to SeaTalk") == "SignalK to SeaTalk")
        #expect(nameFromPackage("@signalk/tracks-plugin") == "Tracks")
        #expect(nameFromPackage("signalk-to-influxdb-v2-buffering") == "To influxdb v2 buffering")
        #expect(Plugin.shorten("Signal K plugin that logs trips") == "Logs trips")
        #expect(Plugin.shorten("A plugin and webapp for racing") == "A plugin and webapp for racing")
        let authored = only(store: store(available: [entry("a", #"{"author": "Ada Lovelace <ada@example.com> (https://example.com)"}"#)]))
        #expect(authored.author == "Ada Lovelace")
    }

    @Test func ordersByNameWhateverTheCapitals() {
        let all = Plugin.all(plugins: .array([plugin("b", #"{"name": "zulu"}"#), plugin("c", #"{"name": "Alpha"}"#), plugin("a", #"{"name": "mike"}"#)]))
        #expect(all.map(\.name) == ["Alpha", "mike", "zulu"])
    }

    // MARK: - The installed page

    @Test func groupsTheInstalledPage() {
        let settings = Self.settings
        let all = Plugin.all(
            plugins: .array([plugin("on"), plugin("new-here", "{\(settings), \"data\": null}"), plugin("off", #"{"data": {"enabled": false}}"#)]),
            store: store(installing: [entry("coming", #"{"isInstalling": true}"#)]))
        let groups = Plugin.groups(all)
        #expect(groups.map(\.title) == ["New", "Needs setup", "Installed"])
        #expect(groups.map { $0.plugins.map(\.id) } == [["coming"], ["new-here"], ["off", "on"]])
        #expect(all.first { $0.id == "off" }?.mark == "Disabled")
        #expect(all.first { $0.id == "coming" }?.mark == "Installing")
        #expect(Plugin.groups(all.filter(PluginFilter.off.matches)).map(\.title) == ["Needs setup", "Installed"])
        #expect(Plugin.groups([]).isEmpty)
    }

    @Test func filtersByWhatTheWebDoes() {
        #expect(PluginFilter.allCases.map(\.label) == ["All plugins", "Enabled", "Disabled", "With problems"])
        #expect(PluginFilter.allCases.map(\.empty) == ["", "Nothing is enabled", "Nothing is disabled", "No problems"])
        let failing = only(plugins: [plugin("a")], statuses: json(#"[{"id": "a", "message": "No GPS", "type": "error", "statusType": "plugin"}]"#))
        #expect(PluginFilter.problems.matches(failing))
        #expect(!PluginFilter.problems.matches(only(plugins: [plugin("a")])))
    }

    @Test func findsByNameLineAndKeyword() {
        let all = Plugin.all(
            plugins: .array([
                plugin("signalk-node-red", #"{"name": "Node-RED", "description": "Wires things together"}"#),
                plugin("signalk-tides"), plugin("other", #"{"name": "Other", "description": "Sends tides to the cloud"}"#)
            ]))
        let search = Plugin.search(all)
        #expect(search("").map(\.id) == all.map(\.id))
        #expect(search("nodered").map(\.id) == ["signalk-node-red"])
        #expect(search("red node").map(\.id) == ["signalk-node-red"])
        // The name counts for more than the line, and one wrong letter is forgiven when nothing matches exactly.
        #expect(search("tides").map(\.id) == ["signalk-tides", "other"])
        #expect(search("tidse").map(\.id) == ["signalk-tides", "other"])
        #expect(search("nothing like it").isEmpty)
    }

    @Test func forgivesOneLetter() {
        #expect(oneTypo("tides", "tidse"))
        #expect(oneTypo("tides", "tide"))
        #expect(oneTypo("tides", "tidess"))
        #expect(oneTypo("tides", "tidas"))
        #expect(!oneTypo("tides", "tads"))
        #expect(!oneTypo("tides", "tidesss"))
    }

    // MARK: - What the server says

    @Test func keepsUpWithTheServer() {
        var plugins = Plugins()
        #expect(plugins.isPending)
        plugins.hear(plugins: .array([plugin("a")]), webapps: .array([]))
        #expect(!plugins.isPending)
        #expect(plugins.installed.map(\.id) == ["a"])
        plugins.hear(saved: json(#"{"enabled": false}"#), plugin: "a")
        #expect(plugins.installed[0].mark == "Disabled")
        // Before the store has answered, an event about it has nothing to add to.
        let changed = json(#"{"type": "APP_STORE_CHANGED", "data": {"installed": [], "updates": [], "installing": [{"name": "b", "isInstalling": true}]}}"#)
        var heard = plugins.hear(event: changed)
        #expect(!heard)
        plugins.hear(store: store(available: [entry("b"), entry("c")]))
        #expect(plugins.all.map(\.id) == ["a", "b", "c"])
        #expect(plugins.changed.isEmpty)
        // The event leaves out what can be installed, which stays.
        heard = plugins.hear(event: changed)
        #expect(heard)
        #expect(plugins.all.map(\.id) == ["a", "b", "c"])
        #expect(plugins.changed.map(\.id) == ["b"])
        let status = json(#"{"type": "PROVIDERSTATUS", "data": [{"id": "a", "message": "No GPS", "type": "error", "statusType": "plugin"}]}"#)
        heard = plugins.hear(event: status)
        #expect(heard)
        #expect(plugins.installed[0].problems == [.error])
        heard = plugins.hear(event: status)
        #expect(!heard)
        heard = plugins.hear(event: json(#"{"type": "SERVERSTATISTICS", "data": {}}"#))
        #expect(!heard)
    }

    // MARK: - The starter set

    @Test func hasTheStarterSetOfItsContract() throws {
        let file = try String(contentsOf: Case.folder.appending(path: "starter-set.md"), encoding: .utf8)
        // Copy the file into StarterSetSource.swift when this fails.
        #expect(starterSetSource + "\n" == file)
        #expect(StarterSet.shared.categories.count == 10)
        #expect(StarterSet.shared.categories.first == "Charts and places")
        #expect(StarterSet.shared.entries.count == 100)
        #expect(StarterSet.shared.entries["signalk-anchoralarm-plugin"] == .init(name: "Anchor Alarm", line: "Watches for a dragging anchor", category: 1))
        for (id, entry) in StarterSet.shared.entries { #expect(appNames[id] == entry.name) }
    }

    // MARK: - Starting for the first time

    @Test func startsWithItsDefaults() {
        #expect(SchemaForm.startingConfiguration(nil) == json("{}"))
        #expect(SchemaForm.startingConfiguration(json(#"{"properties": {}}"#)) == json("{}"))
        let defaults = json(
            #"""
            {"type": "object", "required": ["port"], "properties": {
              "port": {"type": "number", "default": 10110}, "name": {"type": "string"},
              "advanced": {"type": "object", "properties": {"retry": {"type": "boolean", "default": true}, "more": {"type": "object", "properties": {}}}}}}
            """#)
        #expect(SchemaForm.startingConfiguration(defaults)?.isSame(as: json(#"{"port": 10110, "advanced": {"retry": true, "more": {}}}"#)) == true)
    }

    @Test func startsWithEmptyListsAndWhatAChoiceBrings() {
        let lists = json(#"{"required": ["paths"], "properties": {"paths": {"type": "array", "items": {"type": "string"}}, "group": {"type": "object", "properties": {"more": {"type": "array"}}}}}"#)
        #expect(SchemaForm.startingConfiguration(lists)?.isSame(as: json(#"{"paths": [], "group": {"more": []}}"#)) == true)
        // A default of nothing is no default, as the standard admin UI has it.
        #expect(SchemaForm.startingConfiguration(json(#"{"properties": {"rate": {"type": "number", "default": null}}}"#)) == json("{}"))
        // Where nothing is one of a required setting's choices, it stays the default, as on the web. The app's form has no
        // way to show that choice, so the settings are asked for first.
        let choosesNothing = json(#"{"required": ["unit"], "properties": {"unit": {"enum": [null, "m", "ft"], "default": null}}}"#)
        #expect(SchemaForm.startingConfiguration(choosesNothing) == nil)
        // Not required, it is no default, and the plugin starts without it.
        let mayChoose = json(#"{"properties": {"unit": {"enum": [null, "m", "ft"], "default": null}}}"#)
        #expect(SchemaForm.startingConfiguration(mayChoose) == json("{}"))
        let choice = #"""
            {"properties": {"mode": {"type": "string", "enum": ["tcp", "udp"], "default": "tcp"}},
             "dependencies": {"mode": {"oneOf": [
               {"properties": {"mode": {"const": "tcp"}, "port": {"type": "number", "default": 10110}}, "required": ["port"]},
               {"properties": {"mode": {"const": "udp"}, "host": {"type": "string"}}, "required": ["host"]}]}}}
            """#
        #expect(SchemaForm.startingConfiguration(json(choice))?.isSame(as: json(#"{"mode": "tcp", "port": 10110}"#)) == true)
        let nothing = #"""
            {"properties": {"mode": {"type": "string", "enum": ["tcp"], "default": "tcp"}},
             "dependencies": {"mode": {"oneOf": [{"properties": {"mode": {"const": "tcp"}, "port": {"type": "number", "default": null}}}]}}}
            """#
        #expect(SchemaForm.startingConfiguration(json(nothing)) == json(#"{"mode": "tcp"}"#))
    }

    // MARK: - Its settings

    @Test func drawsTheSettingsItCanShowAndCheck() {
        let simple = json(#"{"properties": {"port": {"type": "number", "title": "Port", "minimum": 1, "default": 10110}, "name": {"type": "string", "maxLength": 20}}}"#)
        #expect(SchemaForm.drawsPlugin(simple, uiSchema: nil))
        #expect(SchemaForm.drawsPlugin(simple, uiSchema: json("{}")))
        #expect(SchemaForm.drawsPlugin(json(#"{"properties": {"key": {"type": "string", "format": "password"}, "group": {"type": "object", "properties": {"on": {"type": "boolean"}}}}}"#), uiSchema: nil))
        // A plugin that says how its form is drawn gets the web's, which follows that.
        #expect(!SchemaForm.drawsPlugin(simple, uiSchema: json(#"{"port": {"ui:widget": "hidden"}}"#)))
        // Nothing to draw, a list, and limits the form doesn't check.
        #expect(!SchemaForm.drawsPlugin(nil, uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {}}"#), uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"paths": {"type": "array", "items": {"type": "string"}}}}"#), uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"step": {"type": "number", "multipleOf": 5}}}"#), uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"mail": {"type": "string", "format": "email"}}}"#), uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"group": {"type": "object", "properties": {"fixed": {"type": "string", "readOnly": true}}}}}"#), uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"heading": {"type": "null", "title": "More"}}}"#), uiSchema: nil))
        // The web checks a pattern as JavaScript reads it.
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"id": {"type": "string", "pattern": "^\\d+$"}}}"#), uiSchema: nil))
        // A choice with a limit besides its list, and a titled choice that says more than its value.
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"n": {"type": "integer", "enum": [0, 1], "minimum": 1}}}"#), uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"n": {"type": "string", "oneOf": [{"const": "a", "minLength": 2}, {"const": "bb"}]}}}"#), uiSchema: nil))
        // A limit written as an older schema writes it, a choice of nothing, and two choices with one value.
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"n": {"type": "number", "minimum": 0, "exclusiveMinimum": true}}}"#), uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"m": {"oneOf": [{"const": null, "title": "None"}, {"const": "auto"}]}}}"#), uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"m": {"enum": [null, "auto"]}}}"#), uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"m": {"oneOf": [{"const": "a"}, {"const": "a", "title": "A"}]}}}"#), uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"m": {"enum": [{"a": 1, "b": 2}, {"b": 2, "a": 1}]}}}"#), uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"m": {"enum": ["a", "b"], "oneOf": [{"const": "a"}, {"const": "b"}]}}}"#), uiSchema: nil))
        // A group that may hold more than it names, where the web has a button to add them.
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"g": {"type": "object", "additionalProperties": true, "properties": {"a": {"type": "string"}}}}}"#), uiSchema: nil))
        // What a group says about itself: how many settings it holds, what it starts as, that nothing else may be in it.
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"g": {"type": "object", "maxProperties": 1, "properties": {"a": {"type": "boolean"}}}}}"#), uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"g": {"type": "object", "default": {"port": 2000}, "properties": {"port": {"type": "number"}}}}}"#), uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(json(#"{"additionalProperties": false, "properties": {"a": {"type": "boolean"}}}"#), uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(json(#"{"properties": {"g": {"type": "object", "readOnly": true, "properties": {"a": {"type": "boolean"}}}}}"#), uiSchema: nil))
    }

    @Test func drawsAChoiceOnlyWithABranchForEachValue() {
        func schema(_ values: String, _ branches: String) -> JSON {
            json(#"{"properties": {"mode": {"type": "string", "enum": \#(values), "default": "tcp"}}, "dependencies": {"mode": {"oneOf": \#(branches)}}}"#)
        }
        let tcp = #"{"properties": {"mode": {"const": "tcp"}, "port": {"type": "number", "default": 10110}}}"#
        let udp = #"{"properties": {"mode": {"enum": ["udp"]}, "host": {"type": "string"}}, "required": ["host"]}"#
        #expect(SchemaForm.drawsPlugin(schema(#"["tcp", "udp"]"#, "[\(tcp), \(udp)]"), uiSchema: nil))
        // A value that no branch is for, and one that two are for.
        #expect(!SchemaForm.drawsPlugin(schema(#"["tcp", "udp", "serial"]"#, "[\(tcp), \(udp)]"), uiSchema: nil))
        #expect(!SchemaForm.drawsPlugin(schema(#"["tcp", "udp"]"#, "[\(tcp), \(udp), \(tcp)]"), uiSchema: nil))
        // The setting that chooses has to be a list of choices.
        let free = json(#"{"properties": {"mode": {"type": "string"}}, "dependencies": {"mode": {"oneOf": [\#(tcp)]}}}"#)
        #expect(!SchemaForm.drawsPlugin(free, uiSchema: nil))
    }

    @Test func repairsAPluginsSchemaAsTheWebDoes() {
        let form = SchemaForm.plugin(
            json(
                #"""
                {"required": ["days", "gone", "radio"], "properties": {
                  "days": {"type": "number", "default": null}, "name": {"type": "string"},
                  "radio": {"type": "string", "oneOf": []}, "device": {"type": "string", "enum": []}}}
                """#))
        // A default of nothing isn't filled in, and a menu with nothing in it is a place to type.
        #expect(form.pluginValues(from: nil) == json("{}"))
        let fields = form.groups(for: json("{}")).flatMap(\.fields)
        #expect(fields.map(\.kind) == [.number(isWhole: false), .text(isSecret: false), .text(isSecret: false), .text(isSecret: false)])
        // A required setting the schema doesn't describe is no longer asked for.
        #expect(form.schema["required"] == json(#"["days", "radio"]"#))
        #expect(form.pluginValues(from: json(#"{"name": "Bow"}"#)) == json(#"{"name": "Bow"}"#))
        // A required setting keeps a default of nothing where nothing is one of its values.
        let kept = SchemaForm.plugin(json(#"{"required": ["a", "b"], "properties": {"a": {"enum": ["x", null], "default": null}, "b": {"type": "string", "default": null}}}"#))
        #expect(kept.schema["properties"]?["a"]?["default"] == .null)
        #expect(kept.schema["properties"]?["b"]?["default"] == nil)
        // Nothing is then a value to save, which the web's form does and this one doesn't.
        #expect(!SchemaForm.drawsPlugin(json(#"{"required": ["a"], "properties": {"a": {"enum": ["x", null], "default": null}}}"#), uiSchema: nil))
        #expect(SchemaForm.drawsPlugin(json(#"{"properties": {"b": {"type": "string", "default": null}}}"#), uiSchema: nil))
    }

    @Test func savesWhatSomeoneChangedOntoWhatIsSavedByNow() {
        let schema = json(
            #"""
            {"properties": {"events": {"type": "string", "default": "old"}, "sendSelf": {"type": "boolean", "default": false},
              "mode": {"type": "string", "enum": ["tcp", "serial"], "default": "serial"}},
             "dependencies": {"mode": {"oneOf": [
               {"properties": {"mode": {"const": "tcp"}, "port": {"type": "number", "default": 10110}}},
               {"properties": {"mode": {"const": "serial"}, "device": {"type": "string"}}}]}}}
            """#)
        let form = SchemaForm.plugin(schema)
        let basis = form.pluginValues(from: json(#"{"events": "old", "sendSelf": false}"#))
        // Someone else turned sendSelf on and added a setting of the plugin's own since the form opened.
        let fresh = json(#"{"events": "old", "sendSelf": true, "token": "abc"}"#)
        var typed = basis.writing("new", at: ["events"])
        #expect(form.changes(from: basis, to: typed, onto: fresh).isSame(as: json(#"{"events": "new", "sendSelf": true, "token": "abc", "mode": "serial"}"#)))
        // A choice made here brings the defaults of its settings.
        typed = form.revealing(typed.writing("tcp", at: ["mode"]), since: typed)
        #expect(form.changes(from: basis, to: typed, onto: fresh)["port"] == .number(10110))
        // One of them that someone then emptied isn't filled again.
        #expect(form.changes(from: basis, to: form.revealing(typed.writing(nil, at: ["port"]), since: typed), onto: fresh)["port"] == nil)
        // What was typed for a choice that is no longer made isn't sent.
        typed = typed.writing("4x", at: ["port"]).writing("serial", at: ["mode"])
        let sent = form.changes(from: basis, to: typed, onto: fresh)
        #expect(sent["port"] == nil)
        #expect(sent["mode"] == "serial")
        // A setting someone emptied stays empty, though it has a default.
        let emptied = form.changes(from: basis, to: basis.writing(nil, at: ["events"]), onto: fresh)
        #expect(emptied["events"] == nil)
        #expect(form.revealing(basis.writing(nil, at: ["events"]), since: basis)["events"] == nil)
        #expect(form.revealing(basis.writing("tcp", at: ["mode"]), since: basis)["port"] == .number(10110))
        // Emptying the one setting of a group leaves the group its place.
        let grouped = SchemaForm.plugin(json(#"{"properties": {"g": {"type": "object", "properties": {"host": {"type": "string"}}}}}"#))
        let held = grouped.pluginValues(from: json(#"{"g": {"host": "a"}}"#))
        #expect(grouped.changes(from: held, to: held.writing(nil, at: ["g", "host"]), onto: held) == json(#"{"g": {}}"#))
        // A group that started empty is unchanged once its setting is typed and emptied again.
        let bare = grouped.pluginValues(from: nil)
        #expect(grouped.isUnchanged(bare.writing("a", at: ["g", "host"]).writing(nil, at: ["g", "host"]), from: bare))
        #expect(!grouped.isUnchanged(bare.writing("a", at: ["g", "host"]), from: bare))
        // Nothing saved yet.
        #expect(form.changes(from: form.pluginValues(from: nil), to: form.pluginValues(from: nil), onto: nil).isSame(as: json(#"{"events": "old", "sendSelf": false, "mode": "serial"}"#)))
    }

    @Test func startsAPluginsFormAsTheStandardAdminUIDoes() {
        let schema = json(
            #"""
            {"properties": {
              "port": {"type": "number", "default": 10110},
              "mode": {"type": "string", "oneOf": [{"const": "tcp", "title": "TCP"}, {"const": "udp", "title": "UDP"}]},
              "unit": {"type": "string", "enum": ["m", "ft"]},
              "advanced": {"type": "object", "properties": {"retry": {"type": "boolean", "default": true}}},
              "empty": {"type": "object", "properties": {"name": {"type": "string"}}}}}
            """#)
        let form = SchemaForm.plugin(schema)
        // A menu of titled choices starts at its first, and one of plain values starts unset.
        #expect(form.pluginValues(from: nil).isSame(as: json(#"{"port": 10110, "mode": "tcp", "advanced": {"retry": true}, "empty": {}}"#)))
        // What is saved stays, with settings the schema doesn't mention.
        let saved = json(#"{"port": 2000, "mode": "udp", "other": [1, 2]}"#)
        #expect(form.pluginValues(from: saved).isSame(as: json(#"{"port": 2000, "mode": "udp", "other": [1, 2], "advanced": {"retry": true}, "empty": {}}"#)))
        // A page of the boat's settings leaves a menu unset.
        #expect(form.filled(json("{}"))["mode"] == nil)
    }

    @Test func hearsWhichPluginsKeepHistory() {
        var plugins = Plugins()
        var heard = plugins.hear(event: json(#"{"type": "HISTORYPROVIDERS", "data": {"ids": ["signalk-to-influxdb2", "kip"], "defaultId": "kip", "configuredAvailable": true}}"#))
        #expect(heard)
        #expect(plugins.history.ids == ["signalk-to-influxdb2", "kip"])
        #expect(plugins.history.inUse == "kip")
        heard = plugins.hear(event: json(#"{"type": "HISTORYPROVIDERS", "data": {"ids": ["signalk-to-influxdb2", "kip"], "defaultId": "kip"}}"#))
        #expect(!heard)
    }

    @Test func startsAtTheFirstOfARequiredMenu() {
        // The web starts a plugin this way too: a menu of titled choices begins at its first.
        let menu = json(#"{"required": ["mode"], "properties": {"mode": {"type": "string", "oneOf": [{"const": "tcp", "title": "TCP"}, {"const": "udp", "title": "UDP"}]}}}"#)
        #expect(SchemaForm.startingConfiguration(menu) == json(#"{"mode": "tcp"}"#))
        // One of plain values has no first, so it needs someone to choose.
        #expect(SchemaForm.startingConfiguration(json(#"{"required": ["mode"], "properties": {"mode": {"type": "string", "enum": ["tcp", "udp"]}}}"#)) == nil)
    }

    @Test func doesNotStartWithoutWhatItNeeds() {
        // A setting it requires has no default.
        #expect(SchemaForm.startingConfiguration(json(#"{"required": ["host"], "properties": {"host": {"type": "string"}}}"#)) == nil)
        // A list that needs something in it.
        #expect(SchemaForm.startingConfiguration(json(#"{"properties": {"paths": {"type": "array", "minItems": 1}}}"#)) == nil)
        #expect(SchemaForm.startingConfiguration(json(#"{"properties": {"paths": {"type": "array", "default": ["a"]}}}"#)) == nil)
        // Settings that depend on each other in a way the form doesn't check.
        let asksLater = #"""
            {"properties": {"mode": {"type": "string", "default": "tcp"}, "host": {"type": "string"}},
             "dependencies": {"mode": {"oneOf": [{"properties": {"mode": {"const": "tcp"}}, "required": ["host"]}]}}}
            """#
        #expect(SchemaForm.startingConfiguration(json(asksLater)) == nil)
        let unmarked = #"""
            {"properties": {"mode": {"type": "string", "default": "tcp"}},
             "dependencies": {"mode": {"oneOf": [{"properties": {"host": {"type": "string"}}, "required": ["host"]}]}}}
            """#
        #expect(SchemaForm.startingConfiguration(json(unmarked)) == nil)
        // A choice that says more about a setting from outside it, and a choice the schema has nothing for.
        let tighter = #"""
            {"properties": {"mode": {"type": "string", "default": "tcp"}, "host": {"type": "string", "default": ""}},
             "dependencies": {"mode": {"oneOf": [{"properties": {"mode": {"const": "tcp"}, "host": {"type": "string", "minLength": 1}}}]}}}
            """#
        #expect(SchemaForm.startingConfiguration(json(tighter)) == nil)
        let other = #"""
            {"properties": {"mode": {"type": "string", "enum": ["tcp", "serial"], "default": "serial"}},
             "dependencies": {"mode": {"oneOf": [{"properties": {"mode": {"const": "tcp"}, "port": {"type": "number", "default": 1}}}]}}}
            """#
        #expect(SchemaForm.startingConfiguration(json(other)) == nil)
        let grouped = #"""
            {"properties": {"mode": {"type": "string", "enum": ["tcp", "udp"], "default": "tcp"}},
             "dependencies": {"mode": {"oneOf": [
               {"properties": {"mode": {"const": "tcp"}}},
               {"properties": {"mode": {"const": "udp"}, "extra": {"type": "object", "properties": {"hosts": {"type": "array"}}}}}]}}}
            """#
        #expect(SchemaForm.startingConfiguration(json(grouped)) == nil)
        #expect(!SchemaForm.showsAll(json(#"{"properties": {"port": {"type": "string", "default": "", "if": {}, "then": {"minLength": 1}}}}"#)))
        #expect(!SchemaForm.showsAll(json(#"{"properties": {"a": {"type": "string", "oneOf": [{"minLength": 1}]}}}"#)))
        #expect(!SchemaForm.showsAll(json(#"{"properties": {"a": {"type": "string"}}, "allOf": [{"required": ["a"]}]}"#)))
        #expect(!SchemaForm.showsAll(json(##"{"properties": {"a": {"$ref": "#/definitions/a"}}}"##)))
        #expect(!SchemaForm.showsAll(json(#"{"properties": {"group": {"type": "object", "properties": {"a": {"anyOf": [{"type": "string"}]}}}}}"#)))
        #expect(SchemaForm.showsAll(json(#"{"properties": {"a": {"type": "string", "enum": ["x", "y"]}, "b": {"type": "integer"}}}"#)))
    }
}
