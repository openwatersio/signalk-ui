import Foundation
import Testing
@testable import SignalKCore

@Suite struct ServerLogTests {
    @Test func readsALineWithoutTheColorsOfATerminal() throws {
        let message = try JSON.parse(#"{"type":"LOG","data":{"ts":"Jan 01 10:00:00","row":"\u001b[31mIt broke\u001b[0m  \n","isError":true}}"#)
        #expect(ServerLog.Event(message) == .line(ServerLog.Line(time: "Jan 01 10:00:00", text: "It broke", isError: true)))
        #expect(ServerLog.Event(try JSON.parse(#"{"type":"LOG","data":{"row":"Started"}}"#)) == .line(ServerLog.Line(time: "", text: "Started")))
    }

    @Test func hearsOnlyWhatThePagesShow() throws {
        #expect(ServerLog.Event(try JSON.parse(#"{"type":"LOG_CLEARED"}"#)) == .cleared)
        #expect(ServerLog.Event(try JSON.parse(#"{"type":"DEBUG_SETTINGS","data":{"debugEnabled":"a,b","rememberDebug":true}}"#))
            == .debug(ServerLog.Debug(enabled: ["a", "b"], isRemembered: true)))
        #expect(ServerLog.Event(try JSON.parse(#"{"type":"DEBUG_SETTINGS","data":{"debugEnabled":""}}"#)) == .debug(ServerLog.Debug(enabled: [], isRemembered: false)))
        #expect(ServerLog.Event(try JSON.parse(#"{"type":"SERVERSTATISTICS","data":{}}"#)) == nil)
        #expect(ServerLog.Event(try JSON.parse(#"{"type":"LOG","data":{}}"#)) == nil)
        #expect(ServerLog.Event(try JSON.parse(#"{"updates":[]}"#)) == nil)
    }

    @Test func sendsTheWholeListOfPartsThatLogMore() {
        let debug = ServerLog.Debug(enabled: ["a", "b"], isRemembered: false)
        #expect(debug.body(setting: "c", true).text == #"{"value":"a,b,c"}"#)
        #expect(debug.body(setting: "a", true).text == #"{"value":"a,b"}"#)
        #expect(debug.body(setting: "a", false).text == #"{"value":"b"}"#)
        #expect(ServerLog.Debug(enabled: ["a"], isRemembered: false).body(setting: "a", false).text == #"{"value":""}"#)
    }

    @Test func saysHowManyPartsLogMore() {
        #expect(ServerLog.Debug(enabled: [], isRemembered: false).line == "Useful when reporting a problem")
        #expect(ServerLog.Debug(enabled: ["a"], isRemembered: false).line == "For 1 part of Signal K")
        #expect(ServerLog.Debug(enabled: ["a", "b"], isRemembered: false).line == "For 2 parts of Signal K")
    }

    @Test func listsThePartsInOrderWithOnesTheServerDoesNotKnowYet() {
        let debug = ServerLog.Debug(enabled: ["zeta", "signalk-server:api"], isRemembered: false)
        #expect(debug.parts(known: ["signalk-server:api", "express:router"]) == ["express:router", "signalk-server:api", "zeta"])
        #expect(debug.parts(known: ["signalk-server:api", "express:router"], matching: " API ") == ["signalk-server:api"])
    }
}
