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
        (#"{"installing":[],"serverUpdate":"2.40.0"}"#, "Version 2.40.0 is available"),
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
