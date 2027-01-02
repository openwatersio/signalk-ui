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

    @Test func knowsTheNamesTheServerTakes() {
        #expect(Backups.isName("signalk-Jan-02-2027-01T28.backup") && Backups.isName("signalk-Jan-02-2027-01T28.backup.zip"))
        #expect(!Backups.isName("signalk-Jan-02-2027-01T28.zip") && !Backups.isName("Copy of signalk-1.backup"))
    }

    private func status(_ state: String, _ more: String = "") throws -> Restore.Status {
        try #require(Restore.Status(try JSON.parse(#"{"state":"\#(state)"\#(more)}"#)))
    }

    private func accepted() -> Restore {
        var restore = Restore()
        restore.ask()
        restore.accept()
        return restore
    }

    @Test func saysHowARestoreGoes() throws {
        var restore = Restore()
        #expect(!restore.isWorking && !restore.isDone)
        restore.ask()
        #expect(restore.isWorking && restore.progress == "Starting")
        restore.accept()
        #expect(restore.isWorking && restore.progress == "Starting")
        #expect(try !restore.hear(status("Copying Files", #","percentComplete":"-""#)))
        #expect(restore.progress == "Copying Files")
        #expect(try !restore.hear(status("Copying Files", #","percentComplete":12.5"#)))
        #expect(restore.progress == "Copying Files · 13%")
        #expect(restore.isWorking && restore.problem == nil)
        #expect(try restore.hear(status("Complete", #","percentComplete":100"#)))
        #expect(restore.isDone && !restore.isWorking)
        #expect(Restore.Status(nil) == nil)
    }

    /// The server goes on after a copy failed, and says that it is complete.
    @Test func aFailureIsNoSuccessWhateverComesAfter() throws {
        var restore = accepted()
        for state in ["Copying Files", "Installing Plugins", "error", "Installing Plugins"] { #expect(try !restore.hear(status(state))) }
        #expect(restore.problem == "Couldn’t restore it")
        #expect(try !restore.hear(status("Complete")), "It asks for a restart")
        #expect(!restore.isDone && !restore.isWorking && restore.problem == "Couldn’t restore it")

        restore = accepted()
        #expect(try !restore.hear(status("error", #","message":"Disk full""#)))
        #expect(restore.problem == "Couldn’t restore it. Disk full")
        // The next one can work.
        restore.ask()
        restore.accept()
        #expect(restore.isWorking && restore.problem == nil)
        #expect(try !restore.hear(status("Copying Files")))
        #expect(try restore.hear(status("Complete")))
        #expect(restore.isDone)
    }

    /// The server sends the last restore's status to whoever connects, which can be while this one is being asked for.
    @Test(arguments: ["Complete", "error"]) func theEndOfTheLastRestoreIsNotThisOnes(_ end: String) throws {
        var restore = Restore()
        _ = restore.hear(try status(end))
        #expect(!restore.isDone && restore.problem == nil)
        restore.ask()
        _ = restore.hear(try status(end))
        restore.accept()
        #expect(restore.isWorking && restore.progress == "Starting")
    }

    /// Another device can ask for a restore of its own.
    @Test func whatComesAfterTheEndIsAnotherRestores() throws {
        var restore = accepted()
        for state in ["Copying Files", "Complete"] { _ = restore.hear(try status(state)) }
        for state in ["Copying Files", "error"] {
            _ = restore.hear(try status(state))
            #expect(restore.isDone && !restore.isWorking && restore.problem == nil)
        }
    }

    /// The server says that it is working before it says that it is complete.
    @Test func aLoneCompleteIsNoSuccess() throws {
        var restore = accepted()
        _ = restore.hear(try status("Complete"))
        #expect(!restore.isDone && restore.isWorking)
        for state in ["Installing Plugins", "Complete"] { _ = restore.hear(try status(state)) }
        #expect(restore.isDone)
    }

    /// What the server says can overtake its answer, since it comes on another connection.
    @Test func anEndThatOvertakesTheAnswerCounts() throws {
        var restore = Restore()
        restore.ask()
        for state in ["Copying Files", "error", "Complete"] { _ = restore.hear(try status(state)) }
        #expect(restore.isWorking)
        restore.accept()
        #expect(restore.problem == "Couldn’t restore it")
    }

    @Test func stopsWaitingOnceNothingSaysHowItEnds() throws {
        var restore = Restore()
        restore.ask()
        restore.lose()
        #expect(restore.isWorking, "The answer is still to come")
        restore.accept()
        #expect(!restore.isWorking && restore.problem == "Can’t reach the server.")
        restore = accepted()
        _ = restore.hear(try status("Copying Files"))
        restore.lose()
        // The next connection repeats the last word.
        _ = restore.hear(try status("Complete"))
        #expect(!restore.isWorking && !restore.isDone && restore.problem == "Can’t reach the server.")
        restore = accepted()
        for state in ["Installing Plugins", "Complete"] { _ = restore.hear(try status(state)) }
        restore.lose()
        #expect(restore.isDone)
    }
}
