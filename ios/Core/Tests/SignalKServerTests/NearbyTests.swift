#if canImport(Darwin)
import Foundation
import Testing

@testable import SignalKServer

@Suite struct NearbyTests {
    @Test(arguments: [
        (false, "signalk.local", 3000, "http://signalk.local:3000"),
        (false, "pi.local", 80, "http://pi.local"),
        (true, "boat.local", 3443, "https://boat.local:3443"),
        (true, "boat.local", 443, "https://boat.local"),
        (false, "192.168.1.20", 3000, "http://192.168.1.20:3000"),
    ])
    func usesAHostThatAnAddressCanHold(isSecure: Bool, host: String, port: Int, address: String) {
        #expect(Nearby.address(isSecure: isSecure, host: host, port: port) == address)
    }

    /// As the system writes them: names with a space, a dot, a backslash and letters beyond a to z in them, and ones that
    /// an address would read as something else.
    @Test(arguments: [
        #"studio\032(2).local"#, #"a\.b.local"#, #"a\\b.local"#, "ærø.local", #"\195\166r.local"#, "", "studio#2.local", "studio/2.local",
        "studio?2.local", "a:b", "a@b.local",
    ])
    func leavesAHostThatAnAddressCantHold(host: String) {
        #expect(Nearby.address(isSecure: false, host: host, port: 3000) == nil)
    }

    @Test func leavesPlainHttpToAHostOnTheInternet() {
        #expect(Nearby.address(isSecure: false, host: "8.8.8.8", port: 3000) == nil)
        #expect(Nearby.address(isSecure: true, host: "8.8.8.8", port: 3443) == "https://8.8.8.8:3443")
    }
}
#endif
