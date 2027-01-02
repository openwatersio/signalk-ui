import Foundation
import Testing

@testable import SignalKCore

private func json(_ text: String) -> JSON { try! JSON.parse(text) }

/// The web's cases for the same rules are in src/plugins/checks.test.ts and src/plugins/log.test.ts.
struct PluginDetailTests {
    @Test func readsWhatAPluginRequires() throws {
        let detail = PluginDetail(try JSON.parse(#"{"requires": [{"name": "b", "installed": false}, "c", {"displayName": "No name"}]}"#))
        #expect(detail.requires == ["b", "c"])
        #expect(PluginDetail(try JSON.parse(#"{"requires": []}"#)).requires == [])
        #expect(PluginDetail(try JSON.parse("{}")).requires == nil)
    }

    @Test func saysWhatARegistryCheckFoundInPlainWords() {
        let check = PluginDetail.describe(json(#"{"id": "activates", "status": "fail", "title": "Activates", "subtitle": "start() did not complete"}"#))
        #expect(check == PluginDetail.Check(id: "activates", result: .failed, title: "Starts", line: "It didn’t start with its default settings"))
    }

    @Test func keepsTheServersWordingForACheckItHasNoWordsFor() {
        let check = PluginDetail.describe(json(#"{"id": "plotter-extension", "status": "ok", "title": "Registers providers", "subtitle": "One or more"}"#))
        #expect(check == PluginDetail.Check(id: "plotter-extension", result: .passed, title: "Registers providers", line: "One or more"))
        let audit = PluginDetail.describe(json(#"{"id": "audit", "status": "warn", "title": "Registers providers", "subtitle": "High severity"}"#))
        #expect(audit == PluginDetail.Check(id: "audit", result: .warning, title: "Security audit", line: "High severity"))
    }

    @Test func doesNotCallACheckWithNothingToJudgeByAWarning() {
        let check = PluginDetail.describe(json(#"{"id": "open-issues", "status": "warn", "title": "Open issues", "subtitle": "Unable", "unknown": true}"#))
        #expect(check == PluginDetail.Check(id: "open-issues", result: .unknown, title: "Open issues", line: "Not known"))
        let audit = PluginDetail.describe(json(#"{"id": "audit", "status": "warn", "title": "Security audit", "subtitle": "Audit status unknown"}"#))
        #expect(audit.result == .unknown)
    }

    @Test func tellsTheRegistrysTestsFromTheServersOwnReading() {
        func detail(_ ids: [String]) -> PluginDetail {
            PluginDetail(.object(["indicators": .object(["checks": .array(ids.map { .object(["id": .string($0), "status": "ok", "title": "", "subtitle": ""]) })])]))
        }
        #expect(detail(["compatible", "audit"]).isTested)
        #expect(!detail(["documentation", "visual-assets"]).isTested)
    }

    @Test func hasSomethingToShowForNumbersAloneButNotForADate() {
        #expect(PluginDetail(json(#"{"indicators": {"rawMetrics": {"stars": 0}}}"#)).hasChecks)
        #expect(!PluginDetail(json(#"{"indicators": {"checks": [], "rawMetrics": {"lastReleaseDate": "2026-01-02"}}}"#)).hasChecks)
        #expect(PluginDetail(json(#"{"pluginCi": {"status": "no-run"}}"#)).hasChecks)
        #expect(PluginDetail(json(#"{"pluginCi": {"status": "no-run"}}"#)).tests == PluginDetail.Tests.none)
        #expect(!PluginDetail(json("{}")).hasChecks)
    }

    @Test func groupsTestJobsByTheComputerTheyRanOn() {
        let jobs = json(
            #"""
            [{"platform": "integration", "node": 24, "conclusion": "success", "server_version": "latest"},
             {"platform": "freebsd", "node": 24, "conclusion": null},
             {"platform": "linux-x64", "node": 26, "conclusion": "failure", "job_url": "https://example.com/1"},
             {"platform": "linux-x64", "node": 24, "conclusion": "success"},
             {"platform": "macos", "node": 24, "conclusion": "timed_out", "job_url": "javascript:alert(1)"}]
            """#)
        typealias Job = PluginDetail.Job
        #expect(
            PluginDetail.byPlatform(jobs.array!) == [
                .init(name: "Linux", jobs: [Job(label: "Node 24", outcome: "passed", address: nil), Job(label: "Node 26", outcome: "failed", address: "https://example.com/1")]),
                // A result the registry has no word for, and an address a browser wouldn't open as a page.
                .init(name: "macOS", jobs: [Job(label: "Node 24", outcome: "timed out", address: nil)]),
                .init(name: "Inside Signal K", jobs: [Job(label: "Node 24, Signal K latest", outcome: "passed", address: nil)]),
                .init(name: "freebsd", jobs: [Job(label: "Node 24", outcome: "no result", address: nil)])
            ])
        #expect(PluginDetail.byPlatform([]).isEmpty)
        // A version written as text is put in order as its number.
        let texts = json(#"[{"platform": "macos", "node": "26", "conclusion": "success"}, {"platform": "macos", "node": "24", "conclusion": "success"}]"#)
        #expect(PluginDetail.byPlatform(texts.array!)[0].jobs.map(\.label) == ["Node 24", "Node 26"])
        #expect(Job(label: "", outcome: "timed out", address: nil).result == .unknown)
    }

    @Test func readsWhatTheStoreSays() {
        let detail = PluginDetail(
            json(
                #"""
                {"name": "signalk-tides", "version": "1.0.0", "readme": "# Tides", "githubUrl": "https://github.com/openwatersio/signalk-tides",
                 "changelog": "## 1.0.0", "changelogFormat": "markdown", "fromCache": true, "storeAvailable": false, "fetchedAt": 1767312000000,
                 "pluginCi": {"status": "ok", "commit_url": "https://example.com/c", "workflow_run_url": "https://example.com/r", "tested_at": "2026-01-02T00:00:00Z", "jobs": []}}
                """#))
        #expect(detail.readme == "# Tides")
        #expect(detail.website == "https://github.com/openwatersio/signalk-tides")
        #expect(detail.hasChanges)
        #expect(detail.saved == .on(Date(timeIntervalSince1970: 1_767_312_000)))
        #expect(detail.tests == .ran(run: "https://example.com/r", code: "https://example.com/c", at: Date(timeIntervalSince1970: 1_767_312_000), platforms: []))
        // A list of version numbers the server made up isn't the author's notes, and a save without a date was only earlier.
        let plain = PluginDetail(json(#"{"changelog": "1.0.0", "changelogFormat": "synthesized", "fromCache": true, "storeAvailable": false, "githubUrl": "javascript:x"}"#))
        #expect(!plain.hasChanges)
        #expect(plain.saved == .earlier)
        #expect(plain.website == nil)
        #expect(PluginDetail(json(#"{"fromCache": true}"#)).saved == nil)
    }

    @Test func findsLinesLabeledWithThePackageOrPlugin() {
        let kip = Plugin.all(plugins: json(#"[{"id": "kip", "packageName": "@mxtommy/kip", "name": "KIP", "version": "1.0.0", "data": {}}]"#))[0]
        let rows = ["\u{1b}[32m@mxtommy/kip\u{1b}[0m started", "kip: ready  ", "skipper: hello", "signalk-kip-extras: hi", "GET /"]
        let lines = rows.compactMap { LogLine(.object(["ts": "12:00", "row": .string($0)])) }
        #expect(LogLine.about(kip, in: lines).map(\.text) == ["@mxtommy/kip started", "kip: ready"])
        #expect(LogLine(json(#"{"ts": "12:00", "row": "x", "isError": true}"#)) == LogLine(time: "12:00", text: "x", isError: true))
        #expect(LogLine(json(#"{"ts": "12:00"}"#)) == nil)
    }
}
