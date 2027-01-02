import Testing
@testable import SignalKCore

/// The web's tests for the same page are src/pages/HistoryPage.test.tsx.
@Suite struct HistoryProvidersTests {
    private static let influxPage = "/plugins/%40signalk%2Finflux"
    private static let none = "No other installed plugin keeps history."

    private func influx(_ more: String) -> String { #"[{"id":"influx","packageName":"@signalk/influx","name":"InfluxDB","version":"1.0.0",\#(more)}]"# }
    private func influx(enabled: Bool) -> String { influx(#""data":{"enabled":\#(enabled),"configuration":{}}"#) }

    /// - Parameter plugins: What is installed, or nothing before the server has said.
    private func housekeeping(_ history: String, plugins: String?) throws -> Housekeeping {
        var housekeeping = Housekeeping()
        if let plugins {
            housekeeping.hear(plugins: try JSON.parse(plugins))
            housekeeping.hear(webapps: .array([]))
        }
        housekeeping.hear(event: try JSON.parse(#"{"type":"HISTORYPROVIDERS","data":\#(history)}"#))
        return housekeeping
    }

    private func open(_ ids: [String], _ plugins: String?, isAvailable: Bool = false) throws -> HistoryPage {
        let inUse = ids.first.map { #""defaultId":"\#($0)","# } ?? ""
        let list = ids.map { "\"\($0)\"" }.joined(separator: ",")
        let history = #"{"ids":[\#(list)],\#(inUse)"configuredId":"influx","configuredAvailable":\#(isAvailable)}"#
        return HistoryPage(version: "2.38.2", providers: try housekeeping(history, plugins: plugins).historyProviders)
    }

    private func notice(_ page: HistoryPage) -> HistoryPage.Notice? { if case .choice(_, let notice) = page { notice } else { nil } }

    @Test func saysToEnableTheChosenPluginOnlyWhenItIsDisabled() throws {
        #expect(
            try open([], influx(enabled: false))
                == .nothing(.init(title: "InfluxDB isn’t running", text: "Enable it to get history back. \(Self.none)", action: "InfluxDB", page: Self.influxPage)))
    }

    @Test func leadsToThePageOfOneThatIsEnabledAndKeepsNothing() throws {
        #expect(
            try open([], influx(enabled: true))
                == .nothing(.init(title: "InfluxDB isn’t keeping history", text: Self.none, action: "InfluxDB", page: Self.influxPage)))
    }

    @Test func doesTheSameWhileAnotherStandsInForIt() throws {
        let page = try open(["parquet"], influx(enabled: true))
        #expect(notice(page) == .init(text: "InfluxDB isn’t keeping history, so parquet is in use for now.", page: Self.influxPage))
    }

    @Test func saysWhenADisabledOneTakesOverAgain() throws {
        let page = try open(["parquet"], influx(enabled: false))
        #expect(
            notice(page)
                == .init(text: "InfluxDB isn’t running, so parquet is in use for now. InfluxDB takes over when it’s enabled.", page: Self.influxPage))
    }

    @Test func givesNoAdviceUntilItKnowsWhetherThePluginIsEnabled() throws {
        #expect(
            try open([], nil)
                == .nothing(.init(title: "influx isn’t keeping history", text: Self.none, action: "Find a plugin", page: "/plugins/add?q=history")))
    }

    @Test(arguments: [#""data":{}"#, #""data":{"configuration":null}"#]) func doesNotSayToEnableOneThatNeedsItsSettingsFirst(data: String) throws {
        let settings = #""schema":{"type":"object","properties":{"url":{"type":"string"}}}"#
        #expect(
            try open([], influx("\(settings),\(data)"))
                == .nothing(.init(title: "InfluxDB isn’t keeping history", text: Self.none, action: "InfluxDB", page: Self.influxPage)))
        // One that comes with Signal K is there whether or not anyone means to use it.
        guard case .nothing(let bundled) = try open([], influx(#"\#(settings),\#(data),"bundled":true"#)) else { Issue.record("It offers a choice"); return }
        #expect(bundled.title == "InfluxDB isn’t running")
    }

    @Test func waitsForOneThatIsStarting() throws {
        #expect(try open([], influx(enabled: true), isAvailable: true) == .waiting)
    }

    @Test func waitsUntilTheServerHasSaid() {
        #expect(Housekeeping().historyProviders == nil)
        #expect(HistoryPage(version: "2.38.2", providers: nil) == .waiting)
        #expect(HistoryPage(version: nil, providers: nil) == .waiting)
    }

    @Test func needsASignalKThatSays() {
        #expect(HistoryPage(version: "2.30.0", providers: nil) == .tooOld)
        #expect(HistoryPage(version: "2.31.0-beta.1", providers: nil) == .waiting)
    }

    @Test func leadsToAPluginWhenNothingEverKeptAny() throws {
        let nothing = HistoryPage.nothing(
            .init(
                title: "Nothing is keeping history", text: "Install a plugin that keeps history, and enable it.", action: "Find a plugin",
                page: "/plugins/add?q=history"))
        #expect(try open([], "[]") == nothing, "The chosen one was uninstalled")
        let history = try housekeeping(#"{"ids":[],"configuredAvailable":false}"#, plugins: "[]")
        #expect(HistoryPage(version: "2.38.2", providers: history.historyProviders) == nothing)
    }

    @Test func offersAChoiceWhenThereIsOne() throws {
        func canChange(_ page: HistoryPage) -> Bool? { if case .choice(let providers, _) = page { providers.canChange } else { nil } }
        #expect(canChange(try open(["influx"], influx(enabled: true), isAvailable: true)) == false)
        #expect(canChange(try open(["influx", "parquet"], influx(enabled: true), isAvailable: true)) == true)
        let replaced = try open(["parquet"], "[]")
        #expect(canChange(replaced) == true, "It stands in for one that is gone")
        #expect(notice(replaced) == .init(text: "The chosen plugin isn’t installed, so parquet is in use for now. Choose one to keep.", page: nil))
    }

    /// Keeping the one in use is a choice while it only stands in for another.
    @Test func letsSomeoneKeepTheStandIn() throws {
        func providers(_ page: HistoryPage) throws -> HistoryProviders {
            guard case .choice(let providers, _) = page else { throw CancellationError() }
            return providers
        }
        let standing = try providers(open(["parquet"], influx(enabled: true)))
        #expect(standing.chosen == nil)
        #expect(standing.canChoose("parquet"))
        #expect(!standing.canChoose("influx"), "It isn't running")
        let chosen = try providers(open(["influx", "parquet"], influx(enabled: true), isAvailable: true))
        #expect(chosen.chosen == "influx")
        #expect(!chosen.canChoose("influx"))
        #expect(chosen.canChoose("parquet"))
    }

    @Test func namesNoStandInWhenNoneAnswers() throws {
        for id in [#""defaultId":"","#, ""] {
            let history = try housekeeping(#"{"ids":["parquet"],\#(id)"configuredId":"gone","configuredAvailable":false}"#, plugins: "[]")
            let providers = try #require(history.historyProviders)
            #expect(HistoryPage(version: "2.38.2", providers: providers) == .choice(providers, notice: nil))
        }
    }

    /// Another admin chose again before the answer to this one's choice came.
    @Test func aLateAnswerLeavesWhatTheServerSaidSince() throws {
        func says(_ id: String) throws -> JSON {
            try JSON.parse(#"{"type":"HISTORYPROVIDERS","data":{"ids":["a","b"],"defaultId":"\#(id)","configuredId":"\#(id)","configuredAvailable":true}}"#)
        }
        var housekeeping = Housekeeping()
        housekeeping.hear(event: try says("a"))
        let sent = housekeeping.historyEvents
        housekeeping.hear(event: try says("b"))
        housekeeping.hear(event: try says("a"))
        housekeeping.chose(historyProvider: "b", after: sent)
        #expect(housekeeping.historyProviders?.chosen == "a")
        housekeeping.chose(historyProvider: "b", after: housekeeping.historyEvents)
        #expect(housekeeping.historyProviders?.chosen == "b")
    }

    @Test func listsThemByNameAndTakesAChoice() throws {
        var housekeeping = try housekeeping(
            #"{"ids":["parquet","influx"],"defaultId":"parquet","configuredId":"gone","configuredAvailable":false}"#, plugins: influx(enabled: true))
        #expect(housekeeping.historyProviders?.all.map(\.name) == ["parquet", "InfluxDB"])
        housekeeping.chose(historyProvider: "gone", after: housekeeping.historyEvents)
        #expect(housekeeping.historyProviders?.inUse?.id == "parquet")
        housekeeping.chose(historyProvider: "influx", after: housekeeping.historyEvents)
        #expect(housekeeping.historyProviders?.inUse?.name == "InfluxDB")
        #expect(housekeeping.historyProviders?.missing == nil)
    }
}
