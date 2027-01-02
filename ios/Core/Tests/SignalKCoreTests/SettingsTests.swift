import Foundation
import Testing
@testable import SignalKCore

/// Where the boat's settings are, which are pages of the web UI.
@Suite struct SettingsTests {
    /// Releases before the boat had a page of its own have the version on the first page, and later ones send it on.
    @Test func opensTheVersionInAnyRelease() {
        #expect(WebApp.page(BoatSettings.versionPage, named: "Settings", hasWebUI: true).open == "/ui/#/settings?setting=version")
    }

    @Test(arguments: [
        (#"{"installing":[]}"#, "Up to date"),
        (#"{"installing":[],"serverUpdate":"2.40.0","canUpdateServer":true}"#, "Version 2.40.0 is available"),
        (#"{"installing":[],"serverUpdate":"2.40.0","canUpdateServer":false,"isInDocker":true}"#, "Version 2.40.0 is available. Update the Docker image to get it."),
        (#"{"installing":[],"serverUpdate":"2.40.0","canUpdateServer":false}"#, "Version 2.40.0 is available. Update it the way it was installed."),
        (#"{"installing":[{"name":"signalk-server","isInstalling":true}],"serverUpdate":"2.40.0"}"#, "Updating…"),
        (#"{"installing":[{"name":"signalk-server"}],"serverUpdate":"2.40.0"}"#, "Version 2.40.0 is installed. Restart Signal K to use it."),
        (#"{"installing":[{"name":"signalk-server","installFailed":true}],"serverUpdate":"2.40.0"}"#, "Version 2.40.0 didn’t install. The server log says why."),
        (#"{"installing":[],"storeAvailable":false}"#, nil)
    ]) func saysWhetherSignalKIsCurrent(store: String, line: String?) throws {
        var housekeeping = Housekeeping()
        #expect(housekeeping.serverLine == nil)
        housekeeping.hear(store: try JSON.parse(Data(store.utf8)))
        #expect(housekeeping.serverLine == line)
    }

    @Test func listsThePluginsByNameWithoutTheWebApps() throws {
        var housekeeping = Housekeeping()
        housekeeping.hear(plugins: try JSON.parse(Data(#"[{"id":"b","packageName":"@x/b","name":"Zebra","version":"1.0.0"},{"id":"a","packageName":"a","name":"Apple","version":"1.0.0"}]"#.utf8)))
        housekeeping.hear(webapps: try JSON.parse(Data(#"[{"name":"an-app","version":"1.0.0"}]"#.utf8)))
        #expect(housekeeping.plugins == [.init(id: "a", name: "Apple"), .init(id: "@x/b", name: "Zebra")])
    }

    @Test func opensOnePageOfTheWebUI() {
        #expect(WebApp.page("/settings/history", named: "Settings", hasWebUI: true).open == "/ui/#/settings/history")
        #expect(WebApp.page("/settings/history", named: "Settings", hasWebUI: false).open == "/admin/")
    }

    /// Every release of the web UI has plugins under this address, or sends it on.
    @Test func opensPluginsInAnyRelease() {
        #expect(WebApp.page("/plugins/updates", named: "Plugins", hasWebUI: true).open == "/ui/#/addons/updates")
        #expect(WebApp.page("/plugins/%40a%2Fb", named: "Plugins", hasWebUI: true).open == "/ui/#/addons/%40a%2Fb")
    }
}
