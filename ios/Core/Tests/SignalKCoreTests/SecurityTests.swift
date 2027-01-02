import Testing
@testable import SignalKCore

/// What the Security page shows and sends. The web's rules are in src/pages/SecurityPage.tsx.
@Suite struct SecurityTests {
    private let admin = BoatUser(id: "admin", type: "admin")
    private let crew = BoatUser(id: "crew", type: "readwrite")

    private func on(_ users: [BoatUser], hasBackup: Bool? = false, me: String? = "admin", config: JSON = .object([:])) -> BoatSecurity {
        BoatSecurity(users: users, config: config, hasBackup: hasBackup, me: me)
    }

    @Test func anAdminWithAPasswordCanDisableIt() {
        #expect(on([admin, crew]) == .on(canDisable: true))
        #expect(on([admin, crew], hasBackup: true) == .on(canDisable: true))
        #expect(on([admin, crew], me: "crew") == .on(canDisable: false))
        #expect(on([admin, crew], me: nil) == .on(canDisable: false))
        #expect(on([BoatUser(id: "admin", type: "admin", isOIDC: true)]) == .on(canDisable: false))
    }

    @Test func aServerThatSaysNothingOfABackupCannotDisableIt() {
        #expect(on([admin], hasBackup: nil) == .on(canDisable: false))
    }

    @Test func noUsersBesideABackupMeansItIsBeingDisabled() {
        #expect(on([], hasBackup: true) == .turningOff)
        #expect(on([], hasBackup: true, config: .object(["immutableConfig": .bool(true)])) == .turningOff)
        #expect(on([], hasBackup: false) == .on(canDisable: false))
    }

    @Test func anAdminSetFromOutsideFixesTheSettings() {
        #expect(on([admin], config: .object(["immutableConfig": .bool(true)])) == .fixed)
        #expect(on([admin], config: .object(["immutableConfig": .bool(false)])) == .on(canDisable: true))
    }

    @Test func withSecurityOffABackupOrARestartDecides() {
        #expect(BoatSecurity(login: .object([:]), hasBackup: true) == .off(hasBackup: true))
        #expect(BoatSecurity(login: .object([:]), hasBackup: nil) == .off(hasBackup: false))
        #expect(BoatSecurity(login: .object(["securityWasEnabled": .bool(true)]), hasBackup: true) == .turningOn)
    }

    @Test func knowsWhoSignsInThroughAnotherSite() throws {
        let users = try #require(BoatUser.all(try JSON.parse(#"[{"userId":"a","type":"admin","isOIDC":true},{"userId":"b","type":"admin"}]"#)))
        #expect(users.map(\.isOIDC) == [true, false])
    }

    @Test func checksTheFirstAdminsName() {
        #expect(BoatSecurity.problem(withFirstAdmin: "") == "Enter a username")
        for name in ["new", "New", "a/b", #"a\b"#] { #expect(BoatSecurity.problem(withFirstAdmin: name) == "Use a name other than “new”, without slashes") }
        for name in ["anna", "newer"] { #expect(BoatSecurity.problem(withFirstAdmin: name) == nil) }
    }

    @Test func sendsWhoSecurityIsEnabledWith() {
        #expect(SecurityAdmin.new(name: "anna", password: "x", anyoneCanRead: false).body.text == #"{"userId":"anna","password":"x","allow_readonly":false}"#)
        #expect(SecurityAdmin.earlier(name: "anna", password: "x").body.text == #"{"restore":true,"username":"anna","password":"x"}"#)
    }

    @Test func saysHowToFinishAndWhatWentWrong() {
        let start = "Signal K can’t restart itself until security is enabled, so restart it the way you normally do."
        #expect(BoatSecurity.howToFinish(as: nil) == "\(start) Then sign in.")
        #expect(BoatSecurity.howToFinish(as: "anna") == "\(start) Then sign in as anna.")
        #expect(BoatSecurity.problem(disabling: "Invalid username or password") == "That password isn’t right.")
        #expect(BoatSecurity.problem(disabling: "Disk full") == "Disk full")
    }

    @Test func onlyTheSecurityFileChangesSecurity() {
        #expect(SettingsFile.all.filter(\.value.isSecurity).map(\.key) == ["security"])
    }
}
