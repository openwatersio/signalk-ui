import XCTest

/// Drives the app against two real servers, such as those `npm run server` starts. Pass where they are, and whose they
/// are, in SIGNALK_TEST_SERVERS: `http://localhost:3710,http://localhost:3720`.
final class AppTests: XCTestCase {
    private var servers: [String] = []
    private var app: XCUIApplication!

    override func setUp() async throws {
        continueAfterFailure = false
        servers = (ProcessInfo.processInfo.environment["SIGNALK_TEST_SERVERS"] ?? "").split(separator: ",").map(String.init)
        try XCTSkipUnless(servers.count == 2, "SIGNALK_TEST_SERVERS names no servers")
    }

    @MainActor private func launch(_ arguments: [String: String] = [:], isFresh: Bool = true) {
        app = XCUIApplication()
        app.launchArguments = arguments.flatMap { ["-\($0.key)", $0.value] } + (isFresh ? ["-reset"] : [])
        app.launch()
    }

    @MainActor private func picture(_ name: String) {
        let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        picture.name = name
        picture.lifetime = .keepAlways
        add(picture)
    }

    @MainActor @discardableResult private func see(_ element: XCUIElement, _ line: UInt = #line) -> XCUIElement {
        XCTAssertTrue(element.waitForExistence(timeout: 15), "Never saw \(element)", line: line)
        return element
    }

    @MainActor private func connect(to address: String) {
        let field = see(app.textFields["Address"])
        field.tap()
        field.typeText(address)
        app.buttons["Connect"].firstMatch.tap()
    }

    @MainActor private func signIn(password: String = "admin") {
        let name = see(app.textFields["User name"])
        name.tap()
        name.typeText("admin")
        app.secureTextFields["Password"].tap()
        app.secureTextFields["Password"].typeText(password + "\n")
        if password == "admin" { declineToSave() }
    }

    /// The system offers to keep the password, over whatever comes next. It ignores a touch while it is still arriving.
    @MainActor private func declineToSave() {
        let button = app.buttons["Not Now"]
        guard button.waitForExistence(timeout: 6) else { return }
        for _ in 0..<5 where button.exists {
            button.tap()
            _ = button.waitForNonExistence(timeout: 2)
        }
    }

    /// The first button whose label starts this way. A row reads out its title and second line as one.
    @MainActor private func labeled(_ start: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch
    }

    @MainActor private func go(to place: String) { see(app.buttons[place].firstMatch).tap() }

    @MainActor func testFirstBoatFromAddressToLiveValue() {
        launch()
        picture("1 Add a server")
        connect(to: "my boat")
        see(app.staticTexts["That doesn’t look like an address."])
        app.textFields["Address"].tap()
        app.textFields["Address"].typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 10))
        connect(to: servers[0])
        see(app.buttons["Sign in"]).tap()
        picture("2 Sign in")
        signIn(password: "wrong")
        see(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Invalid'")).firstMatch)
        app.secureTextFields["Password"].tap()
        app.secureTextFields["Password"].typeText("admin\n")
        declineToSave()

        see(app.staticTexts["Freeboard-SK"])
        see(app.navigationBars["Aurora"])
        picture("3 Home")
        app.searchFields.firstMatch.tap()
        app.searchFields.firstMatch.typeText("panel")
        see(app.staticTexts["Instrument Panel"])
        XCTAssertFalse(app.staticTexts["KIP"].exists)
        picture("3b Search")
        app.buttons.matching(NSPredicate(format: "label IN {'Close', 'Cancel', 'close'}")).firstMatch.tap()
        see(app.staticTexts["Freeboard-SK"]).tap()
        see(app.webViews.firstMatch)
        sleep(6)
        picture("4 Web app")
        XCTAssertFalse(app.tabBars.buttons["Data"].isHittable)
        app.navigationBars.buttons.firstMatch.tap()

        go(to: "Data")
        see(app.staticTexts["Navigation"])
        picture("5 Data")
        app.staticTexts["Navigation"].tap()
        let speed = see(app.staticTexts["Speed over ground"])
        picture("6 Level")
        speed.tap()
        see(app.staticTexts["Raw data"])
        picture("7 Value")
        go(to: "Notifications")
        sleep(1)
        picture("8 Notifications")
        go(to: "Account")
        see(app.staticTexts["Signed in as admin"])
        picture("9 Account")

        go(to: "Home")
        see(app.staticTexts["Freeboard-SK"]).tap()
        see(app.webViews.firstMatch)
        app.navigationBars.buttons.firstMatch.tap()
        go(to: "Account")
        see(app.buttons["Sign out"]).tap()
        see(app.alerts.buttons["Sign out"]).tap()
        go(to: "Home")
        see(app.buttons["Sign in"])
        XCTAssertFalse(app.webViews.firstMatch.exists)
    }

    @MainActor func testTwoBoats() {
        launch()
        connect(to: servers[0])
        see(app.buttons["Sign in"]).tap()
        signIn()
        see(app.staticTexts["Freeboard-SK"])
        go(to: "Account")
        see(labeled("Aurora,")).tap()
        see(app.buttons["Add a server"]).tap()
        connect(to: servers[1])
        see(app.buttons["Ask for access"])
        picture("1 Second boat")
        signIn()
        see(app.navigationBars["Wren"])
        go(to: "Home")
        sleep(1)
        picture("2 Home with two boats")
        see(app.buttons["Switch boats"]).tap()
        see(app.buttons["Edit servers"])
        picture("3 Switching")
        app.buttons["Aurora"].firstMatch.tap()
        see(app.navigationBars["Aurora"])
        app.terminate()

        for look in ["light", "dark", "night"] {
            launch(["appearance": look], isFresh: false)
            go(to: "Home")
            see(app.staticTexts["Freeboard-SK"])
            sleep(2)
            picture("\(look) Home")
            app.staticTexts["Freeboard-SK"].tap()
            sleep(5)
            picture("\(look) Web app")
            app.navigationBars.buttons.firstMatch.tap()
            go(to: "Data")
            see(app.staticTexts["Navigation"]).tap()
            see(app.staticTexts["Speed over ground"])
            picture("\(look) Level")
            go(to: "Account")
            see(labeled("Aurora,")).tap()
            sleep(1)
            picture("\(look) Servers")
            app.terminate()
        }
    }

    @MainActor func testAlertOnALockedPhone() {
        launch()
        connect(to: servers[0])
        see(app.buttons["Sign in"]).tap()
        signIn()
        see(app.staticTexts["Freeboard-SK"])
        go(to: "Account")
        see(app.buttons["Alerts"]).tap()
        see(app.switches.firstMatch).switches.firstMatch.tap()
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        if springboard.buttons["Allow"].waitForExistence(timeout: 5) { springboard.buttons["Allow"].tap() }
        see(app.buttons["Send a test"]).tap()
        picture("1 Alerts")
        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
        let alert = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Test alarm'")).firstMatch
        XCTAssertTrue(alert.waitForExistence(timeout: 25))
        picture("2 Lock screen")
    }
}
