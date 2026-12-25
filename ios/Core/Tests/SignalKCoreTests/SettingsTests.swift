import Testing
@testable import SignalKCore

/// Where the boat's settings are, which only a web page has so far.
@Suite struct SettingsTests {
    @Test func openInTheWebUI() { #expect(WebApp.settings(hasWebUI: true).open == "/ui/#/settings") }

    @Test func openInTheStockUIWithoutIt() { #expect(WebApp.settings(hasWebUI: false).open == "/admin/") }
}
