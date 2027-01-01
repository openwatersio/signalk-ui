import Foundation
import Testing
@testable import SignalKCore

/// The web's cases for the same rules are in src/settings/security.test.ts.
@Suite struct PeopleTests {
    private let admin = BoatUser(id: "admin", type: "admin")
    private let crew = BoatUser(id: "crew", type: "readwrite")
    private let other = BoatUser(id: "b", type: "admin")

    @Test func keepsYouFromRemovingYourself() {
        #expect(admin.whyKeep(among: [admin, other], me: "admin") == "This is you. Sign in as another admin to change it.")
    }

    @Test func keepsTheOnlyAdmin() {
        #expect(admin.whyKeep(among: [admin, crew], me: "crew") == "This is the only admin. Make someone else an admin first.")
    }

    @Test func letsAnyoneElseGo() {
        #expect(crew.whyKeep(among: [admin, crew], me: "admin") == nil)
        #expect(admin.whyKeep(among: [admin, other], me: "b") == nil)
    }

    @Test func saysWhenAccessEndsOrEnded() {
        let now = Date(timeIntervalSince1970: 1_780_272_000)
        func device(_ expiry: Double?) -> AccessDevice { AccessDevice(id: "x", permissions: "readonly", expiry: expiry) }
        #expect(device(nil).accessUntil(now: now) == "Never expires")
        #expect(device(0).accessUntil(now: now) == "Never expires")
        #expect(device(now.timeIntervalSince1970 + 86_400 * 30).accessUntil(now: now).hasPrefix("Expires "))
        #expect(device(now.timeIntervalSince1970 - 60).accessUntil(now: now).hasPrefix("Expired "))
        #expect(device(nil).line(now: now) == "Read only · Never expires")
    }

    @Test func readsTheUsersByName() throws {
        let users = try #require(BoatUser.all(try JSON.parse(#"[{"userId":"crew","type":"readwrite"},{"userId":"Anna","type":"captain"},{"type":"admin"}]"#)))
        #expect(users.map(\.id) == ["Anna", "crew"])
        #expect(users.map { Permission.title(of: $0.type) } == ["captain", "Read and write"])
        #expect(users[1].title(me: "crew") == "crew (you)")
        #expect(users[0].title(me: "crew") == "Anna")
        #expect(BoatUser.all(.string("Security disabled")) == nil)
    }

    /// A device can describe itself with anything, and the server keeps it.
    @Test func namesADeviceByWhatItSaysOrItsID() throws {
        let devices = try #require(
            AccessDevice.all(
                try JSON.parse(
                    #"[{"clientId":"b-2","permissions":"readonly","description":7},{"clientId":"a-1","permissions":"admin","description":" Galley tablet ","tokenExpiry":1},{"clientId":"c-3","permissions":"readwrite","description":"  "}]"#
                )))
        #expect(devices.map(\.name) == ["b-2", "c-3", "Galley tablet"])
        #expect(devices[0].description == nil)
        #expect(devices[2].expiry == 1)
    }

    @Test func checksANewUser() {
        #expect(BoatUser.problem(withName: "") == "Enter a username")
        for name in ["new", "NEW", "a/b", #"a\b"#] { #expect(BoatUser.problem(withName: name) == "Use a name other than “new”, without slashes") }
        for name in ["anna", "newer", "Anna Maria"] { #expect(BoatUser.problem(withName: name) == nil) }
        #expect(BoatUser.problem(withPassword: "") == "Enter a password")
        #expect(BoatUser.problem(withPassword: " ") == nil)
    }
}
