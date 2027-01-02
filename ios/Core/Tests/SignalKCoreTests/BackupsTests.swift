import Foundation
import Testing
@testable import SignalKCore

@Suite struct BackupsTests {
    @Test func listsWhatABackupHolds() throws {
        #expect(Backups.contents(try JSON.parse(#"["settings.json","plugin-config-data/",7]"#)) == ["settings.json", "plugin-config-data/"])
        #expect(Backups.contents(.string("<html>")) == nil)
    }

    @Test func describesTheNamesPeopleWillRecognize() {
        #expect(Backups.description(of: "settings.json") == "Server options and connections")
        #expect(Backups.description(of: "plugin-config-data/") == "Plugin settings")
        #expect(Backups.description(of: "charts/") == nil)
    }

    @Test func asksForWhatWasChosen() {
        #expect(Backups.path(includingPlugins: true) == "/skServer/backup?includePlugins=true")
        #expect(Backups.path(includingPlugins: false) == "/skServer/backup?includePlugins=false")
        #expect(Backups.request(restoring: ["settings.json", "resources/"]).text == #"{"settings.json":true,"resources/":true}"#)
    }

    @Test func saysHowARestoreGoes() throws {
        func restore(_ step: Restore.Step, _ said: String?) throws -> Restore { Restore(step, try said.flatMap { Restore.Status(try JSON.parse($0)) }) }
        #expect(try restore(.asking, nil).progress == "Starting")
        #expect(try restore(.accepted, nil).isWorking)
        #expect(try restore(.accepted, #"{"state":"Copying Files","percentComplete":"-"}"#).progress == "Copying Files")
        let copying = try restore(.accepted, #"{"state":"Copying Files","message":"Copying settings.json","percentComplete":12.5}"#)
        #expect(copying.progress == "Copying Files · 13%")
        #expect(copying.isWorking && copying.problem == nil)
        let failed = try restore(.accepted, #"{"state":"error","message":"Disk full","percentComplete":"-"}"#)
        #expect(failed.problem == "Disk full")
        #expect(!failed.isWorking && !failed.isDone)
        let done = try restore(.accepted, #"{"state":"Complete","message":"Please restart","percentComplete":100}"#)
        #expect(done.isDone && !done.isWorking)
    }

    /// The server sends the last restore's status to whoever connects.
    @Test func anotherRestoreIsNotThisOne() throws {
        let complete = Restore.Status(try JSON.parse(#"{"state":"Complete"}"#)), failed = Restore.Status(try JSON.parse(#"{"state":"error","message":"Disk full"}"#))
        #expect(!Restore(.notAsked, complete).isDone && !Restore(.notAsked, complete).isWorking)
        #expect(Restore(.notAsked, failed).problem == nil)
        // Until the server has taken it, no status says that it is over.
        #expect(Restore(.asking, complete).isWorking && !Restore(.asking, complete).isDone)
        #expect(Restore.Status(nil) == nil)
    }
}
