import Foundation

/// What the plugin store knows about one plugin beyond the list: its README, what checks found, and how much it is used.
/// The words are the web's, from src/plugins/checks.ts and src/plugins/About.tsx.
public struct PluginDetail: Sendable, Equatable {
    public enum Result: String, Sendable { case passed, warning, failed, unknown }

    /// One automatic check, by the plugin registry or by the server itself, in words for someone who runs a boat.
    public struct Check: Sendable, Equatable, Identifiable {
        public let id: String
        public let result: Result
        public let title: String
        public let line: String
    }

    /// One run of the author's tests on one version of Node.
    public struct Job: Sendable, Equatable {
        public let label: String
        /// `passed`, `failed`, or why there is neither, in words.
        public let outcome: String
        public let address: String?

        public var result: Result { outcome == "passed" ? .passed : outcome == "failed" ? .failed : .unknown }
    }

    /// The jobs that ran on one kind of computer.
    public struct Platform: Sendable, Equatable {
        public let name: String
        public let jobs: [Job]
    }

    /// The author's own tests of the published version.
    public enum Tests: Sendable, Equatable {
        /// There are no results for this version.
        case none
        case running(address: String?)
        case ran(run: String?, code: String?, at: Date?, platforms: [Platform])
    }

    /// How much the plugin is used.
    public struct Numbers: Sendable, Equatable {
        public let downloadsPerWeek: Double?
        public let stars: Double?
        public let contributors: Double?
        public let openIssues: Double?

        public var isEmpty: Bool { [downloadsPerWeek, stars, contributors, openIssues].allSatisfy { $0 == nil } }
    }

    /// When the server couldn't reach the store and answered from what it had saved.
    public enum Saved: Sendable, Equatable { case earlier, on(Date) }

    public let readme: String?
    /// The plugin's page on GitHub, when the store knows one.
    public let website: String?
    /// The author wrote release notes.
    public let hasChanges: Bool
    public let checks: [Check]
    public let tests: Tests?
    public let numbers: Numbers
    public let saved: Saved?
    /// The packages it can't work without, as the server reads them when it installs. Nothing from a server that doesn't say.
    public let requires: [String]?
    /// The checks come from the registry's tests. Without them the server judges the package by its description alone.
    public let isTested: Bool

    /// Whether the Checks page has anything to show: checks, the author's test results, or how much the plugin is used.
    public var hasChecks: Bool { !checks.isEmpty || tests != nil || !numbers.isEmpty }

    public init(_ json: JSON) {
        readme = json["readme"]?.string.flatMap { $0.isEmpty ? nil : $0 }
        website = Plugin.webAddress(json["githubUrl"]?.string)
        hasChanges = json["changelogFormat"] == "markdown" && json["changelog"]?.string?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false
        let listed = json["indicators"]?["checks"]?.array ?? []
        checks = listed.map(Self.describe)
        requires = json["requires"]?.array.map { $0.compactMap { $0.string ?? $0["name"]?.string } }
        isTested = listed.contains { $0["id"] == "compatible" }
        tests = json["pluginCi"].flatMap { $0.object == nil ? nil : Self.tests($0) }
        let numbers = json["indicators"]?["rawMetrics"]
        self.numbers = Numbers(
            downloadsPerWeek: numbers?["downloadsPerWeek"]?.number, stars: numbers?["stars"]?.number, contributors: numbers?["contributors"]?.number,
            openIssues: numbers?["openIssues"]?.number)
        if json["fromCache"] == true, json["storeAvailable"] == false {
            saved = json["fetchedAt"]?.number.map { .on(Date(timeIntervalSince1970: $0 / 1000)) } ?? .earlier
        } else {
            saved = nil
        }
    }

    // The registry words its checks for plugin authors. Checks it adds later keep its wording.
    private static let words: [String: (title: String, ok: String?, warn: String?, fail: String?)] = [
        "compatible": ("Installs", "npm installed it without errors", nil, "npm couldn’t install it"),
        "loads": ("Loads", "Signal K can load it", "Not tried, because it didn’t install", "Signal K couldn’t load it"),
        "activates": ("Starts", "It starts with its default settings", "Not tried, because it didn’t load", "It didn’t start with its default settings"),
        "webapp": ("App only", "Nothing runs on the server, so there is nothing to load or start", nil, nil),
        "tested": ("Its own tests", "It has tests, and they pass", "It has no tests of its own", "It has tests, and they fail"),
        "audit": ("Security audit", nil, nil, nil),
        "has-providers": ("Serves other plugins", "It offers something others can use, such as weather, charts or history", nil, nil)
    ]

