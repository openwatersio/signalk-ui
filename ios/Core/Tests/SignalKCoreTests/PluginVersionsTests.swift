import Testing

@testable import SignalKCore

/// The cases of src/plugins/versions.test.ts.
struct PluginVersionsTests {
    private func json(_ text: String) -> JSON { try! JSON.parse(text) }
    private let versions = ["1.0.0", "1.1.0", "1.2.0", "1.3.0", "1.4.0", "1.4.0-beta.1", "1.5.0", "2.0.0-beta.1", "2.0.0-beta.2"]
    private func packument(_ more: String = "", withdrawn: String? = nil) -> JSON {
        let listed = versions.map { #""\#($0)": \#($0 == withdrawn ? #"{"deprecated": "broken"}"# : "{}")"# }.joined(separator: ", ")
        return json("{\"versions\": {\(listed)}\(more)}")
    }

    @Test func ordersByNumberNotByText() {
        #expect(PluginVersions.compare("1.10.0", "1.9.0") > 0)
        #expect(PluginVersions.compare("2.0.0", "10.0.0") < 0)
        #expect(PluginVersions.compare("1.2.3", "1.2.3") == 0)
    }

    @Test func putsATestVersionBeforeItsReleaseAndOrdersTestVersionsAmongThemselves() {
        #expect(PluginVersions.compare("2.0.0-beta.1", "2.0.0") < 0)
        #expect(PluginVersions.compare("2.0.0-beta.2", "2.0.0-beta.10") < 0)
        #expect(PluginVersions.compare("2.0.0-alpha", "2.0.0-beta") < 0)
        #expect(PluginVersions.compare("2.0.0-beta", "2.0.0-beta.1") < 0)
        #expect(PluginVersions.compare("2.0.0-1", "2.0.0-beta") < 0)
    }

    @Test func showsTheLastFewReleasesAndOnlyTheTestVersionsNewerThanThem() {
        let listed = PluginVersions(packument())
        #expect(listed.recent == ["2.0.0-beta.2", "2.0.0-beta.1", "1.5.0", "1.4.0", "1.3.0", "1.2.0", "1.1.0"])
        #expect(listed.all.contains("1.4.0-beta.1"))
        #expect(listed.all.last == "1.0.0")
    }

    @Test func leavesOutVersionsTheAuthorHasWithdrawn() {
        #expect(!PluginVersions(packument(withdrawn: "1.5.0")).all.contains("1.5.0"))
    }

    @Test func namesTheVersionsTheAuthorTaggedOtherThanTheNewest() {
        let listed = PluginVersions(packument(#", "dist-tags": {"latest": "1.5.0", "beta": "2.0.0-beta.2"}"#))
        #expect(listed.tags == ["2.0.0-beta.2": ["beta"]])
        #expect(listed.newest == "1.5.0")
        #expect(PluginVersions(packument()).newest == "1.5.0")
        #expect(listed.line(of: "1.5.0") == "Newest")
        #expect(listed.line(of: "2.0.0-beta.2") == "beta")
        #expect(listed.line(of: "1.4.0").isEmpty)
    }

    @Test func showsWhatThereIsWhenNothingHasBeenReleasedYet() {
        #expect(PluginVersions(json(#"{"versions": {"0.1.0-beta.1": {}}}"#)).recent == ["0.1.0-beta.1"])
        #expect(PluginVersions(json("{}")).all.isEmpty)
    }
}
