import Testing
@testable import SignalKCore

/// Where the boat's settings are, which only a web page has so far.
@Suite struct SettingsTests {
    @Test func openInTheWebUI() { #expect(WebApp.settings(hasWebUI: true).open == "/ui/#/settings") }

    @Test func openInTheStockUIWithoutIt() { #expect(WebApp.settings(hasWebUI: false).open == "/admin/") }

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