    static func describe(_ check: JSON) -> Check {
        let id = check["id"]?.string ?? ""
        let words = words[id]
        let title = words?.title ?? check["title"]?.string ?? ""
        let subtitle = check["subtitle"]?.string ?? ""
        // The registry sends an audit it couldn't run as a warning.
        if check["unknown"] == true || (id == "audit" && subtitle.localizedCaseInsensitiveContains("unknown")) {
            return Check(id: id, result: .unknown, title: title, line: "Not known")
        }
        switch check["status"]?.string {
        case "ok": return Check(id: id, result: .passed, title: title, line: words?.ok ?? subtitle)
        case "warn": return Check(id: id, result: .warning, title: title, line: words?.warn ?? subtitle)
        case "fail": return Check(id: id, result: .failed, title: title, line: words?.fail ?? subtitle)
        default: return Check(id: id, result: .unknown, title: title, line: subtitle)
        }
    }

    private static let platforms = [
        ("linux-x64", "Linux"), ("linux-arm64", "Linux on ARM, such as a Raspberry Pi"), ("armv7-cerbo", "Victron Cerbo"), ("macos", "macOS"),
        ("windows", "Windows"), ("integration", "Inside Signal K")
    ]
    private static let outcomes = ["success": "passed", "failure": "failed", "skipped": "skipped", "cancelled": "cancelled", "in_progress": "still running"]

    private static func tests(_ run: JSON) -> Tests {
        switch run["status"]?.string {
        case "in-progress": return .running(address: Plugin.webAddress(run["workflow_run_url"]?.string))
        case "ok":
            return .ran(
                run: Plugin.webAddress(run["workflow_run_url"]?.string), code: Plugin.webAddress(run["commit_url"]?.string),
                at: run["tested_at"]?.string.flatMap { date($0) ?? (try? Date($0, strategy: .iso8601)) }, platforms: byPlatform(run["jobs"]?.array ?? []))
        default: return .none
        }
    }

    /// The jobs of one test run, by the kind of computer they ran on, in the order of the list above.
    static func byPlatform(_ jobs: [JSON]) -> [Platform] {
        func rank(_ platform: String) -> Int { platforms.firstIndex { $0.0 == platform } ?? platforms.count }
        let sorted = jobs.enumerated().sorted { a, b in
            let (one, other) = (rank(a.element["platform"]?.string ?? ""), rank(b.element["platform"]?.string ?? ""))
            if one != other { return one < other }
            // A version written as text counts as its number, as it does on the web.
            func node(_ job: JSON) -> Double { job["node"]?.number ?? job["node"]?.string.flatMap(Double.init) ?? 0 }
            let (node, otherNode) = (node(a.element), node(b.element))
            return node != otherNode ? node < otherNode : a.offset < b.offset
        }
        var found: [(String, [Job])] = []
        for (_, job) in sorted {
            let platform = job["platform"]?.string ?? ""
            let version = job["server_version"]?.string.flatMap { $0.isEmpty ? nil : ", Signal K \($0)" } ?? ""
            let one = Job(
                label: "Node \(job["node"].map { $0.number.map { JSON.number($0).text } ?? $0.string ?? "" } ?? "")\(version)",
                // GitHub has more conclusions than the registry lists, such as `timed_out`.
                outcome: job["conclusion"]?.string.map { outcomes[$0] ?? $0.replacingOccurrences(of: "_", with: " ") } ?? "no result",
                address: Plugin.webAddress(job["job_url"]?.string))
            if let at = found.firstIndex(where: { $0.0 == platform }) { found[at].1.append(one) } else { found.append((platform, [one])) }
        }
        return found.map { platform, jobs in Platform(name: platforms.first { $0.0 == platform }?.1 ?? platform, jobs: jobs) }
    }
}

/// One line of the server's log.
public struct LogLine: Sendable, Equatable {
    /// When, as the server writes it.
    public let time: String
    /// What it says, without the codes that color it in a terminal.
    public let text: String
    public let isError: Bool

    public init(time: String, text: String, isError: Bool = false) {
        (self.time, self.text, self.isError) = (time, text, isError)
    }

    /// A line as the server sends it. Nothing when it isn't one.
    public init?(_ json: JSON) {
        guard let row = json["row"]?.string else { return nil }
        self.init(time: json["ts"]?.string ?? "", text: Self.plain(row), isError: json["isError"] == true)
    }

    static func plain(_ row: String) -> String {
        var text = row.replacing(/\u{1b}\[[0-9;]*m/, with: "")
        while let last = text.last, last.isWhitespace { text.removeLast() }
        return text
    }

    /// The lines about one plugin. The server labels what a plugin logs with its package name or id. Some lines, such
    /// as the rest of a crash report, have no label.
    public static func about(_ plugin: Plugin, in log: [LogLine]) -> [LogLine] {
        let edge = "[^A-Za-z0-9_/-]"
        let labels = Set([plugin.id, plugin.installed?.plugin?.id].compactMap(\.self)).compactMap { label in
            try? NSRegularExpression(pattern: "(^|\(edge))\(NSRegularExpression.escapedPattern(for: label))($|\(edge))", options: .caseInsensitive)
        }
        return log.filter { line in
            labels.contains { $0.firstMatch(in: line.text, range: NSRange(line.text.startIndex..., in: line.text)) != nil }
        }
    }
}
