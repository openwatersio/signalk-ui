import Foundation
import Testing

@testable import SignalKServer

@Suite struct SavedServerTests {
    private func server() -> SavedServer {
        SavedServer(
            name: "Boat", arrival: Arrival(address: "https://signalk.local:3443", vessel: "vessels.a"), certificate: "abc")
    }

    @Test func reachesAHostOneWay() {
        var server = server()
        server.add("https://boat.example.com")
        #expect(server.addresses == ["https://boat.example.com", "https://signalk.local:3443"])
        let isDowngraded = server.add("http://signalk.local:3000")
        #expect(!isDowngraded)
        #expect(server.addresses.count == 2 && server.certificates.count == 1)

        server.add("http://192.168.1.10")
        server.asked = AskedAccess(address: "http://192.168.1.10", href: "/", device: "Phone")
        let isUpgraded = server.add("https://192.168.1.10")
        #expect(isUpgraded)
        #expect(!server.addresses.contains("http://192.168.1.10") && server.asked == nil)
    }

    @Test func theDemoIsStillTheDemoOnceSaved() {
        let saved = SavedServer.all(in: SavedServer.data(for: [.demo, server()], unread: [])).servers
        #expect(saved.map(\.isDemo) == [true, false] && saved.first?.isRenamed == true)
    }

    @Test func aBoatWithTheDemosIDIsSomeonesOwn() {
        let demo = SavedServer.demo
        let arrival = Arrival(address: "http://b.local", vessel: demo.vessel)
        #expect(demo.matches(Arrival(address: "https://demo.signalk.org", vessel: demo.vessel)) && !demo.matches(arrival))
        let own = SavedServer(name: "Boat", arrival: arrival)
        #expect(!own.isDemo && own.matches(Arrival(address: "http://192.168.1.10", vessel: demo.vessel)))
    }

    @Test func survivesWhatItCannotRead() throws {
        let whole = String(decoding: try JSONEncoder().encode(server()), as: UTF8.self)
        let bare = #"{"id":"6F9619FF-8B86-D011-B42D-00C04FC964FF","vessel":"vessels.b","addresses":["http://b.local"],"asked":{"href":"/"}}"#
        let (saved, unread) = SavedServer.all(in: Data("[\(whole),\(bare),{\"id\":4},null]".utf8))
        let again = SavedServer.all(in: SavedServer.data(for: saved, unread: unread))
        #expect(again.servers == saved && again.unread == unread && unread.map { String(decoding: $0, as: UTF8.self) } == ["{\"id\":4}", "null"])
        #expect(saved.map(\.vessel) == ["vessels.a", "vessels.b"])
        #expect(saved.last?.asked == nil && saved.last?.isRenamed == false)
        #expect(SavedServer.all(in: Data("?".utf8)).servers.isEmpty)
    }
}
