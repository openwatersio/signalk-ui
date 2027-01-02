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

    /// The app's own pages need nothing installed on the boat, and the web's can't open without the web UI.
    /// A boat that gave no answer about it still has the app's.
    @Test(arguments: [BoatSettings.WebUI.missing, .unanswered]) func listsTheAppsOwnPagesWithoutTheWebUI(webUI: BoatSettings.WebUI) {
        func groups(isSecure: Bool) -> [BoatSettings.Group] {
            BoatSettings.groups(isSecure: isSecure, version: "2.39.0", plugins: [.init(id: "a", name: "Apple")], webUI: webUI)
        }
        let secure = groups(isSecure: true)
        let drawn = BoatSettings.OwnPage.allCases.map(\.rawValue) + SettingsFile.drawn.compactMap { SettingsFile.all[$0]?.address }
        #expect(Set(secure.flatMap(\.pages).map(\.address)) == Set(drawn))
        #expect(secure.flatMap(\.pages).map(\.title) == ["Boat", "GPS antennas", "Users", "Devices", "Connections", "Source priority", "Data timeouts", "Units"])
        #expect(secure.allSatisfy { !$0.hasVersion && !$0.pages.isEmpty })
        #expect(groups(isSecure: false).flatMap(\.pages).map(\.title) == ["Boat", "GPS antennas", "Connections", "Source priority", "Data timeouts", "Units"])
    }

    /// Rows that came later would move the ones that someone is about to touch.
    @Test func listsNothingWhileTheWebUIIsAskedAbout() {
        #expect(BoatSettings.groups(isSecure: true, version: nil, webUI: .waiting).isEmpty)
        #expect(BoatSettings.groups(isSecure: true, version: nil, webUI: .there).flatMap(\.pages).contains { $0.title == "Background" })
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
