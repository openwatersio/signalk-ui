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

    private func hear(_ restore: inout Restore, _ states: String...) throws {
        for state in states { _ = restore.hear(try status(state), isWaiting: false) }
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
        #expect(try !restore.hear(status("Copying Files", #","percentComplete":"-""#), isWaiting: false))
        #expect(restore.progress == "Copying Files")
        #expect(try !restore.hear(status("Copying Files", #","percentComplete":12.5"#), isWaiting: false))
        #expect(restore.progress == "Copying Files · 13%")
        #expect(restore.isWorking && restore.problem == nil)
        #expect(try restore.hear(status("Complete", #","percentComplete":100"#), isWaiting: false))
        #expect(restore.isDone && !restore.isWorking)
        #expect(Restore.Status(nil) == nil)
    }

    /// The server goes on after a copy failed, and says that it is complete.
    @Test func aFailureIsNoSuccessWhateverComesAfter() throws {
        var restore = accepted()
        for state in ["Copying Files", "Installing Plugins", "error", "Installing Plugins"] { #expect(try !restore.hear(status(state), isWaiting: false)) }
        #expect(restore.problem == "Couldn’t restore it")
        #expect(try !restore.hear(status("Complete"), isWaiting: false), "It asks for a restart")
        #expect(!restore.isDone && !restore.isWorking && restore.problem == "Couldn’t restore it")

        restore = accepted()
        #expect(try !restore.hear(status("error", #","message":"Disk full""#), isWaiting: false))
        #expect(restore.problem == "Couldn’t restore it. Disk full")
        // The next one can work.
        restore.ask()
        restore.accept()
        #expect(restore.isWorking && restore.problem == nil)
        #expect(try !restore.hear(status("Copying Files"), isWaiting: false))
        #expect(try restore.hear(status("Complete"), isWaiting: false))
        #expect(restore.isDone)
    }

    /// The server sends the last restore's status to whoever connects, which can be while this one is being asked for.
    @Test(arguments: ["Complete", "error"]) func theEndOfTheLastRestoreIsNotThisOnes(_ end: String) throws {
        var restore = Restore()
        _ = restore.hear(try status(end), isWaiting: false)
        #expect(!restore.isDone && restore.problem == nil)
        restore.ask()
        _ = restore.hear(try status(end), isWaiting: false)
        restore.accept()
        #expect(restore.isWorking && restore.progress == "Starting")
    }

    /// Another device can ask for a restore of its own.
    @Test func whatComesAfterTheEndIsAnotherRestores() throws {
        var restore = accepted()
        for state in ["Copying Files", "Complete"] { _ = restore.hear(try status(state), isWaiting: false) }
        for state in ["Copying Files", "error"] {
            _ = restore.hear(try status(state), isWaiting: false)
            #expect(restore.isDone && !restore.isWorking && restore.problem == nil)
        }
    }

    /// The server doesn't wait for its copies, so one can fail after it has said that it is complete.
    @Test func aFailureAfterTheEndStillCounts() throws {
        var restore = accepted()
        #expect(try !restore.hear(status("Copying Files"), isWaiting: false))
        #expect(try restore.hear(status("Complete"), isWaiting: false))
        #expect(restore.isDone)
        #expect(try !restore.hear(status("error"), isWaiting: true), "It still asks for a restart")
        #expect(!restore.isDone && !restore.isWorking && restore.problem == "Couldn’t restore it")
    }

    /// An earlier restore that worked still waits for its restart when a later one fails.
    @Test func aFailureLeavesTheRestartOfTheRestoreBefore() throws {
        var restore = accepted()
        #expect(try restore.hear(status("Complete"), isWaiting: false))
        for state in ["Copying Files", "Complete", "error"] { #expect(try restore.hear(status(state), isWaiting: true)) }
    }

    /// No answer doesn't say whether the server has started, and what it says next does.
    @Test func followsARestoreWhoseAnswerWasLost() throws {
        var restore = Restore()
        restore.ask()
        restore.missAnswer()
        // The last restore's, repeated.
        try hear(&restore, "error", "Complete")
        #expect(restore.isUnanswered && restore.isWorking && restore.progress == "Starting")
        try hear(&restore, "Copying Files")
        #expect(!restore.isUnanswered && restore.isWorking && restore.progress == "Copying Files")
        try hear(&restore, "Complete")
        #expect(restore.isDone)

        // What it says can come before the answer is given up on.
        restore.ask()
        try hear(&restore, "Copying Files", "Complete")
        restore.missAnswer()
        #expect(restore.isDone)

        restore.ask()
        restore.missAnswer()
        restore.lose()
        #expect(!restore.isWorking && restore.problem == "Can’t reach the server.")
        restore.ask()
        restore.lose()
        restore.missAnswer()
        #expect(!restore.isWorking && restore.problem == "Can’t reach the server.")
    }

    /// The server says that it is working before it says that it is complete.
    @Test func aLoneCompleteIsNoSuccess() throws {
        var restore = accepted()
        _ = restore.hear(try status("Complete"), isWaiting: false)
        #expect(!restore.isDone && restore.isWorking)
        for state in ["Installing Plugins", "Complete"] { _ = restore.hear(try status(state), isWaiting: false) }
        #expect(restore.isDone)
    }

    /// What the server says can overtake its answer, since it comes on another connection.
    @Test func anEndThatOvertakesTheAnswerCounts() throws {
        var restore = Restore()
        restore.ask()
        for state in ["Copying Files", "error", "Complete"] { _ = restore.hear(try status(state), isWaiting: false) }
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
        _ = restore.hear(try status("Copying Files"), isWaiting: false)
        restore.lose()
        // The next connection repeats the last word.
        _ = restore.hear(try status("Complete"), isWaiting: false)
        #expect(!restore.isWorking && !restore.isDone && restore.problem == "Can’t reach the server.")
        restore = accepted()
        for state in ["Installing Plugins", "Complete"] { _ = restore.hear(try status(state), isWaiting: false) }
        restore.lose()
        #expect(restore.isDone)
    }
}
