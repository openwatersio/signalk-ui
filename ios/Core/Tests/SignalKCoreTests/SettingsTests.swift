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

    @Test func opensOnePageOfTheWebUI() {
        #expect(WebApp.page("/settings/history", named: "Settings", hasWebUI: true).open == "/ui/#/settings/history")
        #expect(WebApp.page("/settings/history", named: "Settings", hasWebUI: false).open == "/admin/")
    }

    /// Every release of the web UI has plugins under this address, or sends it on.
    @Test func opensPluginsInAnyRelease() {
        #expect(WebApp.page("/plugins/updates", named: "Plugins", hasWebUI: true).open == "/ui/#/addons/updates")
        #expect(WebApp.page("/plugins/%40a%2Fb", named: "Plugins", hasWebUI: true).open == "/ui/#/addons/%40a%2Fb")
    }

    /// The apps have pages of their own for plugins, and the web UI has the rest.
    @Test func saysWhichPluginANoticeIsAbout() {
        func notice(_ page: String) -> Housekeeping.Notice { Housekeeping.Notice(id: "a", kind: .failing, title: "A", line: nil, page: page) }
        #expect(notice("/plugins/updates").plugins == .updates)
        #expect(notice("/plugins/\("@signalk/set-system-time".asWebPathPart)").plugins == .plugin("@signalk/set-system-time"))
        #expect(notice("/plugins/signalk-to-nmea0183").plugins == .plugin("signalk-to-nmea0183"))
        #expect(notice("/settings/history").plugins == nil)
        #expect(notice("/plugins/").plugins == nil)
        #expect(notice("/plugins").plugins == nil)
        // An address that can't be read stays the web UI's.
        #expect(notice("/plugins/%zz").plugins == nil)
    }
}
