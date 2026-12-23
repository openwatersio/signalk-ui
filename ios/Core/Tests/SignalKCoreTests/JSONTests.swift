import Testing

@testable import SignalKCore

@Suite struct JSONTests {
    @Test func keepsTheOrderOfFields() throws {
        let text = #"{"b":1,"a":[true,null,-2.5e3],"c":{"d":"x"}}"#
        #expect(try JSON.parse(" " + text + "\n").text == #"{"b":1,"a":[true,null,-2500],"c":{"d":"x"}}"#)
    }

    @Test func readsEscapes() throws {
        #expect(try JSON.parse(#""\u00b0 \ud83d\ude00 \n\"\\\/ \ud83d""#).string == "° 😀 \n\"\\/ \u{FFFD}")
    }

    @Test(arguments: ["", "{", "[1,]", #"{"a"}"#, "01", "1.", "nul", "\"a", "1 2", #"{"a":1,}"#, "'a'", "-"])
    func refuses(_ text: String) {
        #expect(throws: JSON.ParseError.self) { try JSON.parse(text) }
    }

    @Test func refusesEndlessNesting() {
        #expect(throws: JSON.ParseError.self) { try JSON.parse(String(repeating: "[", count: 100_000)) }
    }

    @Test(arguments: [
        (0, "0"), (-0.5, "-0.5"), (100, "100"), (0.000001, "0.000001"), (0.0000015, "0.0000015"), (1.5e-7, "1.5e-7"),
        (1e20, "100000000000000000000"), (1e21, "1e+21"), (1.25e22, "1.25e+22"), (0.1, "0.1"), (123456.789, "123456.789")
    ])
    func writesNumbersAsJavaScriptDoes(_ number: Double, _ text: String) {
        #expect(plain(number) == text)
    }
}
