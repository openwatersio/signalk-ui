import Foundation
import Testing
@testable import SignalKCore

@Suite struct DataLogsTests {
    @Test func listsTheNewestFileFirst() throws {
        let answer = try JSON.parse(#"["skserver-raw_2027-01-01T09.log","skserver-raw_2027-01-01T11.log","skserver-raw_2027-01-01T10.log",7]"#)
        #expect(DataLogs.listed(answer) == ["skserver-raw_2027-01-01T11.log", "skserver-raw_2027-01-01T10.log", "skserver-raw_2027-01-01T09.log"])
        #expect(DataLogs.listed(try JSON.parse("[]")) == [])
        #expect(DataLogs.listed(try JSON.parse(#""Error reading logfiles list""#)) == nil)
    }

    @Test func escapesAFilesNameAsTheWebDoes() {
        #expect(DataLogs.path(of: "skserver-raw_2027-01-01T10.log") == "/skServer/logfiles/skserver-raw_2027-01-01T10.log")
        #expect(DataLogs.path(of: "my log #1/é.log") == "/skServer/logfiles/my%20log%20%231%2F%C3%A9.log")
    }
}
