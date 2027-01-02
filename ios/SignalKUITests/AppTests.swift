import Network
import XCTest

/// A server the tests change, and put back in `addTeardownBlock`. Nothing here needs the main actor. A failed check never
/// gives that back, so a test whose cleanup waits for it never ends.
private struct Boat: Sendable {
    let address: String

    /// Asks it as its admin.
    @discardableResult nonisolated(nonsending) func admin(_ method: String, _ path: String, _ body: Any? = nil) async throws -> Any {
        let login = try await ask("POST", "/signalk/v1/auth/login", ["username": "admin", "password": "admin"]) as? [String: Any]
        return try await ask(method, path, body, token: login?["token"] as? String)
    }

    private nonisolated(nonsending) func ask(_ method: String, _ path: String, _ body: Any?, token: String? = nil) async throws -> Any {
        var request = URLRequest(url: URL(string: address + path)!)
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        request.httpBody = try body.map { try JSONSerialization.data(withJSONObject: $0) }
        let (data, answer) = try await URLSession.shared.data(for: request)
        let status = (answer as? HTTPURLResponse)?.statusCode ?? 0
        if status != 200 { throw NSError(domain: "\(method) \(path)", code: status) }
        // Some answers are only words.
        return (try? JSONSerialization.jsonObject(with: data, options: .fragmentsAllowed)) ?? String(decoding: data, as: UTF8.self)
    }

    /// Has a device ask for access and its admin approve it, and gives the ID the server knows it by.
    nonisolated(nonsending) func letIn(_ device: String) async throws -> String {
        let id = UUID().uuidString.lowercased()
        var request = URLRequest(url: URL(string: address + "/signalk/v1/access/requests")!)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["clientId": id, "description": device])
        _ = try await URLSession.shared.data(for: request)
        try await admin("PUT", "/skServer/security/access/requests/\(id)/approved", ["permissions": "readonly", "expiration": "NEVER"])
        return id
    }

    /// Requests for access that wait for an answer.
    nonisolated(nonsending) func requests(from device: String) async throws -> [String] {
        let answer = try await admin("GET", "/skServer/security/access/requests")
        return try XCTUnwrap(answer as? [[String: Any]])
            // Someone else can ask while the test runs, and only this device's own are the test's to answer.
            .filter { ($0["accessDescription"] as? String)?.hasPrefix(device + " ") == true }
            .compactMap { $0["accessIdentifier"] as? String }
    }

    nonisolated(nonsending) func denyRequests(from device: String, except others: Set<String>) async throws {
        for id in try await requests(from: device) where !others.contains(id) {
            try await admin("PUT", "/skServer/security/access/requests/\(id)/denied", ["expiration": "1y", "permissions": "readwrite"])
        }
    }

    nonisolated(nonsending) func raise(_ path: String, _ state: String, _ message: String) async throws {
        try await report(["notifications.\(path)": ["state": state, "method": ["visual", "sound"], "message": message]])
    }

    nonisolated(nonsending) func report(_ values: [String: Any], meta: [String: Any] = [:]) async throws {
        var login = URLRequest(url: URL(string: address + "/signalk/v1/auth/login")!)
        login.httpMethod = "POST"
        login.setValue("application/json", forHTTPHeaderField: "Content-Type")
        login.httpBody = try JSONSerialization.data(withJSONObject: ["username": "admin", "password": "admin"])
        let answer = try JSONSerialization.jsonObject(with: await URLSession.shared.data(for: login).0) as? [String: Any]
        var stream = URLRequest(url: URL(string: address.replacingOccurrences(of: "http", with: "ws") + "/signalk/v1/stream?subscribe=none")!)
        stream.setValue("Bearer \(answer?["token"] as? String ?? "")", forHTTPHeaderField: "Authorization")
        let socket = URLSession.shared.webSocketTask(with: stream)
        socket.resume()
        _ = try await socket.receive()
        func pairs(_ fields: [String: Any]) -> [[String: Any]] { fields.map { ["path": $0.key, "value": $0.value] } }
        let delta: [String: Any] = ["updates": [["meta": pairs(meta)], ["values": pairs(values)]]]
        try await socket.send(.string(String(decoding: JSONSerialization.data(withJSONObject: delta), as: UTF8.self)))
        try await Task.sleep(for: .seconds(1))
        socket.cancel()
    }
}

/// Drives the app against two real servers, such as those `npm run server` starts. Pass where they are, and whose they
/// are, in SIGNALK_TEST_SERVERS: `http://localhost:3710,http://localhost:3720`.
final class AppTests: XCTestCase {
    private var servers: [String] = []
    private var app: XCUIApplication!
    @MainActor private var springboard: XCUIApplication { XCUIApplication(bundleIdentifier: "com.apple.springboard") }
    /// How many times longer to wait than on a fast Mac.
    private let patience = max(1, Double(ProcessInfo.processInfo.environment["SIGNALK_TEST_PATIENCE"] ?? "") ?? 1)
    /// Whether someone will look at the pictures. Then the tests give each screen time to settle, and go through it in every look.
    private let isForPictures = ProcessInfo.processInfo.environment["SIGNALK_TEST_PICTURES"] == "1"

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

    /// Takes a picture, once whatever takes this many seconds to load or move has done so.
    @MainActor private func picture(_ name: String, after seconds: Double = 0) {
        if isForPictures { Thread.sleep(forTimeInterval: seconds * patience) }
        let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        picture.name = name
        picture.lifetime = .keepAlways
        add(picture)
    }

    /// Looks before it waits, because XCTest's own waits sleep for a second before their first look.
    @MainActor private func appears(_ element: XCUIElement, within seconds: Double) -> Bool {
        element.exists || element.waitForExistence(timeout: seconds * patience)
    }

    /// Waits for whichever comes first.
    @MainActor private func wait(within seconds: Double, until isDone: () -> Bool) -> Bool {
        let end = Date(timeIntervalSinceNow: seconds * patience)
        while !isDone() {
            guard Date() < end else { return false }
            RunLoop.current.run(until: Date(timeIntervalSinceNow: 0.25))
        }
        return true
    }

    @MainActor @discardableResult private func see(_ element: XCUIElement, _ line: UInt = #line) -> XCUIElement {
        XCTAssertTrue(appears(element, within: 15), "Never saw \(element)", line: line)
        return element
    }

    /// From the first page of a new install, or the list of boats nearby.
    @MainActor private func openAddress() {
        let find = app.buttons["Find my boat"]
        let enter = app.buttons["Enter an address"]
        XCTAssertTrue(wait(within: 15) { find.exists || enter.exists }, "Nowhere to add a boat")
        if find.exists { find.tap() }
        see(enter).tap()
        see(app.textFields["Address"])
    }

    @MainActor private func connect(to address: String) {
        if !app.textFields["Address"].exists { openAddress() }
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

    /// The boat behind a sheet has this button too, and the sheet's own can't be touched until it has arrived.
    @MainActor private func signInOnTop() {
        let buttons = app.buttons.matching(identifier: "Sign in with a password")
        var button: XCUIElement?
        _ = wait(within: 15) {
            button = buttons.allElementsBoundByIndex.first(where: \.isHittable)
            return button != nil
        }
        XCTAssertNotNil(button, "No way to sign in")
        button?.tap()
    }

    /// The system offers to keep the password, over whatever comes next. It ignores a touch while it is still arriving.
    @MainActor private func declineToSave() {
        let button = app.buttons["Not Now"]
        guard appears(button, within: 6) else { return }
        for _ in 0..<5 where button.exists {
            button.tap()
            _ = button.waitForNonExistence(timeout: 2)
        }
    }

    /// The first button whose label starts this way. A row reads out its title and second line as one.
    @MainActor private func labeled(_ start: String) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", start)).firstMatch
    }

    @MainActor private func goBack() { app.navigationBars.buttons.matching(NSPredicate(format: "label IN {'Back', 'BackButton'} OR identifier == 'BackButton'")).firstMatch.tap() }

    @MainActor private func reload() {
        see(app.navigationBars.buttons["More"]).tap()
        see(app.buttons["Reload"]).tap()
    }

    /// A place is a button in the bar, and a row in an iPad's sidebar.
    @MainActor private func go(to place: String) {
        let tab = app.buttons[place].firstMatch, row = app.cells[place].firstMatch
        XCTAssertTrue(wait(within: 15) { tab.exists || row.exists }, "Never saw \(place)")
        (row.exists ? row : tab).tap()
    }

    /// Goes there from an open web app, which has no tabs.
    @MainActor private func leaveApp(to place: String) {
        see(app.navigationBars.buttons["More"]).tap()
        see(labeled(place)).tap()
    }

    /// Opens the boat's page from Settings, whose first row it is.
    @MainActor private func openBoat() { see(app.collectionViews.buttons.firstMatch).tap() }

    @MainActor private func turnOnAlerts() {
        see(app.buttons["Alerts"]).tap()
        see(app.switches.firstMatch).switches.firstMatch.tap()
        let allow = springboard.buttons["Allow"]
        let test = see(app.buttons["Send a test"])
        // The system asks only once for each install, and ignores a touch while its question is still arriving.
        let isOn = wait(within: 20) {
            if allow.exists {
                allow.tap()
                _ = allow.waitForNonExistence(timeout: 2)
            }
            return test.isEnabled
        }
        XCTAssertTrue(isOn, "Alerts are not on")
    }

    @MainActor func testFirstBoatFromAddressToLiveValue() async throws {
        launch(["noBackgroundTime": "YES"])
        see(app.buttons["Find my boat"])
        picture("1 Find your boat", after: 1)
        openAddress()
        picture("1a Enter an address", after: 1)
        connect(to: "my boat")
        see(app.staticTexts["That doesn’t look like an address."])
        picture("1b Not an address")
        app.textFields["Address"].tap()
        app.textFields["Address"].typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 10))
        connect(to: servers[0])
        see(app.buttons["Sign in with a password"]).tap()
        picture("2 Sign in")
        signIn(password: "wrong")
        see(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'Invalid'")).firstMatch)
        picture("2b Wrong password")
        app.secureTextFields["Password"].tap()
        app.secureTextFields["Password"].typeText("admin\n")
        declineToSave()

        see(app.staticTexts["Freeboard-SK"])
        see(app.navigationBars["Aurora"])
        picture("3 Home")
        // An iPad shows a button until someone searches.
        if app.searchFields.firstMatch.exists { app.searchFields.firstMatch.tap() } else { app.navigationBars.buttons["Search"].firstMatch.tap() }
        see(app.searchFields.firstMatch)
        app.searchFields.firstMatch.typeText("panel")
        see(app.staticTexts["Instrument Panel"])
        XCTAssertTrue(wait(within: 15) { !app.staticTexts["KIP"].exists }, "The search left it in")
        picture("3b Search")
        let close = app.buttons.matching(NSPredicate(format: "label IN {'Close', 'Cancel', 'close'}")).firstMatch
        // Where there is none, an empty search lists every app.
        if close.exists { close.tap() } else { app.searchFields.firstMatch.buttons.firstMatch.tap() }
        // Seen first, so that they can't pass for gone while the search closes.
        let tab = app.buttons["Data"].firstMatch
        XCTAssertTrue(tab.wait(for: \.isHittable, toEqual: true, timeout: 15 * patience), "The tabs never came back")
        see(app.staticTexts["Freeboard-SK"]).tap()
        see(app.webViews.firstMatch)
        XCTAssertTrue(tab.wait(for: \.isHittable, toEqual: false, timeout: 15 * patience), "The tabs are still there")
        picture("4 Web app", after: 6)
        app.navigationBars.buttons["More"].tap()
        see(app.buttons["Reload"])
        // The count of what waits can come while the menu is open, which draws its row again.
        for place in ["Data", "Notifications", "Settings"] {
            XCTAssertTrue(labeled(place).wait(for: \.isHittable, toEqual: true, timeout: 5 * patience), "\(place) isn’t in its menu")
        }
        XCTAssertFalse(app.buttons["Standard admin UI"].exists, "An app has the menu of Settings")
        picture("4a Its menu", after: 1)
        app.buttons["Reload"].tap()
        // It is still open after looking at something else.
        leaveApp(to: "Data")
        see(app.navigationBars["Data"])
        go(to: "Home")
        see(app.navigationBars["Freeboard-SK"])
        goBack()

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
        picture("8 Notifications", after: 1)
        go(to: "Settings")
        see(app.navigationBars["Settings"])
        for tab in ["Home", "Data", "Notifications", "Settings"] { XCTAssertTrue(app.buttons[tab].firstMatch.exists, "\(tab) has no tab") }
        picture("9 Settings", after: 1)
        openBoat()
        see(app.staticTexts["Signed in as admin"])
        picture("9a The boat", after: 1)
        // Only an admin sees either page, so it has the sign-in. A checkout that hasn't been built has no web UI to show.
        let (_, answer) = try await URLSession.shared.data(from: URL(string: servers[0] + "/ui/")!)
        let hasWebUI = (answer as? HTTPURLResponse)?.statusCode == 200
        if hasWebUI {
            app.swipeUp()
            see(app.buttons["Restart Signal K"])
            picture("9b More of it", after: 1)
            app.swipeDown()
        }
        see(app.buttons[hasWebUI ? "GPS antennas" : "Standard admin UI"].firstMatch).tap()
        see(app.webViews.staticTexts[hasWebUI ? "GPS antennas" : "Connections activity"].firstMatch)
        picture("9c A page of its settings", after: 1)
        if hasWebUI {
            XCTAssertFalse(app.webViews.links["Notifications"].exists, "The web UI has its own menu under it")
            XCTAssertFalse(app.webViews.buttons["Back"].exists, "There are two ways back")
            app.navigationBars.buttons["More"].tap()
            see(app.buttons["Help"])
            picture("9d Its menu", after: 1)
            app.buttons["Standard admin UI"].tap()
            see(app.navigationBars["Standard admin UI"])
            goBack()
            goBack()
            // What isn't saved yet isn't lost by going back.
            // It is further down than fits, and a list only has the rows near what shows.
            app.swipeUp()
            see(app.buttons["Security"].firstMatch).tap()
            let field = see(app.webViews.textFields.matching(NSPredicate(format: "label BEGINSWITH 'Allowed websites'")).firstMatch)
            let before = field.value as? String
            field.tap()
            field.typeText("3")
            picture("9e Unsaved", after: 1)
            app.navigationBars.buttons["Back"].tap()
            see(app.alerts.buttons["Keep editing"]).tap()
            XCTAssertTrue(app.alerts.firstMatch.waitForNonExistence(timeout: 5 * patience) && field.exists, "It left all the same")
            // An alarm takes the question away, and leaves the page as it is.
            app.navigationBars.buttons["Back"].tap()
            see(app.alerts.buttons["Keep editing"])
            try await raise("mob", "emergency", "")
            XCTAssertTrue(app.alerts.firstMatch.waitForNonExistence(timeout: 10 * patience), "The question covers the alarm")
            see(labeled("Aurora: Man overboard"))
            try await raise("mob", "normal", "")
            // The web UI covers its own page during an emergency.
            XCTAssertTrue(appears(field, within: 10), "The alarm took the page away")
            // Neither another tab nor a boat that is looked for anew takes it away.
            // The keyboard comes back with the page, over the tabs.
            if appears(app.buttons["Done"], within: 3) { app.buttons["Done"].tap() }
            XCTAssertTrue(app.keyboards.firstMatch.waitForNonExistence(timeout: 5 * patience), "The keyboard stays")
            go(to: "Data")
            XCUIDevice.shared.press(.home)
            try await Task.sleep(for: .seconds(2))
            app.activate()
            see(app.navigationBars["Speed over ground"])
            try await Task.sleep(for: .seconds(4))
            go(to: "Settings")
            XCTAssertTrue(appears(field, within: 5) && field.value as? String != before, "What wasn’t saved is gone")
            picture("9f Still there", after: 1)
            app.navigationBars.buttons["Back"].tap()
            see(app.alerts.buttons["Leave"]).tap()
            see(app.navigationBars["Aurora"])
            app.swipeDown()
        } else {
            goBack()
        }
        see(app.staticTexts["Signed in as admin"])
        goBack()
        see(app.links["Privacy policy"].firstMatch).tap()
        XCTAssertTrue(XCUIApplication(bundleIdentifier: "com.apple.mobilesafari").wait(for: .runningForeground, timeout: 15 * patience), "The privacy policy didn’t open")
        app.activate()
        // The tabs move while the app slides back in, and a tap then lands on the wrong one.
        try await Task.sleep(for: .seconds(1))

        go(to: "Home")
        see(app.staticTexts["Freeboard-SK"]).tap()
        see(app.webViews.firstMatch)
        app.navigationBars.buttons.firstMatch.tap()
        go(to: "Settings")
        openBoat()
        see(app.buttons["Sign out"]).tap()
        see(app.alerts.buttons["Sign out"]).tap()
        go(to: "Home")
        see(app.buttons["Sign in with a password"])
        XCTAssertFalse(app.webViews.firstMatch.exists)
        picture("10 Signed out", after: 1)
    }

    /// A boat that answers after someone went back isn't added.
    @MainActor func testGoingBackWhileConnecting() async throws {
        let way = try await Way(to: servers[1])
        way.isOpen = false
        launch()
        connect(to: way.address)
        try await Task.sleep(for: .seconds(1))
        goBack()
        see(app.buttons["Enter an address"])
        way.answerLate()
        XCTAssertFalse(app.buttons["Request access"].waitForExistence(timeout: 4), "It was added")
    }

    /// A boat that shows nothing to strangers: ask, wait, be turned down, and be let in.
    @MainActor func testRequestingAccessToALockedBoat() async throws {
        try await letAnyoneRead(false)
        try await noteRequests()
        launch()
        see(app.buttons["Try the demo"])
        connect(to: servers[1])
        // A locked boat keeps its name to itself, so this is the address.
        see(app.staticTexts["Connect to localhost"])
        see(app.buttons["Sign in with a password"])
        XCTAssertFalse(app.buttons["Continue without signing in"].exists)
        picture("1 A locked boat", after: 1)
        app.buttons["Request access"].tap()
        see(app.staticTexts["Waiting for approval"])
        XCTAssertFalse(app.buttons["Continue while you wait"].exists)
        picture("2 Waiting", after: 1)
        try await answerRequest("denied")
        see(app.staticTexts["An admin denied the request."])
        picture("3 Denied", after: 1)
        // Going back takes the request back, and once more forgets the boat.
        app.buttons["Request access"].tap()
        see(app.staticTexts["Waiting for approval"])
        goBack()
        see(app.buttons["Sign in with a password"])
        XCTAssertFalse(app.staticTexts["Waiting for approval"].exists)
        goBack()
        see(app.buttons["Connect"])
        app.terminate()
        launch(isFresh: false)
        see(app.buttons["Enter an address"])
        XCTAssertFalse(app.staticTexts["Connect to localhost"].exists, "The boat was kept")
        try await denyRequests()
        connect(to: servers[1])
        see(app.buttons["Request access"]).tap()
        see(app.staticTexts["Waiting for approval"])
        try await answerRequest("approved")
        see(app.staticTexts["Freeboard-SK"])
        go(to: "Settings")
        see(app.staticTexts["Approved by an admin"])
    }

    /// A boat that anyone may look at: only look, then ask later and find the request in Notifications.
    @MainActor func testLookingAtAnOpenBoat() async throws {
        try await letAnyoneRead(true)
        try await noteRequests()
        launch()
        connect(to: servers[1])
        see(app.buttons["Request access"])
        picture("1 An open boat", after: 1)
        see(app.buttons["Continue without signing in"]).tap()
        see(app.staticTexts["Freeboard-SK"])
        app.terminate()
        launch(isFresh: false)
        go(to: "Settings")
        openBoat()
        // Only there once the boat has said who may look, and it would ask soon after.
        see(app.buttons["Sign in with a password"])
        // The boat's, which only someone signed in can change for themselves.
        see(app.staticTexts["Preferred units"])
        XCTAssertFalse(labeled("Preferred units").exists)
        XCTAssertFalse(app.staticTexts["Connect to Wren"].waitForExistence(timeout: 1 * patience), "Asked again")
        picture("2 The boat", after: 1)
        app.buttons["Request access"].tap()
        see(app.buttons["Continue while you wait"]).tap()
        go(to: "Notifications")
        let row = see(labeled("Waiting for approval"))
        picture("3 In Notifications", after: 1)
        // Looking at it leaves it as it is.
        row.tap()
        see(app.buttons["Cancel request"])
        app.buttons["Close"].tap()
        see(row)
        try await answerRequest("denied")
        see(labeled("An admin denied the request")).tap()
        see(app.buttons["Close"]).tap()
        see(app.staticTexts["Nothing needs your attention"])
        go(to: "Settings")
        see(app.buttons["Request access"]).tap()
        see(app.staticTexts["Waiting for approval"])
        goBack()
        see(app.buttons["Request access"])
        app.buttons["Close"].tap()
        XCTAssertTrue(row.waitForNonExistence(timeout: 5 * patience), "The request is still there")
    }

    /// What Signal K itself needs, and dismissing a problem with it from its page and with a swipe.
    @MainActor func testWhatSignalKNeeds() async throws {
        let dismissals = "/signalk/v1/applicationData/global/signalk-ui-failing-addons/1.0.0"
        let names = ["app-test-sun", "app-test-weather"]
        let boat = Boat(address: servers[1])
        @Sendable func forget() async throws {
            let patch = names.flatMap { name in [["op": "add", "path": "/cantRun \(name)", "value": [String: String]()], ["op": "remove", "path": "/cantRun \(name)"]] as [[String: Any]] }
            try await boat.admin("POST", dismissals, patch)
        }
        try await forget()
        addTeardownBlock { try await forget() }
        let way = try await Way(to: servers[1])
        way.pages["/skServer/plugins"] = (
            "application/json",
            "[" + zip(names, ["Sun", "Weather Forecast"]).map { #"{"id":"\#($0)","packageName":"\#($0)","name":"\#($1)","version":"1.0.0","type":"wasm","state":"disabled","data":{}}"# }.joined(separator: ",") + "]"
        )
        way.pages["/skServer/appstore/available/"] = (
            "application/json", #"{"available":[],"installed":[],"updates":[],"installing":[{"name":"wind","displayName":"Wind"}]}"#
        )
        launch()
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        go(to: "Notifications")
        see(labeled("Restart Signal K to finish")).tap()
        see(app.alerts["Restart Signal K?"]).buttons["Cancel"].tap()
        let weather = see(labeled("Weather Forecast can’t run"))
        picture("1 Notices", after: 1)
        weather.tap()
        see(app.buttons["Plugins"])
        picture("2 Its page", after: 1)
        // "run" would stand alone if the first line took all the room there is.
        let title = see(app.staticTexts["Weather Forecast can’t run"].firstMatch)
        XCTAssertLessThan(title.frame.width, 320)
        see(app.buttons["Dismiss"]).tap()
        let sun = see(labeled("Sun can’t run"))
        XCTAssertTrue(weather.waitForNonExistence(timeout: 15 * patience))
        sun.swipeLeft()
        see(app.buttons["Dismiss"]).tap()
        XCTAssertTrue(sun.waitForNonExistence(timeout: 15 * patience))
        see(labeled("Restart Signal K to finish"))
    }

    @MainActor func testChoosingUnits() async throws {
        let (own, boat) = ("/signalk/v1/applicationData/user/unitpreferences/1.0.0", "/signalk/v1/unitpreferences/config")
        let answers = (try await admin("GET", own) as? [String: Any], try await admin("GET", boat) as? [String: Any])
        nonisolated(unsafe) let (ownBefore, boatBefore) = (try XCTUnwrap(answers.0), try XCTUnwrap(answers.1))
        let server = Boat(address: servers[1])
        addTeardownBlock {
            try await server.admin("POST", own, ownBefore)
            try await server.admin("PUT", boat, boatBefore)
        }
        try await admin("POST", own, [:])
        try await admin("PUT", boat, boatBefore.merging(["activePreset": "nautical-metric"]) { $1 })
        let way = try await Way(to: servers[1])
        launch()
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        go(to: "Settings")
        // A row's words can be its own or belong to the button it is.
        func says(_ words: String) -> XCUIElement {
            let kinds = [XCUIElement.ElementType.button, .staticText].map(\.rawValue)
            return app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ AND elementType IN %@", words, kinds)).firstMatch
        }
        openBoat()
        see(says("Nautical (Metric)"))
        picture("1 The boat", after: 1)
        // Opened as the boat goes, it fills in when the boat is back.
        way.isOpen = false
        says("Preferred units").tap()
        see(says("Metric System"))
        way.isOpen = true
        see(says("km/h · m · °C · mbar"))
        picture("2 Units")
        says("Metric System").tap()
        let manage = see(app.buttons["Manage units…"])
        picture("3 Chosen", after: 1)
        // An admin sets the default where the boat's presets are.
        manage.tap()
        see(labeled("Default")).tap()
        see(app.buttons["Metric System"]).tap()
        see(says("Presets"))
        picture("4 The boat's presets", after: 1)
        for _ in 0..<Int(15 * patience) {
            if (try await admin("GET", boat) as? [String: Any])?["activePreset"] as? String == "metric" { break }
            try await Task.sleep(for: .seconds(1))
        }
        let now = try await admin("GET", boat) as? [String: Any]
        XCTAssertEqual(now?["activePreset"] as? String, "metric")
        goBack()
        way.isOpen = false
        says("Imperial (UK)").tap()
        see(says("Couldn’t change units. Can’t reach the server."))
        picture("5 Not saved", after: 1)
        goBack()
        see(says("Metric System"))
    }

    /// Boat and Data timeouts are drawn from their files, and save to the boat.
    @MainActor func testSavingSettingsFromAForm() async throws {
        let answer = try await admin("GET", "/skServer/vessel") as? [String: Any]
        nonisolated(unsafe) let vessel = try XCTUnwrap(answer)
        let server = Boat(address: servers[1])
        addTeardownBlock { try await server.admin("PUT", "/skServer/vessel", vessel) }
        func says(_ words: String) -> XCUIElement {
            let kinds = [XCUIElement.ElementType.button, .staticText].map(\.rawValue)
            return app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ AND elementType IN %@", words, kinds)).firstMatch
        }
        func open(as look: String) {
            launch(["appearance": look])
            connect(to: servers[1])
            see(app.buttons["Sign in with a password"]).tap()
            signIn(password: "admin")
            declineToSave()
            go(to: "Settings")
            openBoat()
        }
        open(as: "light")
        see(says("Boat")).tap()
        let save = see(app.navigationBars["Boat"].buttons["Save"])
        XCTAssertFalse(save.isEnabled, "Nothing has changed yet")
        see(says("Hull"))
        picture("1 Boat", after: 1)

        let callsign = see(app.textFields["Call sign"])
        callsign.tap()
        callsign.typeText("WDX1")
        XCTAssertTrue(save.isEnabled)
        see(app.navigationBars["Boat"].buttons["Cancel"]).tap()
        see(app.buttons["Keep editing"])
        picture("2 Leaving")
        app.buttons["Keep editing"].tap()

        // A new one would make the boat another one to the app.
        XCTAssertFalse(see(app.textFields["MMSI"]).isEnabled)
        app.swipeUp()
        let length = see(app.textFields["Length overall (m)"])
        // An empty field gives its placeholder as what it holds.
        let had = (length.value as? String).flatMap { $0 == length.placeholderValue ? nil : $0 } ?? ""
        length.tap()
        length.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: had.count) + "0")
        save.tap()
        see(says("Must be > 0"))
        picture("3 Wrong")
        length.typeText(XCUIKeyboardKey.delete.rawValue + had)
        save.tap()
        XCTAssertTrue(wait(within: 15) { !save.isEnabled }, "It never saved")
        let now = try await admin("GET", "/skServer/vessel") as? [String: Any]
        XCTAssertEqual(now?["callsignVhf"] as? String, (vessel["callsignVhf"] as? String ?? "") + "WDX1")
        XCTAssertEqual(now?["name"] as? String, vessel["name"] as? String)
        goBack()

        app.swipeUp()
        see(says("Data timeouts")).tap()
        let seconds = see(app.textFields["Timeout (seconds)"])
        picture("4 Data timeouts", after: 1)
        seconds.tap()
        seconds.typeText("99999")
        app.navigationBars["Data timeouts"].buttons["Save"].tap()
        see(says("Must be <= 86400"))
        picture("5 Too long")

        guard isForPictures else { return }
        for look in ["dark", "night"] {
            open(as: look)
            see(says("Boat")).tap()
            see(says("Hull"))
            picture("6 Boat, \(look)", after: 1)
            goBack()
            app.swipeUp()
            see(says("Data timeouts")).tap()
            see(app.textFields["Timeout (seconds)"])
            picture("7 Data timeouts, \(look)", after: 1)
        }
    }

    /// An admin changes how data logs are kept, and saves one of the files through the system's screen. The servers CI starts
    /// have no data logs, so there it sees that there are none.
    @MainActor func testDataLogs() async throws {
        let server = Boat(address: servers[1])
        let answer = try await admin("GET", "/skServer/settings") as? [String: Any]
        let before = try XCTUnwrap(answer)
        let allowed = (before["options"] as? [String: Any])?["enablePluginLogging"] as? Bool ?? false
        addTeardownBlock { try await server.admin("PUT", "/skServer/settings", ["options": ["enablePluginLogging": allowed]]) }
        let files = (try await admin("GET", "/skServer/logfiles/") as? [String] ?? []).sorted(by: >)
        func says(_ words: String) -> XCUIElement {
            let kinds = [XCUIElement.ElementType.button, .staticText].map(\.rawValue)
            return app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ AND elementType IN %@", words, kinds)).firstMatch
        }
        func open(as look: String, isFresh: Bool) {
            launch(["appearance": look], isFresh: isFresh)
            if isFresh {
                connect(to: servers[1])
                see(app.buttons["Sign in with a password"]).tap()
                signIn()
                declineToSave()
            }
            go(to: "Settings")
            openBoat()
            let row = app.buttons["Data logs"]
            for _ in 0..<15 where !row.isHittable { app.swipeUp() }
            see(row).tap()
            see(app.navigationBars["Data logs"])
            see(says("Files"))
        }

        open(as: "light", isFresh: true)
        let allow = see(app.switches.matching(NSPredicate(format: "label BEGINSWITH 'Allow plugins to keep data logs'")).firstMatch)
        XCTAssertEqual(allow.value as? String, allowed ? "1" : "0")
        if let newest = files.first {
            see(app.buttons["Download \(newest)"])
            XCTAssertTrue(app.buttons["Download all"].exists)
            picture("1 Data logs", after: 1)
            app.buttons["Download \(newest)"].tap()
            // The system's screen for where a file goes, under the file's own name.
            see(app.buttons["DOCPicker.actionButton"])
            // It shows the name without what kind of file it is.
            let offered = app.textFields["DOCPicker.filenameTextField"].value as? String ?? ""
            XCTAssertTrue(!offered.isEmpty && newest.hasPrefix(offered), "It offers \(offered)")
            picture("2 Saving a file", after: 1)
            app.buttons["DOCPicker.actionButton"].tap()
            // One of that name is there from an earlier run.
            if appears(app.buttons["Replace"], within: 3) { app.buttons["Replace"].tap() }
            XCTAssertTrue(app.buttons["DOCPicker.actionButton"].waitForNonExistence(timeout: 5 * patience), "It never saved the file")
            XCTAssertFalse(appears(app.alerts.firstMatch, within: 2), "Saving the file failed")
        } else {
            see(says("No data logs"))
            XCTAssertFalse(app.buttons["Download all"].exists)
            picture("1 No data logs", after: 1)
        }

        let save = app.navigationBars["Data logs"].buttons["Save"]
        XCTAssertFalse(save.isEnabled, "Nothing has changed yet")
        allow.switches.firstMatch.tap()
        save.tap()
        XCTAssertTrue(wait(within: 15) { !save.isEnabled }, "It never saved")
        let after = try await admin("GET", "/skServer/settings") as? [String: Any]
        XCTAssertEqual((after?["options"] as? [String: Any])?["enablePluginLogging"] as? Bool, !allowed)
        // The files are read again, since the folder may be another one.
        see(says(files.first ?? "No data logs"))

        for look in isForPictures ? ["dark", "night"] : [] {
            open(as: look, isFresh: false)
            see(says(files.first ?? "No data logs"))
            picture("Data logs, \(look)", after: 1)
        }
    }

    /// An admin sees how each connection is doing, disables and removes one, and names a device.
    @MainActor func testConnections() async throws {
        let list = "/skServer/providers", names = "/skServer/sourceAliases", id = "masthead"
        let before = try await admin("GET", names) as? [String: Any]
        nonisolated(unsafe) let kept = try XCTUnwrap(before)
        let boat = Boat(address: servers[1])
        addTeardownBlock {
            try await boat.admin("PUT", names, kept)
            if let left = try await boat.admin("GET", list) as? [[String: Any]], left.contains(where: { $0["id"] as? String == id }) {
                try await boat.admin("DELETE", "\(list)/\(id)")
            }
        }
        // Nothing sends to this one.
        try await admin("POST", list, ["id": id, "type": "NMEA0183", "enabled": true, "logging": false, "options": ["type": "udp", "port": "41999"]])
        func isEnabled() async throws -> Bool? {
            (try await admin("GET", list) as? [[String: Any]])?.first { $0["id"] as? String == id }?["enabled"] as? Bool
        }
        // The boat's page lists its settings only for a boat that has the web UI, which a checkout that hasn't been built lacks.
        let way = try await Way(to: servers[1])
        way.pages = ["/ui/": ("text/html", "<p>Settings</p>")]
        // For pictures in the look someone names.
        launch(ProcessInfo.processInfo.environment["SIGNALK_TEST_LOOK"].map { ["appearance": $0] } ?? [:])
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        declineToSave()
        go(to: "Settings")
        openBoat()
        let connections = labeled("Connections")
        see(app.staticTexts["Signed in as admin"])
        for _ in 0..<4 where !appears(connections, within: 2) || !connections.isHittable { app.swipeUp() }
        connections.tap()
        let row = see(labeled(id))
        XCTAssertTrue(wait(within: 15) { row.label.contains("No data coming in") }, row.label)
        picture("1 Connections", after: 1)

        row.tap()
        let toggle = see(app.switches["Enabled"].firstMatch)
        XCTAssertEqual(toggle.value as? String, "1")
        toggle.switches.firstMatch.tap()
        XCTAssertTrue(wait(within: 15) { self.app.staticTexts["Disabled"].exists }, "It doesn’t say so")
        let isOn = try await isEnabled()
        XCTAssertEqual(isOn, false)
        picture("2 Disabled", after: 1)
        goBack()
        XCTAssertTrue(wait(within: 15) { row.label.contains("Disabled") }, row.label)
        row.tap()
        see(app.buttons["Remove connection"]).tap()
        // At Night the app draws the question itself.
        see(app.staticTexts["Remove \(id)?"])
        picture("3 Before removing", after: 1)
        app.buttons["Remove"].tap()
        XCTAssertTrue(row.waitForNonExistence(timeout: 15 * patience))
        let after = try await isEnabled()
        XCTAssertNil(after)

        see(labeled("nmea0183-sample-data")).tap()
        let device = see(labeled("GPS"))
        picture("4 One connection", after: 1)
        device.tap()
        XCTAssertTrue(wait(within: 15) { self.labeled("Data, ").exists })
        picture("5 A device", after: 1)
        app.buttons["Rename"].tap()
        let name = see(app.textFields["Name"].firstMatch)
        name.tap()
        name.typeText("Bow GPS")
        picture("6 Naming it", after: 1)
        // It misses a touch while the keyboard is still raising the sheet.
        let save = app.navigationBars.buttons["Save"]
        for _ in 0..<5 where save.exists {
            save.tap()
            _ = save.waitForNonExistence(timeout: 5 * patience)
        }
        see(app.navigationBars["Bow GPS"])
        labeled("Data, ").tap()
        see(app.navigationBars["Data"])
        picture("7 What it sends", after: 1)
        app.collectionViews.buttons.firstMatch.tap()
        see(app.staticTexts["Raw data"])
    }

    /// An admin finds a plugin that comes with Signal K among the installed ones, and disables and enables it.
    @MainActor func testPlugins() async throws {
        let list = "/skServer/plugins", id = "sk-ais-status", name = "AIS Status Manager"
        func saved() async throws -> [String: Any]? {
            (try await admin("GET", list) as? [[String: Any]])?.first { $0["id"] as? String == id }?["data"] as? [String: Any]
        }
        let answer = try await saved()
        nonisolated(unsafe) let before = try XCTUnwrap(answer)
        XCTAssertEqual(before["enabled"] as? Bool, true)
        let boat = Boat(address: servers[1])
        addTeardownBlock { try await boat.admin("POST", "\(list)/\(id)/config", before) }
        // For pictures in the look someone names.
        launch(ProcessInfo.processInfo.environment["SIGNALK_TEST_LOOK"].map { ["appearance": $0] } ?? [:])
        connect(to: servers[1])
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        go(to: "Plugins")
        let row = see(labeled(name))
        see(app.staticTexts["Installed"])
        picture("1 Plugins", after: 2)

        see(app.buttons["Filter"]).tap()
        see(app.buttons["Disabled"]).tap()
        // One that comes with Signal K and that nobody enabled.
        XCTAssertTrue(wait(within: 15) { self.labeled("N2K AIS to NMEA0183").exists && !row.exists }, "It still shows the enabled ones")
        picture("2 Disabled ones", after: 1)
        app.buttons["Filter"].tap()
        see(app.buttons["With problems"]).tap()
        XCTAssertTrue(wait(within: 15) { !self.labeled("N2K AIS to NMEA0183").exists }, "It still shows one without a problem")
        // Signal K can blame a plugin for an error of its own, as when another test removes a UDP connection (see
        // docs/server-issues.md), so the test server may have one with a problem.
        if app.staticTexts["No problems"].waitForExistence(timeout: 5) {
            picture("3 No problems", after: 1)
            app.buttons["Show all"].tap()
        } else {
            app.buttons["Filter"].tap()
            see(app.buttons["All plugins"]).tap()
        }

        let search = see(app.searchFields["Search installed plugins"])
        search.tap()
        search.typeText("status ais")
        XCTAssertTrue(wait(within: 15) { row.exists && !self.labeled("App Dock").exists }, "It doesn’t find it")
        picture("4 Searching", after: 1)
        row.tap()
        let toggle = see(app.switches["\(name) enabled"].firstMatch)
        XCTAssertEqual(toggle.value as? String, "1")
        picture("5 One plugin", after: 2)
        toggle.switches.firstMatch.tap()
        XCTAssertTrue(wait(within: 15) { toggle.value as? String == "0" && toggle.isEnabled })
        var isOn = try await saved()?["enabled"] as? Bool
        XCTAssertEqual(isOn, false)
        goBack()
        XCTAssertTrue(wait(within: 15) { row.label.contains("Disabled") }, row.label)
        picture("6 Disabled", after: 1)
        row.tap()
        see(toggle).switches.firstMatch.tap()
        XCTAssertTrue(wait(within: 15) { toggle.value as? String == "1" && toggle.isEnabled })
        isOn = try await saved()?["enabled"] as? Bool
        XCTAssertEqual(isOn, true)
        let kept = try await saved()?["configuration"] as? [String: Any]
        XCTAssertEqual(kept?.count, (before["configuration"] as? [String: Any])?.count, "What was saved for it stays")
    }

    /// An admin changes a plugin's settings in the app's own form, and sets up one that never was, which enables it.
    @MainActor func testPluginSettings() async throws {
        let list = "/skServer/plugins", id = "sk-ais-status", fresh = "signalk-n2kais-to-nmea0183"
        func saved(_ id: String) async throws -> [String: Any]? {
            (try await admin("GET", list) as? [[String: Any]])?.first { $0["id"] as? String == id }?["data"] as? [String: Any]
        }
        func says(_ words: String) -> XCUIElement {
            let kinds = [XCUIElement.ElementType.button, .staticText].map(\.rawValue)
            return app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ AND elementType IN %@", words, kinds)).firstMatch
        }
        let answers = (try await saved(id), try await saved(fresh))
        nonisolated(unsafe) let before = (try XCTUnwrap(answers.0), try XCTUnwrap(answers.1))
        XCTAssertNil(before.1["configuration"], "It has been set up")
        let boat = Boat(address: servers[1])
        addTeardownBlock {
            try await boat.admin("POST", "\(list)/\(id)/config", before.0)
            try await boat.admin("POST", "\(list)/\(fresh)/config", before.1)
        }
        launch(ProcessInfo.processInfo.environment["SIGNALK_TEST_LOOK"].map { ["appearance": $0] } ?? [:])
        connect(to: servers[1])
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        go(to: "Plugins")
        // A row can be below the screen, and searching brings it up.
        func open(_ name: String, finding words: String) {
            let search = see(app.searchFields["Search installed plugins"])
            search.tap()
            search.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 12) + words)
            see(labeled(name)).tap()
        }
        open("AIS Status Manager", finding: "status")
        let margin = see(app.textFields["Confirmation max age margin"])
        XCTAssertEqual(margin.value as? String, "1.1", "The default the plugin gives")
        let save = app.navigationBars.buttons["Save"]
        XCTAssertFalse(save.exists, "Nothing has changed yet")
        picture("1 Settings", after: 1)
        // The number ends the field, and so does the cursor when a tap lands after it in a field that has the keyboard.
        margin.tap()
        margin.coordinate(withNormalizedOffset: CGVector(dx: 0.99, dy: 0.5)).tap()
        margin.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 3) + "0")
        see(save).tap()
        see(says("Must be >= 0.1"))
        picture("2 Wrong", after: 1)
        margin.typeText(XCUIKeyboardKey.delete.rawValue + "1.3")
        save.tap()
        XCTAssertTrue(wait(within: 15) { !save.exists }, "It never saved")
        var now = try await saved(id)
        XCTAssertEqual((now?["configuration"] as? [String: Any])?["confirmMaxAgeRatio"] as? Double, 1.3)
        XCTAssertEqual(now?["enabled"] as? Bool, true)
        goBack()

        // One that nobody set up shows its defaults, and saving them enables it.
        open("N2K AIS to NMEA0183", finding: "n2k")
        let toggle = see(app.switches["N2K AIS to NMEA0183 enabled"].firstMatch)
        XCTAssertEqual(toggle.value as? String, "0")
        XCTAssertEqual(see(app.textFields["NMEA 0183 Out Events"]).value as? String, "nmea0183out")
        picture("3 Not set up", after: 1)
        see(app.navigationBars.buttons["Save and enable"]).tap()
        XCTAssertTrue(wait(within: 15) { toggle.value as? String == "1" }, "It never enabled it")
        now = try await saved(fresh)
        XCTAssertEqual(now?["enabled"] as? Bool, true)
        XCTAssertEqual((now?["configuration"] as? [String: Any])?["events"] as? String, "nmea0183out")
        XCTAssertEqual((now?["configuration"] as? [String: Any])?["sendSelf"] as? Bool, false)
        XCTAssertFalse(app.navigationBars.buttons["Save and enable"].exists)
        picture("4 Enabled", after: 1)

        // What someone else saves while the form is being changed stays: only the setting changed here is sent.
        let events = see(app.textFields["NMEA 0183 Out Events"])
        // What is typed goes where the tap left the cursor, or takes the place of the word when the tap chose it.
        events.tap()
        events.typeText("2")
        let changed = try XCTUnwrap(events.value as? String)
        XCTAssertNotEqual(changed, "nmea0183out")
        try await admin("POST", "\(list)/\(fresh)/config", ["enabled": true, "configuration": ["events": "nmea0183out", "sendSelf": true]])
        // The app hears that the plugins changed and reads the list again, as it would from another admin's save.
        try await Task.sleep(for: .seconds(3))
        see(save).tap()
        XCTAssertTrue(wait(within: 15) { !save.exists }, "It never saved")
        now = try await saved(fresh)
        XCTAssertEqual((now?["configuration"] as? [String: Any])?["events"] as? String, changed)
        XCTAssertEqual((now?["configuration"] as? [String: Any])?["sendSelf"] as? Bool, true, "It undid what someone else saved")

        // One whose settings are a list opens the web's form.
        goBack()
        open("UDP NMEA0183 Sender", finding: "udp")
        see(app.switches["UDP NMEA0183 Sender enabled"].firstMatch)
        XCTAssertTrue(app.collectionViews.buttons["Settings"].exists, "Nothing leads to its settings")
        XCTAssertFalse(app.navigationBars.buttons["Save and enable"].exists)
        picture("5 Settings on the web", after: 1)
    }

    /// The server is answered for when it is asked to install, so that nothing a stranger published runs on this computer.
    @MainActor func testFindingAndInstallingAPlugin() async throws {
        let (package, name, ask) = ("signalk-anchoralarm-plugin", "Anchor Alarm", "POST /skServer/appstore/install-with-deps")
        let answer = try await admin("GET", "/skServer/appstore/available/") as? [String: Any]
        nonisolated(unsafe) var store = try XCTUnwrap(answer)
        func storeSaying(_ flags: [String: Any]) throws -> (String, String) {
            store["installing"] = [["name": package].merging(flags) { $1 }]
            return ("application/json", String(decoding: try JSONSerialization.data(withJSONObject: store), as: UTF8.self))
        }
        let way = try await Way(to: servers[1])
        // From the start, so that no connection to the server stays open for the request to go through.
        way.pages[ask] = ("application/json", #"{"queued": ["\#(package)"]}"#)
        way.pages["/skServer/appstore/installLog/\(package)"] = ("application/json", #"{"log": "added 1 package in 2s", "code": 0}"#)
        launch(ProcessInfo.processInfo.environment["SIGNALK_TEST_LOOK"].map { ["appearance": $0] } ?? [:])
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        go(to: "Plugins")
        see(app.buttons["Install a plugin"]).tap()
        see(app.navigationBars["Install a plugin"])
        see(app.staticTexts["Popular"])
        picture("1 Store", after: 2)

        // A category has its own search, which leads to a search of everything when it finds nothing.
        let category = "Anchoring and safety"
        // Large text puts it below the screen.
        func reach(_ element: XCUIElement) -> XCUIElement {
            for _ in 0..<4 where !element.waitForExistence(timeout: 2) { app.swipeUp() }
            return see(element)
        }
        reach(labeled(category)).tap()
        see(app.navigationBars[category])
        see(labeled(name))
        picture("2 Category", after: 2)
        var search = see(app.searchFields["Search \(category)"])
        search.tap()
        search.typeText("zzzz")
        see(app.staticTexts["Nothing in \(category) matches “zzzz”"])
        see(app.buttons["Search all plugins"]).tap()
        see(app.staticTexts["Nothing found for “zzzz”"])
        see(app.buttons["Show categories"]).tap()
        see(app.staticTexts["Popular"])

        // Spelled wrong, as someone types it.
        search = see(app.searchFields["Search all plugins"])
        search.tap()
        search.typeText("ancor alarm")
        // The server installs what the store's details say a plugin requires. Without them nothing is asked for.
        let details = "/skServer/appstore/plugin/\(package)"
        way.pages[details] = ("text/plain", "Bad Gateway")
        see(labeled(name)).tap()
        let install = see(app.buttons["Install"])
        reach(app.staticTexts["Details"])
        install.tap()
        see(app.staticTexts["Couldn’t install \(name)"])
        XCTAssertEqual(way.count(ask), 0)
        app.buttons["Close"].firstMatch.tap()
        way.pages[details] = nil
        picture("3 Plugin", after: 2)

        way.pages["/skServer/appstore/available/"] = try storeSaying(["isInstalling": true])
        install.tap()
        see(app.buttons["Installing…"])
        XCTAssertEqual(way.count(ask), 1)
        picture("4 Installing")

        way.pages["/skServer/appstore/available/"] = try storeSaying([:])
        XCTAssertTrue(appears(app.staticTexts["Installed. Restart Signal K to start using it."], within: 30))
        XCTAssertFalse(app.buttons["Install"].exists)
        // What npm said is there for someone who wants it.
        see(app.buttons["Details"]).tap()
        see(app.staticTexts["npm finished with code 0"])
        reach(app.staticTexts["added 1 package in 2s"])
        picture("5 Installed")
        reach(labeled("Restart Signal K to finish")).tap()
        // An alert, or at Night a sheet of the app's own.
        see(app.staticTexts["Restart Signal K?"])
        app.buttons["Cancel"].firstMatch.tap()
        XCTAssertEqual(way.count(ask), 1)
    }

    /// An admin sees what has an update, updates one, looks at its versions and uninstalls it. The server and npm are
    /// answered for, so that nothing is installed or removed.
    @MainActor func testUpdatingAndUninstallingAPlugin() async throws {
        let (package, name) = ("signalk-test-sun", "Sun")
        let (ask, remove, available) = ("POST /skServer/appstore/install-with-deps", "POST /skServer/appstore/remove/\(package)", "/skServer/appstore/available/")
        let answer = try await admin("GET", available) as? [String: Any]
        nonisolated(unsafe) var store = try XCTUnwrap(answer)
        store["installed"] = [["name": package, "version": "1.2.0", "installedVersion": "1.0.0"]]
        store["available"] = [
            ["name": package, "version": "1.2.0", "description": "Sunrise and sunset", "isPlugin": true],
            ["name": "signalk-test-moon", "version": "1.0.0", "description": "Moonrise and moonset", "isPlugin": true],
        ]
        // Signal K lists one that is changing among what it installs, and no longer among its updates.
        func storeSaying(_ flags: [String: Any]?) throws -> (String, String) {
            store["installing"] = flags.map { [["name": package].merging($0) { $1 }] } ?? []
            store["updates"] = flags == nil ? [["name": package, "version": "1.2.0"]] : []
            return ("application/json", String(decoding: try JSONSerialization.data(withJSONObject: store), as: UTF8.self))
        }
        let way = try await Way(to: servers[1])
        way.pages["/skServer/plugins"] = (
            "application/json",
            #"[{"id":"sun","packageName":"\#(package)","name":"\#(name)","version":"1.0.0","bundled":false,"data":{"enabled":false},"schema":{"properties":{}}}]"#
        )
        way.pages[available] = try storeSaying(nil)
        way.pages[ask] = ("application/json", #"{"queued": ["\#(package)"]}"#)
        way.pages[remove] = ("application/json", #""Removing \#(package)...""#)
        way.pages["/skServer/appstore/plugin/\(package)"] = ("application/json", #"{"name": "\#(package)", "version": "1.2.0", "requires": ["signalk-test-moon"]}"#)
        way.pages["/skServer/appstore/datasize/\(package)"] = ("application/json", #"{"totalBytes": 12345, "fileCount": 2, "hasData": true}"#)
        way.pages["/skServer/appstore/installLog/\(package)"] = ("application/json", #"{"log": "changed 1 package in 2s", "code": 0}"#)
        way.pages["/npm/\(package)"] = (
            "application/json", #"{"versions": {"0.9.0": {}, "1.0.0": {}, "1.1.0": {}, "1.2.0": {}, "2.0.0-beta.1": {}}, "dist-tags": {"latest": "1.2.0", "beta": "2.0.0-beta.1"}}"#
        )
        var arguments = ["npmRegistry": "\(way.address)/npm"]
        if let look = ProcessInfo.processInfo.environment["SIGNALK_TEST_LOOK"] { arguments["appearance"] = look }
        launch(arguments)
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        // Large text puts it below the screen.
        func reach(_ element: XCUIElement) -> XCUIElement {
            for _ in 0..<4 where !element.waitForExistence(timeout: 2) { app.swipeUp() }
            return see(element)
        }

        // The notice about it leads to the app's own page, and back to the notices.
        go(to: "Notifications")
        reach(labeled("1 plugin has an update")).tap()
        see(app.navigationBars["Updates"])
        see(app.staticTexts["1 available"])
        goBack()
        see(labeled("1 plugin has an update"))
        go(to: "Plugins")

        // The versions there are, and the question about one that is older than what is installed. At large text the
        // plugin is below the screen, under the boat's web apps.
        let search = see(app.searchFields["Search installed plugins"])
        search.tap()
        search.typeText(name)
        see(labeled(name)).tap()
        see(app.buttons["Update"])
        picture("1 Plugin", after: 1)
        reach(app.buttons["Versions"]).tap()
        see(app.navigationBars["Versions"])
        see(app.staticTexts["Newest"])
        see(app.staticTexts["Installed"])
        picture("2 Versions", after: 1)
        reach(app.buttons["Install 0.9.0"]).tap()
        see(app.staticTexts["Install \(name) 0.9.0?"])
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "This version is older than the one installed")).firstMatch.exists)
        app.buttons["Cancel"].firstMatch.tap()
        XCTAssertEqual(way.count(ask), 0)
        goBack()
        goBack()

        // What has an update, and updating it from there.
        see(labeled("1 update available")).tap()
        see(app.navigationBars["Updates"])
        see(app.staticTexts["1 available"])
        see(app.staticTexts["1.0.0 to 1.2.0"])
        XCTAssertTrue(app.buttons["Update all"].exists)
        picture("3 Updates", after: 1)
        // The new version needs a plugin that isn't installed, which the server installs with it.
        see(app.buttons["Update \(name)"]).tap()
        see(app.staticTexts["Update \(name)?"])
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label CONTAINS[c] %@", "moon")).firstMatch.exists)
        XCTAssertEqual(way.count(ask), 0)
        way.pages[available] = try storeSaying(["isInstalling": true, "pendingVersion": "1.2.0"])
        see(app.buttons["Update"].firstMatch).tap()
        see(app.staticTexts["Updating"])
        XCTAssertEqual(way.count(ask), 1)
        // One that failed can be tried again, for the version it was going to.
        way.pages[available] = try storeSaying(["installFailed": true, "pendingVersion": "1.2.0"])
        XCTAssertTrue(appears(app.staticTexts["Update failed"], within: 30))
        see(app.staticTexts["1 available"])
        way.pages[available] = try storeSaying(["isInstalling": true, "pendingVersion": "1.2.0"])
        see(app.buttons["Update \(name)"]).tap()
        see(app.buttons["Update"].firstMatch).tap()
        see(app.staticTexts["Updating"])
        XCTAssertEqual(way.count(ask), 2)
        way.pages[available] = try storeSaying([:])
        XCTAssertTrue(appears(app.staticTexts["Updated"], within: 30))
        see(app.staticTexts["Needs restart"])
        XCTAssertFalse(app.buttons["Update all"].exists)
        XCTAssertEqual(way.count(ask), 2)
        picture("4 Updated", after: 1)

        // Its own page says how it ended, and uninstalls it with or without what it saved.
        see(labeled(name)).tap()
        see(app.staticTexts["Updated. Restart Signal K to use the new version."])
        reach(app.buttons["Uninstall"]).tap()
        see(app.staticTexts["Its settings are kept, in case you install it again."])
        let data = see(app.switches.containing(NSPredicate(format: "label CONTAINS %@", "Also delete its settings and data")).firstMatch)
        data.switches.firstMatch.tap()
        see(app.staticTexts["Its settings and data are deleted for good."])
        picture("5 Uninstall", after: 1)
        way.pages[available] = try storeSaying(["isRemove": true, "isRemoving": true])
        app.buttons["Uninstall"].firstMatch.tap()
        XCTAssertTrue(appears(app.buttons["Uninstalling…"], within: 30))
        XCTAssertEqual(way.count(remove), 1)
        way.pages[available] = try storeSaying(["isRemove": true])
        XCTAssertTrue(appears(app.staticTexts["Uninstalled. Restart Signal K to finish."], within: 30))
        XCTAssertFalse(app.buttons["Uninstall"].exists)
        picture("6 Uninstalled", after: 1)
    }

    /// An admin reads what a plugin is and what the server logs about it, and changes what it records.
    @MainActor func testPluginAboutAndLog() async throws {
        let list = "/skServer/plugins", id = "set-system-time"
        func saved() async throws -> [String: Any]? {
            (try await admin("GET", list) as? [[String: Any]])?.first { $0["id"] as? String == id }?["data"] as? [String: Any]
        }
        let answer = try await saved()
        nonisolated(unsafe) let before = try XCTUnwrap(answer)
        let boat = Boat(address: servers[1])
        addTeardownBlock { try await boat.admin("POST", "\(list)/\(id)/config", before) }
        // What the store says about the plugin is the same whether or not the server reaches the store.
        let way = try await Way(to: servers[1])
        way.pages["/skServer/appstore/plugin/%40signalk/set-system-time"] = (
            "application/json",
            #"""
            {"name": "@signalk/set-system-time", "version": "1.0.0", "readme": "# Set System Time",
             "pluginCi": {"status": "ok", "commit_url": "https://example.com/c", "workflow_run_url": "https://example.com/r", "tested_at": "2026-01-02T00:00:00Z",
              "jobs": [{"platform": "linux-x64", "node": 24, "conclusion": "success"}, {"platform": "macos", "node": 24, "conclusion": "failure"}]}}
            """#
        )
        launch(ProcessInfo.processInfo.environment["SIGNALK_TEST_LOOK"].map { ["appearance": $0] } ?? [:])
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        go(to: "Plugins")
        let search = see(app.searchFields["Search installed plugins"])
        search.tap()
        search.typeText("system time")
        see(app.collectionViews.buttons.containing(NSPredicate(format: "label CONTAINS %@", "Set System Time")).firstMatch).tap()

        // About is the app's own page, with the facts the list of plugins has.
        see(app.collectionViews.buttons.containing(NSPredicate(format: "label CONTAINS %@", "About")).firstMatch).tap()
        see(app.staticTexts["Details"])
        XCTAssertTrue(see(app.staticTexts["Version"]).exists)
        picture("1 About", after: 2)
        // At large text sizes the end of the page is only there once it is on screen.
        let package = app.staticTexts["@signalk/set-system-time"]
        for _ in 0..<6 where !package.exists { app.swipeUp() }
        XCTAssertTrue(package.exists, "It doesn't name its package")
        let checks = app.collectionViews.buttons.containing(NSPredicate(format: "label CONTAINS %@", "Checks")).firstMatch
        for _ in 0..<3 where !checks.exists { app.swipeUp() }
        see(checks).tap()
        see(app.navigationBars["Checks"])
        see(app.staticTexts["The author’s tests"])
        XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "Node 24")).firstMatch.exists, "It doesn't show the author's test results")
        picture("2 Checks", after: 1)
        goBack()
        goBack()

        // The log is the app's own page too. The plugin is disabled, so what it records starts nothing.
        see(app.collectionViews.buttons["Log"]).tap()
        see(app.switches["Show the whole server log"]).switches.firstMatch.tap()
        // The server logs every request, the app's own among them.
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label CONTAINS %@", "GET /")).firstMatch.waitForExistence(timeout: 15), "No line of the log came")
        let debug = see(app.switches.containing(NSPredicate(format: "label CONTAINS %@", "Debug logging")).firstMatch)
        XCTAssertEqual(debug.value as? String, "0")
        picture("3 Log", after: 2)
        debug.switches.firstMatch.tap()
        XCTAssertTrue(wait(within: 15) { debug.value as? String == "1" }, "It never recorded more")
        let now = try await saved()
        XCTAssertEqual(now?["enableDebug"] as? Bool, true)
        XCTAssertNotEqual(now?["enabled"] as? Bool, true)
    }

    /// An admin makes a preset from one of the server's own, changes it and deletes it, with the web's words throughout.
    @MainActor func testUnitPresets() async throws {
        let presets = "/signalk/v1/unitpreferences/presets"
        let server = Boat(address: servers[1])
        // A name of this run's own, so a preset someone keeps on the server is left alone.
        let number = Int.random(in: 1000...9999)
        let (named, id) = ("Summer \(number)", "summer-\(number)")
        addTeardownBlock { _ = try? await server.admin("DELETE", "\(presets)/custom/\(id)") }
        // A row's words can be its own or belong to the button it is.
        func says(_ words: String) -> XCUIElement {
            let kinds = [XCUIElement.ElementType.button, .staticText].map(\.rawValue)
            return app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ AND elementType IN %@", words, kinds)).firstMatch
        }
        func speed() async throws -> [String: Any]? {
            let preset = try await admin("GET", "\(presets)/\(id)") as? [String: Any]
            return (preset?["categories"] as? [String: Any])?["speed"] as? [String: Any]
        }
        /// The end of a long form is only there once it is on screen.
        func reach(_ element: XCUIElement) -> XCUIElement {
            for _ in 0..<15 where !element.isHittable { app.swipeUp() }
            return see(element)
        }

        launch()
        connect(to: servers[1])
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        go(to: "Settings")
        openBoat()
        see(says("Preferred units")).tap()
        see(app.buttons["Manage units…"]).tap()
        see(says("Presets"))
        picture("1 Units", after: 1)

        // One of the server's own can't change, so what is changed is saved as a new preset, once it has a name.
        let save = app.navigationBars.buttons["Save"]
        see(labeled("Nautical (Metric)")).tap()
        see(app.textFields["Name"])
        XCTAssertFalse(save.isEnabled, "There is nothing to save yet")
        XCTAssertFalse(app.buttons["Delete preset"].exists)
        see(labeled("Speed unit")).tap()
        see(app.buttons["kilometers per hour (km/h)"]).tap()
        save.tap()
        see(says("Give it a name"))
        picture("2 A new preset without a name", after: 1)
        let name = see(app.textFields["Name"])
        name.tap()
        name.typeText(named)
        reach(says("Built-in presets can’t be changed, so your changes are saved as a new preset."))
        save.tap()
        see(labeled(named))
        picture("3 Units with a new preset", after: 1)
        let made = try await admin("GET", "\(presets)/\(id)") as? [String: Any]
        XCTAssertEqual(made?["name"] as? String, named)
        XCTAssertEqual(made?["description"] as? String, "Started from Nautical (Metric).")
        let chosen = try await speed()
        XCTAssertEqual(chosen?["targetUnit"] as? String, "km/h")

        // The boat's own preset changes in place.
        labeled(named).tap()
        see(labeled("Speed decimal places")).tap()
        // The server's own presets show a speed to one place.
        see(app.buttons["12.34"]).tap()
        picture("4 A preset of the boat’s own", after: 1)
        reach(says("Changes apply to everyone who uses this preset."))
        save.tap()
        XCTAssertTrue(save.waitForNonExistence(timeout: 15 * patience), "The sheet is still up")
        let changed = try await speed()
        XCTAssertEqual(changed?["displayFormat"] as? String, "0.00")
        XCTAssertEqual(changed?["targetUnit"] as? String, "km/h")

        // It goes to a file, and the file comes back over it after a question.
        labeled(named).tap()
        reach(app.buttons["Export"]).tap()
        // The system's screen for where a file goes has its own button, apart from the sheet's "Save" under it.
        let keep = see(app.buttons["DOCPicker.actionButton"])
        picture("5 Exporting", after: 1)
        // It ignores a touch while it is still arriving.
        for _ in 0..<5 where keep.exists {
            keep.tap()
            if keep.waitForNonExistence(timeout: 5 * patience) { break }
        }
        XCTAssertFalse(keep.exists, "Still saving")
        XCTAssertFalse(says("Couldn’t save the file").exists)
        app.navigationBars.buttons["Cancel"].tap()
        // The boat's copy changes, so the file coming back shows.
        var other = try await admin("GET", "\(presets)/\(id)") as! [String: Any]
        var kinds = other["categories"] as! [String: Any]
        kinds["speed"] = ["baseUnit": "m/s", "targetUnit": "kn"]
        other["categories"] = kinds
        try await admin("PUT", "\(presets)/custom/\(id)", other)
        let between = try await speed()
        XCTAssertEqual(between?["targetUnit"] as? String, "kn")
        reach(app.buttons["Import a preset"]).tap()
        // The list of recent files, which it opens with, can take minutes to have a new one.
        let browse = see(app.tabBars["DOC.browsingModeTabBar"].buttons["Browse"])
        if !browse.isSelected { browse.tap() }
        see(app.navigationBars.staticTexts["On My iPhone"])
        see(app.cells.matching(NSPredicate(format: "label BEGINSWITH %@", id)).firstMatch).tap()
        see(says("Replace \(named)?"))
        see(says("Anyone who uses it will see the units from the file."))
        picture("6 Replacing with a file", after: 1)
        app.buttons["Replace"].tap()
        XCTAssertTrue(says("Replace \(named)?").waitForNonExistence(timeout: 15 * patience), "The question is still up")
        var imported = try await speed()
        for _ in 0..<30 where imported?["targetUnit"] as? String != "km/h" {
            try await Task.sleep(for: .seconds(0.5 * patience))
            imported = try await speed()
        }
        XCTAssertFalse(says("Couldn’t import it").exists)
        XCTAssertEqual(imported?["targetUnit"] as? String, "km/h")
        XCTAssertEqual(imported?["displayFormat"] as? String, "0.00")

        // Deleting asks first, and says what it does to whoever uses it.
        labeled(named).tap()
        reach(app.buttons["Delete preset"]).tap()
        see(says("Delete \(named)?"))
        see(says("Anyone who chose it goes back to the default."))
        picture("7 Deleting", after: 1)
        app.buttons["Delete"].tap()
        XCTAssertTrue(labeled(named).waitForNonExistence(timeout: 15 * patience), "It is still listed")
        let after = try? await admin("GET", "\(presets)/\(id)")
        XCTAssertNil(after, "The boat still has it")
    }

    /// An admin adds, changes and removes a user, then renames and removes a device, with the web's words throughout.
    @MainActor func testUsersAndDevices() async throws {
        // The boat's page lists its settings only for a boat that has the web UI, which a checkout that hasn't been built lacks.
        let (_, answer) = try await URLSession.shared.data(from: URL(string: servers[1] + "/ui/")!)
        guard (answer as? HTTPURLResponse)?.statusCode == 200 else { return }
        let server = Boat(address: servers[1])
        // Names of their own, so that a run which was cut short leaves nothing in the way of the next. Pictures have plain ones.
        let end = isForPictures ? "" : " \(UUID().uuidString.prefix(4))"
        let (name, device) = ("anna\(end)", "Galley tablet\(end)")
        let id = try await server.letIn(device)
        addTeardownBlock {
            _ = try? await server.admin("DELETE", "/skServer/security/users/\(name.addingPercentEncoding(withAllowedCharacters: .alphanumerics)!)")
            _ = try? await server.admin("DELETE", "/skServer/security/devices/\(id)")
        }
        func users() async throws -> [String: String] {
            let all = try await admin("GET", "/skServer/security/users") as? [[String: Any]] ?? []
            return Dictionary(uniqueKeysWithValues: all.compactMap { user in (user["userId"] as? String).map { ($0, user["type"] as? String ?? "") } })
        }
        func devices() async throws -> [String: Any]? {
            (try await admin("GET", "/skServer/security/devices") as? [[String: Any]])?.first { $0["clientId"] as? String == id }
        }
        // A row's words can be its own or belong to the button it is.
        func says(_ words: String) -> XCUIElement {
            let kinds = [XCUIElement.ElementType.button, .staticText].map(\.rawValue)
            return app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@ AND elementType IN %@", words, kinds)).firstMatch
        }
        func openSettings(_ page: String) {
            go(to: "Settings")
            openBoat()
            see(app.buttons[page]).tap()
        }
        func type(_ words: String, in field: XCUIElement) {
            // At its trailing end, where what it holds ends: a touch before that would type in front of it.
            see(field).coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.5)).tap()
            field.typeText(words)
        }
        func choose(_ permission: String) {
            see(labeled("Permission")).tap()
            see(app.buttons[permission]).tap()
        }

        launch()
        connect(to: servers[1])
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        openSettings("Users")
        see(labeled("admin (you)"))
        picture("1 Users", after: 1)

        // Someone new, whose name the web UI couldn't open. The page behind the sheet has a button of the same name.
        let add = app.navigationBars["Add user"].buttons["Add user"]
        let atFirst = try await users()
        app.navigationBars["Users"].buttons["Add user"].tap()
        type("new", in: app.textFields["Username"])
        add.tap()
        see(says("Use a name other than “new”, without slashes"))
        see(says("Enter a password"))
        picture("2 A new user with mistakes", after: 1)
        let before = try await users()
        XCTAssertEqual(before, atFirst, "Nothing is sent with a mistake in it")
        let username = app.textFields["Username"]
        username.tap()
        username.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 3) + name)
        type("first", in: app.secureTextFields["Password"])
        XCTAssertFalse(says("Use a name other than").exists, "A mistake stays after it is fixed")
        add.tap()
        declineToSave()
        see(labeled(name))
        picture("3 Users with someone new", after: 1)
        let added = try await users()
        XCTAssertEqual(added[name], "readonly")

        // The one who is signed in can't lose admin or be removed.
        labeled("admin (you)").tap()
        see(says("This is you. Sign in as another admin to change it."))
        XCTAssertFalse(app.buttons["Remove user"].isEnabled)
        picture("4 Yourself", after: 1)
        app.navigationBars.buttons["Cancel"].tap()

        // Leaving with a change asks first, however someone leaves.
        see(labeled(name)).tap()
        choose("Admin")
        see(says("Can change everything, including settings and plugins"))
        picture("5 A user", after: 1)
        let bar = see(app.navigationBars[name]).coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        bar.press(forDuration: 0.1, thenDragTo: bar.withOffset(CGVector(dx: 0, dy: 500)))
        see(app.buttons["Keep editing"])
        picture("6 Leaving with a change", after: 1)
        app.buttons["Keep editing"].tap()
        app.navigationBars.buttons["Cancel"].tap()
        see(app.buttons["Keep editing"]).tap()
        app.navigationBars.buttons["Save"].tap()
        see(labeled("\(name), Admin"))
        let changed = try await users()
        XCTAssertEqual(changed[name], "admin")

        goBack()
        see(app.buttons["Devices"]).tap()
        see(labeled(device))
        see(says("Read only · Never expires"))
        picture("7 Devices", after: 1)
        labeled(device).tap()
        type(" 2", in: app.textFields["Name"])
        choose("Read and write")
        picture("8 A device", after: 1)
        app.navigationBars.buttons["Save"].tap()
        see(labeled("\(device) 2"))
        let renamed = try await devices()
        XCTAssertEqual(renamed?["description"] as? String, "\(device) 2")
        XCTAssertEqual(renamed?["permissions"] as? String, "readwrite")

        for look in isForPictures ? ["dark", "night"] : [] {
            launch(["appearance": look], isFresh: false)
            openSettings("Users")
            see(labeled(name))
            picture("Users, \(look)", after: 1)
            labeled(name).tap()
            see(app.buttons["Remove user"])
            picture("A user, \(look)", after: 1)
            app.navigationBars.buttons["Cancel"].tap()
            see(app.navigationBars["Users"].buttons["Add user"]).tap()
            see(app.textFields["Username"])
            picture("A new user, \(look)", after: 1)
            app.navigationBars.buttons["Cancel"].tap()
            goBack()
            see(app.buttons["Devices"]).tap()
            see(labeled(device))
            picture("Devices, \(look)", after: 1)
            labeled(device).tap()
            see(app.buttons["Remove device"])
            picture("A device, \(look)", after: 1)
            app.navigationBars.buttons["Cancel"].tap()
        }
        if isForPictures { launch(["appearance": "light"], isFresh: false) }
        if isForPictures { openSettings("Devices") }

        // Removing asks first.
        see(labeled("\(device) 2")).tap()
        see(app.buttons["Remove device"]).tap()
        see(says("It loses access right away. To connect again, it has to request access."))
        picture("9 Removing a device", after: 1)
        app.buttons["Cancel"].firstMatch.tap()
        let kept = try await devices()
        XCTAssertNotNil(kept, "It was removed without a yes")
        app.buttons["Remove device"].tap()
        see(app.buttons["Remove"]).tap()
        XCTAssertTrue(labeled("\(device) 2").waitForNonExistence(timeout: 15 * patience), "The device is still listed")
        let left = try await devices()
        XCTAssertNil(left)
        if try await (admin("GET", "/skServer/security/devices") as? [Any])?.isEmpty == true {
            see(says("No devices yet"))
            picture("10 No devices", after: 1)
        }

        goBack()
        see(app.buttons["Users"]).tap()
        see(labeled(name)).tap()
        see(app.buttons["Remove user"]).tap()
        see(says("They won’t be able to sign in again."))
        see(app.buttons["Remove"]).tap()
        XCTAssertTrue(labeled(name).waitForNonExistence(timeout: 15 * patience), "They are still listed")
        let after = try await users()
        XCTAssertNil(after[name])
    }

    /// An admin puts two sources in order with the list's handles, changes the delay and saves, then ignores courses from
    /// instruments. It needs a boat with the web UI and two sources that report the same values, which the servers CI starts lack.
    @MainActor func testSourcePriority() async throws {
        let (_, answer) = try await URLSession.shared.data(from: URL(string: servers[1] + "/ui/")!)
        guard (answer as? HTTPURLResponse)?.statusCode == 200 else { return }
        func sources() async throws -> [String] {
            ((try await admin("GET", "/skServer/reconciledGroups") as? [[String: Any]])?.first?["sources"] as? [String]) ?? []
        }
        func saved() async throws -> [String: Any] { try await admin("GET", "/skServer/priorities") as? [String: Any] ?? [:] }
        func ignoresCourses() async throws -> Bool? {
            ((try await admin("GET", "/skServer/settings") as? [String: Any])?["courseApi"] as? [String: Any])?["apiOnly"] as? Bool
        }
        let before = try await sources()
        guard before.count > 1 else { return }
        let (order, courses) = (try await saved(), try await ignoresCourses() ?? false)
        let (server, orderBefore) = (Boat(address: servers[1]), try JSONSerialization.data(withJSONObject: order))
        addTeardownBlock {
            _ = try? await server.admin("PUT", "/skServer/priorities", try JSONSerialization.jsonObject(with: orderBefore))
            _ = try? await server.admin(courses ? "POST" : "DELETE", "/signalk/v2/api/vessels/self/navigation/course/_config/apiOnly")
        }
        func open() {
            go(to: "Settings")
            openBoat()
            see(app.buttons["Source priority"]).tap()
            see(app.switches["Enabled"].firstMatch)
        }

        launch()
        let handles = app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "Reorder"))
        let (save, cancel) = (app.navigationBars["Source priority"].buttons["Save"], app.navigationBars["Source priority"].buttons["Cancel"])
        let delay = app.textFields["Delay (seconds)"]
        see(app.buttons["Find my boat"]).tap()
        connect(to: servers[1])
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        open()
        XCTAssertFalse(save.isEnabled, "There is nothing to save yet")
        picture("1 Source priority", after: 1)

        // The first source goes below the second, by its handle.
        see(handles.element(boundBy: 0)).press(forDuration: 0.6, thenDragTo: handles.element(boundBy: 1))
        XCTAssertTrue(wait(within: 10) { save.isEnabled }, "Moving a source left nothing to save")
        picture("2 A source moved", after: 1)

        // A delay of nothing isn't one.
        // The number ends the field, and so does the cursor when the tap lands after it.
        see(delay).coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.5)).tap()
        delay.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: 6) + "0")
        save.tap()
        see(app.staticTexts["The delay needs to be more than 0"])
        picture("3 A delay of nothing", after: 1)
        let unsaved = try await saved()
        XCTAssertEqual((unsaved["groups"] as? [Any])?.count, (order["groups"] as? [Any])?.count, "Nothing is sent with a mistake in it")
        delay.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.5)).tap()
        delay.typeText(XCUIKeyboardKey.delete.rawValue + "20")
        save.tap()
        XCTAssertTrue(app.navigationBars["Source priority"].waitForNonExistence(timeout: 15 * patience), "The form stayed open after saving")
        let after = try await saved()
        let group = (after["groups"] as? [[String: Any]])?.first { Set($0["sources"] as? [String] ?? []) == Set(before) }
        XCTAssertEqual(group?["sources"] as? [String], [before[1], before[0]] + before.dropFirst(2))
        XCTAssertEqual((after["defaults"] as? [String: Any])?["fallbackMs"] as? Int, 20_000)

        // Ignoring courses asks first, and is saved when it is switched.
        open()
        // The switch reads out its title and second line as one.
        let ignore = app.switches.matching(NSPredicate(format: "label BEGINSWITH %@", "Ignore courses from instruments")).firstMatch
        if !courses {
            app.swipeUp()
            see(ignore).switches.firstMatch.tap()
            see(app.staticTexts["Ignore courses from instruments?"])
            picture("4 Ignoring courses", after: 1)
            see(app.buttons["Ignore courses"]).tap()
            XCTAssertTrue(wait(within: 15) { ignore.value as? String == "1" }, "The switch stayed off")
            let ignores = try await ignoresCourses()
            XCTAssertEqual(ignores, true)
            ignore.switches.firstMatch.tap()
            XCTAssertTrue(wait(within: 15) { ignore.value as? String == "0" }, "The switch stayed on")
            let listens = try await ignoresCourses()
            XCTAssertEqual(listens, false)
            app.swipeDown()
        }

        // Leaving with a change asks first.
        see(app.switches["Enabled"].firstMatch).switches.firstMatch.tap()
        cancel.tap()
        see(app.staticTexts["Leave without saving?"])
        picture("5 Leaving with a change", after: 1)
        see(app.buttons["Leave"]).tap()
        XCTAssertTrue(app.navigationBars["Source priority"].waitForNonExistence(timeout: 15 * patience))
        let kept = try await saved()
        XCTAssertNil(((kept["groups"] as? [[String: Any]])?.first { $0["inactive"] as? Bool == true }), "A change that was left was saved")

        for look in isForPictures ? ["dark", "night", "light"] : [] {
            launch(["appearance": look], isFresh: false)
            open()
            picture("Source priority, \(look)", after: 1)
            cancel.tap()
        }
    }

    /// Asks a server as its admin, and the second one unless told otherwise.
    @MainActor @discardableResult private func admin(_ method: String, _ path: String, _ body: Any? = nil, on boat: Int = 1) async throws -> Any {
        try await Boat(address: servers[boat]).admin(method, path, body)
    }

    @MainActor private func letAnyoneRead(_ canRead: Bool) async throws {
        let config = "/skServer/security/config"
        // It replaces all of them with what it is sent.
        let answer = try await admin("GET", config)
        nonisolated(unsafe) let settings = try XCTUnwrap(answer as? [String: Any])
        let boat = Boat(address: servers[1])
        let before = try XCTUnwrap(settings["allow_readonly"] as? Bool)
        guard canRead != before else { return }
        addTeardownBlock { try await boat.admin("PUT", config, settings) }
        _ = try await admin("PUT", config, settings.merging(["allow_readonly": canRead]) { $1 })
    }

    /// The requests the server had before the test, which are someone else's.
    @MainActor private var others: Set<String> = []

    @MainActor private func requests() async throws -> [String] { try await Boat(address: servers[1]).requests(from: UIDevice.current.name) }

    @MainActor private func noteRequests() async throws {
        others = Set(try await requests())
        // Stopping the wait leaves a request on the server.
        let (boat, device, others) = (Boat(address: servers[1]), UIDevice.current.name, others)
        addTeardownBlock { try await boat.denyRequests(from: device, except: others) }
    }

    /// Taking a request back leaves it on the server, where a second one would stand beside it.
    @MainActor private func denyRequests() async throws {
        try await Boat(address: servers[1]).denyRequests(from: UIDevice.current.name, except: others)
    }

    @MainActor private func answerRequest(_ answer: String) async throws {
        let mine = try await requests().filter { !others.contains($0) }
        XCTAssertEqual(mine.count, 1)
        let id = try XCTUnwrap(mine.first)
        _ = try await admin("PUT", "/skServer/security/access/requests/\(id)/\(answer)", ["expiration": "1y", "permissions": "readwrite"])
        guard answer == "approved" else { return }
        let boat = Boat(address: servers[1])
        addTeardownBlock { try await boat.admin("DELETE", "/skServer/security/devices/\(id)") }
    }

    /// Home has the boat's numbers among its apps, as someone arranged them on the web.
    @MainActor func testNumbersOnHome() async throws {
        let kept = "/signalk/v1/applicationData/user/signalk-ui/1.0.0", home = "\(kept)/home"
        // What is there goes back afterwards, so it has to be readable first.
        let answer = try await admin("GET", kept)
        let saved = try XCTUnwrap(answer as? [String: Any])
        nonisolated(unsafe) let before = saved["home"] as? [String: Any] ?? [:]
        let boat = Boat(address: servers[1])
        addTeardownBlock {
            try await boat.admin("POST", home, before)
            // The low tank raised a notification.
            try await boat.report(["tanks.freshWater.0.currentLevel": 0.9])
        }
        _ = try await admin("POST", home, [:])
        let low: [String: Any] = ["upper": 0.2, "state": "warn", "message": "Water is low"]
        try await report(
            [
                "tanks.freshWater.0.currentLevel": 0.12, "tanks.fuel.0.currentLevel": 0.62,
                "electrical.batteries.house.capacity.stateOfCharge": 0.82, "electrical.batteries.house.voltage": 12.8,
                "propulsion.port.revolutions": 30, "propulsion.port.coolantTemperature": 355.15, "steering.rudderAngle": -0.07,
                "environment.outside.pressure": 101_320
            ],
            meta: ["tanks.freshWater.0.currentLevel": ["units": "ratio", "zones": [low]]], on: 1)
        launch()
        connect(to: servers[1])
        see(app.buttons["Sign in with a password"]).tap()
        signIn()

        let speed = see(app.buttons["Speed over ground"])
        XCTAssertTrue((speed.value as? String)?.hasSuffix("kn") == true, "\(speed.value ?? "")")
        see(app.staticTexts["Freeboard-SK"])
        picture("1 Nothing arranged", after: 1)
        speed.tap()
        see(app.navigationBars["Speed over ground"])
        goBack()

        func widget(_ kind: String, _ size: String, _ choice: [String: Any]) -> [String: Any] {
            ["type": "widget", "id": UUID().uuidString, "widget": kind, "size": size].merging(choice) { $1 }
        }
        func number(_ path: String) -> [String: Any] { widget("number", "1x1", ["paths": ["value": ["path": path]]]) }
        let items: [[String: Any]] = [
            widget("engine", "2x2", ["root": "propulsion.port"]), widget("battery", "2x1", ["root": "electrical.batteries.house"]),
            widget("tank", "1x2", ["root": "tanks.fuel.0"]), widget("tank", "1x2", ["root": "tanks.freshWater.0"]),
            widget("number", "2x1", ["paths": ["value": ["path": "environment.outside.pressure"]]]),
            number("navigation.speedOverGround"), number("steering.rudderAngle"), number("navigation.courseOverGroundTrue"),
            number("environment.nothing"), ["type": "app", "id": "@signalk/freeboard-sk"], widget("rose", "1x1", [:])
        ]
        _ = try await admin("POST", home, ["pages": [["items": items]]])
        app.terminate()
        launch(isFresh: false)
        // It opens where some earlier test left it.
        go(to: "Home")
        let water = see(app.buttons["Fresh water tank"])
        XCTAssertEqual(water.value as? String, "12%, Warning, Water is low")
        XCTAssertFalse(app.staticTexts["KIP"].exists)
        picture("2 Arranged", after: 1)
        water.tap()
        see(app.staticTexts["Raw data"])
    }

    /// Each dashboard someone made on the web is a place in the menu. A phone's bar holds five, with Notifications always
    /// among them, and More has the rest.
    @MainActor func testDashboardsInTheMenu() async throws {
        let kept = "/signalk/v1/applicationData/user/signalk-ui/1.0.0", home = "\(kept)/home"
        let answer = try await admin("GET", kept)
        let saved = try XCTUnwrap(answer as? [String: Any])
        nonisolated(unsafe) let before = saved["home"] as? [String: Any] ?? [:]
        let boat = Boat(address: servers[1])
        addTeardownBlock { try await boat.admin("POST", home, before) }
        func number(_ path: String) -> [String: Any] {
            ["type": "widget", "id": UUID().uuidString, "widget": "number", "size": "1x1", "paths": ["value": ["path": path]]]
        }
        let first: [String: Any] = ["items": [number("navigation.speedOverGround"), ["type": "app", "id": "@signalk/freeboard-sk"]]]
        let others: [[String: Any]] = [
            ["name": "Sailing", "icon": "sailboat", "items": [number("navigation.courseOverGroundTrue")]],
            ["name": "Electrical", "icon": "battery", "items": [number("electrical.batteries.house.voltage")]],
            ["name": "Tanks", "icon": "droplet", "items": [number("tanks.fuel.0.currentLevel")]],
            ["name": "Engines", "icon": "engine", "items": [number("propulsion.port.revolutions")]],
            ["name": "Anchor", "icon": "anchor", "items": []], ["name": "Passage", "icon": "map", "items": []]
        ]
        let isPhone = UIDevice.current.userInterfaceIdiom == .phone
        let looks = isForPictures ? ["light", "dark", "night"] : ["night"]
        var isSignedIn = false
        func open(_ count: Int, look: String) async throws {
            _ = try await admin("POST", home, ["pages": [first] + others.prefix(count - 1)])
            if isSignedIn { app.terminate() }
            launch(["appearance": look], isFresh: !isSignedIn)
            if !isSignedIn {
                connect(to: servers[1])
                see(app.buttons["Sign in with a password"]).tap()
                signIn()
                isSignedIn = true
            }
            go(to: "Home")
            see(app.buttons["Speed over ground"])
        }

        for look in looks {
            try await open(7, look: look)
            picture("7 dashboards \(look)", after: 1)
            go(to: "Sailing")
            see(app.navigationBars["Sailing"])
            see(app.buttons["True course over ground"])
            XCTAssertFalse(app.buttons["Speed over ground"].exists, "A dashboard shows another's numbers")
            picture("7 dashboards, the second \(look)", after: 1)
            if isPhone {
                for tab in ["Home", "Sailing", "Electrical", "Notifications", "More"] {
                    XCTAssertTrue(app.tabBars.buttons[tab].exists, "\(tab) is not in the bar")
                }
                app.tabBars.buttons["More"].tap()
                for place in ["Tanks", "Engines", "Anchor", "Passage", "Data", "Plugins", "Settings"] { see(app.staticTexts[place]) }
                picture("7 dashboards, More \(look)", after: 1)
                app.staticTexts["Engines"].tap()
            } else {
                // The bar across the top pages through the places, and the sidebar has them all.
                see(app.buttons["ToggleSideBar"]).tap()
                see(app.cells["Engines"])
                picture("7 dashboards, More \(look)", after: 1)
                app.cells["Engines"].tap()
            }
            see(app.navigationBars["Engines"])
            XCTAssertFalse(app.buttons["True course over ground"].exists, "A dashboard shows another's numbers")
            picture("7 dashboards, from More \(look)", after: 1)
        }
        for look in looks {
            try await open(3, look: look)
            if isPhone {
                for tab in ["Home", "Sailing", "Electrical", "Notifications", "More"] {
                    XCTAssertTrue(app.tabBars.buttons[tab].exists, "\(tab) is not in the bar")
                }
            }
            picture("3 dashboards \(look)", after: 1)
        }
        for look in looks {
            try await open(1, look: look)
            if isPhone {
                for tab in ["Home", "Data", "Plugins", "Notifications", "Settings"] { XCTAssertTrue(app.tabBars.buttons[tab].exists, "\(tab) is not in the bar") }
                XCTAssertFalse(app.tabBars.buttons["More"].exists)
            }
            picture("1 dashboard \(look)", after: 1)
        }
    }

    /// A switch on Home writes to the boat, and shows what the boat says came of it.
    @MainActor func testSwitchOnHome() async throws {
        let home = "/signalk/v1/applicationData/user/signalk-ui/1.0.0/home", light = "electrical.switches.anchorLight.state"
        let kept = try await admin("GET", "/signalk/v1/applicationData/user/signalk-ui/1.0.0")
        nonisolated(unsafe) let before = (kept as? [String: Any])?["home"] as? [String: Any] ?? [:]
        let boat = Boat(address: servers[1])
        addTeardownBlock { try await boat.admin("POST", home, before) }
        let others = ["Cabin light": "1x1", "Deck light": "1x2", "Steaming light": "2x2"]
        func path(_ name: String) -> String { name == "Anchor light" ? light : "electrical.switches.\(name.prefix { $0 != " " }.lowercased()).state" }
        let sizes = others.merging(["Anchor light": "2x1"]) { $1 }.sorted { $0.key < $1.key }
        try await report(
            Dictionary(uniqueKeysWithValues: sizes.map { (path($0.key), false) }),
            meta: Dictionary(uniqueKeysWithValues: sizes.map { (path($0.key), ["supportsPut": true, "displayName": $0.key]) }), on: 1)
        let items = sizes.map { name, size -> [String: Any] in
            ["type": "widget", "id": size, "widget": "switch", "size": size, "paths": ["value": ["path": path(name)]]]
        }
        _ = try await admin("POST", home, ["pages": [["items": items]]])
        let way = try await Way(to: servers[1])
        // From the start, so that no connection stays open past an answer that is given later.
        way.pages["/nothing"] = ("text/plain", "")
        launch()
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        go(to: "Home")

        let control = see(app.switches["Anchor light"].firstMatch)
        for name in others.keys { XCTAssertTrue(see(app.switches[name].firstMatch).isHittable, name) }
        XCTAssertEqual(control.value as? String, "Off")
        // Nothing takes the write on this server, which says so.
        control.tap()
        let notice = app.alerts["Couldn’t change it"]
        see(notice)
        picture("1 A write that failed")
        notice.buttons["Close"].tap()
        XCTAssertEqual(control.value as? String, "Off")

        way.pages["PUT /signalk/v1/api/vessels/self/electrical/switches/anchorLight/state"] =
            ("application/json", #"{"state": "COMPLETED", "statusCode": 200}"#)
        control.tap()
        try await report([light: true], on: 1)
        await fulfillment(of: [expectation(for: NSPredicate(format: "value == 'On'"), evaluatedWith: control)], timeout: 10 * patience)
        picture("2 On, as the boat reports", after: 1)
        // The rest of the tile opens the value.
        app.staticTexts["Anchor light"].firstMatch.tap()
        see(app.staticTexts["Raw data"])
    }

    /// A new install has the demo to look at. Removing it takes it out of the list, and the way back to it stays.
    @MainActor func testDemoBoat() {
        launch()
        see(app.buttons["Try the demo"])
        // It opens only when someone chooses it.
        launch(isFresh: false)
        see(app.buttons["Try the demo"]).tap()
        see(app.staticTexts["Demo boat"].firstMatch)
        picture("2 The demo", after: 8)
        go(to: "Settings")
        see(app.buttons["Boats"]).tap()
        see(app.buttons["More for Demo boat"]).tap()
        see(app.buttons["Remove"]).tap()
        see(app.alerts.buttons["Remove"]).tap()
        see(app.buttons["Find my boat"])
        launch(isFresh: false)
        see(app.buttons["Try the demo"]).tap()
        see(app.staticTexts["Demo boat"].firstMatch)
        launch(isFresh: false)
        see(app.staticTexts["Demo boat"].firstMatch)
    }

    /// Without the demo, the saved list is the same as one from before the app had it.
    @MainActor func testDemoBoatBesideYourOwn() {
        launch()
        connect(to: servers[0])
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        see(app.navigationBars["Aurora"])
        go(to: "Settings")
        see(app.buttons["Boats"]).tap()
        see(app.buttons["More for Demo boat"]).tap()
        see(app.buttons["Remove"]).tap()
        see(app.alerts.buttons["Remove"]).tap()
        XCTAssertTrue(app.buttons["More for Demo boat"].waitForNonExistence(timeout: 5))
        launch(isFresh: false)
        go(to: "Settings")
        see(app.buttons["Boats"]).tap()
        see(app.buttons["Add a boat"]).tap()
        see(app.buttons["Try the demo"])
        picture("1 Adding a boat", after: 1)
        app.buttons["Try the demo"].tap()
        see(app.navigationBars["Demo boat"])
        // Settings still has the list open.
        go(to: "Settings")
        see(app.buttons["More for Demo boat"])
        see(labeled("Aurora, "))
        picture("2 Both boats", after: 1)
        labeled("Aurora, ").tap()
        see(app.navigationBars["Aurora"])
    }

    /// A boat that goes quiet can keep a connection open without ever answering on it.
    @MainActor func testWebAppFromABoatThatStopsAnswering() async throws {
        let way = try await Way(to: servers[0])
        launch()
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        see(app.staticTexts["Freeboard-SK"])
        way.isOpen = false
        app.staticTexts["Freeboard-SK"].tap()
        XCTAssertTrue(appears(app.staticTexts["Couldn’t open Freeboard-SK"], within: 40), "Still waiting")
        picture("1 No answer")
        reload()
        XCTAssertTrue(app.staticTexts["Couldn’t open Freeboard-SK"].waitForNonExistence(timeout: 5), "Reload did nothing")
        way.isOpen = true
        see(app.webViews.firstMatch.buttons.firstMatch)

        // The page is there this time, and has to come back on its own.
        way.isOpen = false
        reload()
        XCTAssertTrue(appears(app.staticTexts["Couldn’t open Freeboard-SK"], within: 60), "Still waiting")
        way.isOpen = true
        see(app.webViews.firstMatch.buttons.firstMatch)
        // The old page shows until the new one loads or fails.
        XCTAssertFalse(app.staticTexts["Couldn’t open Freeboard-SK"].waitForExistence(timeout: 2 * patience), "It didn’t come back")
        picture("2 Answered")
    }

    /// Someone who agrees to lose what isn't saved gets the page as the boat has it, even when the boat is away just then.
    @MainActor func testReloadOfUnsavedSettingsWhileTheBoatIsAway() async throws {
        let way = try await Way(to: servers[0])
        let page = """
            <p>As saved</p>
            <input aria-label="Delay" oninput="document.documentElement.dataset.unsaved = ''; document.querySelector('p').textContent = 'Changed'">
            """
        way.pages = ["/ui/": ("text/html", page)]
        launch()
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        go(to: "Settings")
        openBoat()
        see(app.buttons["GPS antennas"].firstMatch).tap()
        let delay = see(app.webViews.textFields["Delay"])
        delay.tap()
        delay.typeText("3")
        see(app.webViews.staticTexts["Changed"])
        let hasFocus = { delay.value(forKey: "hasKeyboardFocus") as? Bool == true }
        XCTAssertTrue(hasFocus(), "It takes no typing yet, so this shows nothing")
        way.isOpen = false
        // The app has to notice first.
        try await Task.sleep(for: .seconds(8))
        reload()
        see(app.alerts.buttons["Leave"]).tap()
        try await Task.sleep(for: .seconds(2))
        XCTAssertFalse(delay.exists && hasFocus(), "It still takes what someone types")
        way.isOpen = true
        see(app.webViews.staticTexts["As saved"])
        delay.tap()
        delay.typeText("4")
        see(app.webViews.staticTexts["Changed"])
        XCTAssertFalse(app.activityIndicators.firstMatch.exists, "Still loading")
    }

    /// A web app goes on asking the boat while another tab shows, and another boat could be at its address by then.
    @MainActor func testWebAppBehindAnotherTabLosesItsSignIn() async throws {
        let way = try await Way(to: servers[0])
        way.pages = [
            "/@signalk/freeboard-sk/": ("text/html", "<p>Asking<script>setInterval(() => fetch('/probe', { cache: 'no-store' }), 500)</script>"),
            "/probe": ("text/plain", "")
        ]
        launch(["noBackgroundTime": "YES"])
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        see(app.staticTexts["Freeboard-SK"]).tap()
        see(app.webViews.staticTexts["Asking"])
        leaveApp(to: "Data")
        see(app.navigationBars["Data"])
        try await Task.sleep(for: .seconds(2))
        XCTAssertTrue(way.signedIn("GET /probe") > 0, "The app never had its sign-in")

        // The app lets go of the boat after someone leaves it. Then it looks anew, and nobody says who is there.
        way.pages["/signalk"] = ("never", "")
        XCUIDevice.shared.press(.home)
        try await Task.sleep(for: .seconds(2))
        app.activate()
        see(app.navigationBars["Data"])
        try await Task.sleep(for: .seconds(3))
        XCTAssertGreaterThan(way.count("GET /signalk"), 0, "It never looked for the boat, so this shows nothing")
        // In this order, one that comes in between is not taken for one from before.
        let signedIn = way.signedIn("GET /probe")
        let asked = way.count("GET /probe")
        func asksAgain() async throws -> Bool {
            let end = Date(timeIntervalSinceNow: 10 * patience)
            while way.count("GET /probe") == asked, Date() < end { try await Task.sleep(for: .seconds(0.5)) }
            return way.count("GET /probe") > asked
        }
        if try await !asksAgain() {
            // WebKit can give a page behind another tab no time at all on a busy Mac, but it does once the page shows.
            // Nobody has checked the address by then either.
            XCTContext.runActivity(named: "The page got no time behind the other tab") { _ in go(to: "Home") }
            let asks = try await asksAgain()
            XCTAssertTrue(asks, "The app stopped asking, so this shows nothing")
        }
        try await Task.sleep(for: .seconds(5))
        XCTAssertEqual(way.signedIn("GET /probe"), signedIn, "The sign-in still goes to an address nobody has checked")
    }

    /// A web app saves files it made and files on the boat, and takes one from the device.
    @MainActor func testFilesOfAWebApp() async throws {
        let way = try await Way(to: servers[0])
        // Files keeps those of earlier runs.
        let run = Int.random(in: 10_000..<100_000)
        way.pages = [
            "/@signalk/freeboard-sk/": ("text/html", """
                <meta name="viewport" content="width=device-width">
                <body style="margin: 80px; font-size: 24px">
                <a href="/track.csv">On the boat</a><br><br>
                <button onclick="
                    const link = document.createElement('a')
                    link.href = window.URL.createObjectURL(new Blob(['made \(run)'], { type: 'application/gpx+xml' }))
                    link.download = 'trip\(run).gpx'
                    link.click()
                    window.URL.revokeObjectURL(link.href)
                ">Made here</button><br><br>
                <a href="/gone.csv" download>Not there</a><br><br>
                <input type="file" aria-label="Choose" onchange="this.files[0].text().then(text => got.textContent = 'Got ' + text)">
                <p id="got"></p>
                """),
            "/track.csv": ("text/csv\r\nContent-Disposition: attachment; filename=track\(run).csv", "boat \(run)")
        ]
        launch()
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        see(app.staticTexts["Freeboard-SK"]).tap()
        let page = app.webViews.firstMatch

        see(page.links["On the boat"]).tap()
        saveToFiles("track\(run)")
        see(page.buttons["Made here"]).tap()
        saveToFiles("trip\(run)")
        page.links["Not there"].tap()
        see(app.alerts.staticTexts["Couldn’t save the file"])
        app.alerts.buttons["OK"].tap()

        for (name, text) in [("trip", "made"), ("track", "boat")] {
            page.descendants(matching: .any)["Choose"].firstMatch.tap()
            see(app.buttons["Choose File"]).tap()
            // The list of recent files, which it opens with, can take minutes to have a new one.
            let browse = see(app.tabBars["DOC.browsingModeTabBar"].buttons["Browse"])
            if !browse.isSelected { browse.tap() }
            see(app.navigationBars.staticTexts["On My iPhone"])
            let file = see(app.cells.matching(NSPredicate(format: "label BEGINSWITH %@", "\(name)\(run)")).firstMatch)
            picture("2 Choosing \(name)", after: 1)
            file.tap()
            see(page.staticTexts["Got \(text) \(run)"])
        }
    }

    /// A web app asks for a name, and opens another page without losing its own, as in a browser.
    @MainActor func testQuestionsAndTabsOfAWebApp() async throws {
        let way = try await Way(to: servers[0])
        way.pages = [
            "/@signalk/freeboard-sk/": ("text/html", """
                <meta name="viewport" content="width=device-width">
                <body style="margin: 80px; font-size: 24px">
                <button onclick="got.textContent = 'Got ' + JSON.stringify(prompt('Name this route', 'Home'))">Name</button><br><br>
                <button onclick="window.open('./help/index.html?of=chart#top', 'help')">Help</button><br><br>
                <a href="/track.csv" target="_blank">Track</a><br><br>
                <a href="/documentation/" target="_blank" rel="noreferrer">Manual</a><br><br>
                <form action="/sent" method="post" target="_blank"><button>Send</button> <button formaction="/lost">Lose</button></form>
                <button onclick="insist()">Insist</button>
                <p id="got">Nothing yet</p>
                <script>
                sessionStorage.route = 'North'
                function insist() { prompt('Again') === null ? setTimeout(insist, 1000) : got.textContent = 'Let go' }
                if (window.open('./help/index.html?of=chart')) got.textContent = 'Opened by itself'
                </script>
                """),
            "/@signalk/freeboard-sk/help/index.html?of=chart": ("text/html", """
                <meta name="viewport" content="width=device-width">
                <body style="margin: 80px; font-size: 24px">
                <p id="at"></p><button onclick="opener.got.textContent = 'Told'; window.close()">Done</button>
                <form action="/sent" method="post" onsubmit="setTimeout(() => { location.hash = 'busy' })"><button>Post</button></form>
                <script>at.textContent = 'Help at ' + location.hash + ' for ' + sessionStorage.route</script>
                """),
            "/documentation/": ("text/html", "<meta name=viewport content='width=device-width'><p>How it works"),
            "POST /lost": ("", ""),
            "POST /sent": ("text/html", "<meta name=viewport content='width=device-width'><p>It was sent"),
            "/track.csv": ("text/csv\r\nContent-Disposition: attachment; filename=track.csv", "boat")
        ]
        launch()
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        see(app.staticTexts["Freeboard-SK"]).tap()
        let page = app.webViews.firstMatch
        // XCTest takes a page for covered once another has shared its process, though touches reach it. It can still be sliding.
        func touch(_ element: XCUIElement) async throws {
            see(element)
            try await Task.sleep(for: .seconds(1))
            element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        }

        see(page.staticTexts["Nothing yet"])
        see(page.buttons["Name"]).tap()
        let question = see(app.alerts.firstMatch)
        see(question.staticTexts["Name this route"])
        picture("1 A question", after: 1)
        question.buttons["Cancel"].tap()
        see(page.staticTexts["Got null"])
        page.buttons["Name"].tap()
        see(question.textFields.firstMatch).typeText(" by sea")
        question.buttons["OK"].tap()
        see(page.staticTexts["Got \"Home by sea\""])

        page.buttons["Help"].tap()
        see(app.staticTexts["Help at #top for North"])
        picture("2 Help", after: 1)
        goBack()
        see(page.staticTexts["Got \"Home by sea\""])
        try await touch(page.buttons["Help"])
        try await touch(app.buttons["Done"])
        see(page.staticTexts["Told"])
        try await touch(page.buttons["Send"])
        see(app.staticTexts["It was sent"])
        // Reloading would send it again, so that leads back to the form.
        reload()
        see(page.staticTexts["Told"])

        // A form that got no answer isn't sent again without what was in it.
        try await touch(page.buttons["Lose"])
        see(app.buttons["Try again"]).tap()
        see(page.staticTexts["Told"])

        XCTAssertEqual(way.count("POST /sent"), 1)
        try await touch(page.buttons["Help"])
        try await touch(app.buttons["Post"])
        see(app.staticTexts["It was sent"])
        reload()
        see(page.staticTexts["Told"])
        XCTAssertTrue(app.staticTexts["It was sent"].waitForNonExistence(timeout: 5 * patience))
        XCTAssertEqual(way.count("POST /sent"), 2)

        // The web's Help is a link like this one.
        try await touch(page.links["Manual"])
        see(app.staticTexts["How it works"])
        goBack()
        see(page.staticTexts["Told"])

        // A tab that turns out to hold a file closes, and the page under it has the file.
        try await touch(page.links["Track"])
        see(app.otherElements["ActivityListView"])
        picture("3 A file", after: 1)
        app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.3)).tap()
        see(page.staticTexts["Told"])

        // An alarm is never covered, not by a page that asks again either.
        try await touch(page.buttons["Insist"])
        see(question)
        try await raise("mob", "emergency", "")
        let line = labeled("Aurora: Man overboard")
        let isSeen = question.waitForNonExistence(timeout: 10 * patience) && line.waitForExistence(timeout: 10 * patience) && line.isHittable
        let isAskedAgain = question.waitForExistence(timeout: 4)
        picture("4 An alarm", after: 1)
        try await raise("mob", "normal", "")
        XCTAssertTrue(isSeen && !isAskedAgain, "The question covers the alarm: \(isSeen) \(isAskedAgain)")
        see(question.buttons["OK"]).tap()
        see(page.staticTexts["Let go"])
    }

    /// A file is offered once nothing more important shows, wherever its page is by then, and to nobody else.
    @MainActor func testFilesOfAWebAppWait() async throws {
        let way = try await Way(to: servers[0])
        way.pages = [
            "/@signalk/freeboard-sk/": ("text/html", """
                <meta name="viewport" content="width=device-width">
                <body style="margin: 80px; font-size: 24px; background: white">
                <a href="/track.csv">Track</a><br><br>
                <a href="/slow.csv">Slow</a><br><br>
                <a href="/gone.csv" download>Gone</a><br><br>
                <a href="/more" target="_blank">More</a><br><br>
                <button onclick="document.body.requestFullscreen()">Fill</button>
                <button onclick="document.exitFullscreen()">Leave</button>
                <p id="got">Small</p><br><br>
                <a href="/low.csv" download>Low</a>
                <script>document.onfullscreenchange = () => got.textContent = document.fullscreenElement ? 'Filled' : 'Small'</script>
                """),
            "/more": ("text/html", "<meta name=viewport content='width=device-width'><body style='margin: 80px'><a href='/slow.csv'>Take</a>"),
            "/track.csv": ("text/csv\r\nContent-Disposition: attachment; filename=track.csv", "boat"),
            "/low.csv": ("text/csv\r\nContent-Disposition: attachment; filename=low.csv", "boat"),
            "/gone.csv": ("", ""),
            "/slow.csv": ("text/csv\r\nContent-Disposition: attachment; filename=slow.csv", String(repeating: "boat\n", count: 1000))
        ]
        way.held = ["/track.csv", "/slow.csv"]
        launch()
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        see(app.staticTexts["Freeboard-SK"]).tap()
        let page = app.webViews.firstMatch
        let sheet = app.otherElements["ActivityListView"]
        let failure = app.alerts.staticTexts["Couldn’t save the file"]
        let downloading = app.activityIndicators["Downloading"]
        let line = labeled("Aurora: Man overboard")
        // XCTest takes a page for covered once another has shared its process, though touches reach it. It can still be sliding.
        func touch(_ element: XCUIElement) async throws {
            see(element)
            try await Task.sleep(for: .seconds(1))
            element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
        }
        func close() {
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2)).tap()
            XCTAssertTrue(sheet.waitForNonExistence(timeout: 10 * patience), "The sheet is still there")
        }

        // An alarm keeps a file and word of one that failed waiting, and takes away a sheet that is open.
        try await raise("mob", "emergency", "")
        see(line)
        try await touch(page.links["Track"])
        see(downloading)
        way.finish("/track.csv")
        // They are offered in the order they end in.
        XCTAssertTrue(downloading.waitForNonExistence(timeout: 10 * patience), "Still downloading")
        try await touch(page.links["Gone"])
        let isEarly = sheet.waitForExistence(timeout: 4) || failure.exists
        try await raise("mob", "normal", "")
        let isLate = sheet.waitForExistence(timeout: 10 * patience)
        picture("1 After the alarm", after: 1)
        try await raise("mob", "emergency", "")
        let isGone = sheet.waitForNonExistence(timeout: 10 * patience) && line.waitForExistence(timeout: 10 * patience) && line.isHittable
        picture("2 The alarm", after: 1)
        try await raise("mob", "normal", "")
        XCTAssertTrue(!isEarly && isLate && isGone, "A file covers the alarm: \(isEarly) \(isLate) \(isGone)")
        see(sheet)

        // So does what someone chose on it.
        see(app.cells.matching(NSPredicate(format: "label == 'Save to Files'")).firstMatch).tap()
        let save = see(app.navigationBars.buttons["Save"])
        try await raise("mob", "emergency", "")
        let isClosed = save.waitForNonExistence(timeout: 10 * patience) && line.waitForExistence(timeout: 10 * patience) && line.isHittable
        try await raise("mob", "normal", "")
        XCTAssertTrue(isClosed, "Saving covers the alarm")
        see(sheet)
        XCTAssertFalse(failure.exists, "Two at once")
        close()
        see(failure)
        app.alerts.buttons["OK"].tap()
        XCTAssertFalse(sheet.waitForExistence(timeout: 3), "A file someone was done with came back")

        // A file outlasts the tab it came from, also while it is on its way.
        try await touch(page.links["More"])
        let take = app.webViews.links["Take"]
        try await touch(take)
        see(downloading)
        goBack()
        XCTAssertTrue(take.waitForNonExistence(timeout: 10 * patience), "The tab is still open")
        way.finish("/slow.csv")
        XCTAssertTrue(sheet.waitForExistence(timeout: 20 * patience), "The file went with its tab")
        close()

        // It is offered over the full screen, which stays. A link without `download` ends it.
        try await touch(page.buttons["Fill"])
        see(page.staticTexts["Filled"])
        try await touch(page.links["Low"])
        see(sheet)
        picture("3 Over the full screen", after: 1)
        close()
        see(page.staticTexts["Filled"])
        try await touch(page.buttons["Leave"])
        see(page.staticTexts["Small"])

        // Someone who left has it the next time.
        try await touch(page.links["Slow"])
        see(downloading)
        goBack()
        XCTAssertTrue(page.waitForNonExistence(timeout: 10 * patience), "The web app is still open")
        way.finish("/slow.csv")
        XCTAssertFalse(sheet.waitForExistence(timeout: 8), "A file is offered outside the web apps")
        app.staticTexts["Freeboard-SK"].tap()
        see(sheet)
        close()

        // Nobody else has it. An alarm keeps it from being offered first.
        try await raise("mob", "emergency", "")
        see(line)
        try await touch(page.links["Slow"])
        see(downloading)
        way.finish("/slow.csv")
        XCTAssertTrue(downloading.waitForNonExistence(timeout: 10 * patience), "Still downloading")
        goBack()
        XCTAssertTrue(page.waitForNonExistence(timeout: 10 * patience), "The web app is still open")
        try await raise("mob", "normal", "")
        go(to: "Settings")
        openBoat()
        see(app.buttons["Sign out"]).tap()
        see(app.alerts.buttons["Sign out"]).tap()
        go(to: "Home")
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        see(app.staticTexts["Freeboard-SK"]).tap()
        see(page.links["Track"])
        XCTAssertFalse(sheet.waitForExistence(timeout: 5), "Someone else has the file")
    }

    /// Signing in changes who looks, without anyone signing out.
    @MainActor func testFilesOfAWebAppBelongToASignIn() async throws {
        try await letAnyoneRead(true)
        let way = try await Way(to: servers[1])
        way.pages = [
            "/@signalk/freeboard-sk/": ("text/html", "<meta name=viewport content='width=device-width'><body style='margin: 80px'><a href='/slow.csv'>Slow</a>"),
            "/slow.csv": ("text/csv\r\nContent-Disposition: attachment; filename=slow.csv", "boat")
        ]
        way.held = ["/slow.csv"]
        launch()
        connect(to: way.address)
        see(app.buttons["Continue without signing in"]).tap()
        see(app.staticTexts["Freeboard-SK"]).tap()
        let page = app.webViews.firstMatch
        see(page.links["Slow"]).tap()
        see(app.activityIndicators["Downloading"])
        goBack()
        XCTAssertTrue(page.waitForNonExistence(timeout: 10 * patience), "The web app is still open")
        way.finish("/slow.csv")
        // It is there for whoever fetched it, and an alarm keeps it waiting.
        see(app.staticTexts["Freeboard-SK"]).tap()
        let sheet = app.otherElements["ActivityListView"]
        see(sheet)
        try await raise("mob", "emergency", "", on: 1)
        let isGone = sheet.waitForNonExistence(timeout: 10 * patience)
        if isGone { goBack() }
        try await raise("mob", "normal", "", on: 1)
        XCTAssertTrue(isGone, "The file covers the alarm")
        go(to: "Settings")
        openBoat()
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        go(to: "Home")
        see(app.staticTexts["Freeboard-SK"]).tap()
        see(page.links["Slow"])
        XCTAssertFalse(sheet.waitForExistence(timeout: 5), "It has a file from before the sign-in")
        page.links["Slow"].tap()
        see(app.activityIndicators["Downloading"])
        way.finish("/slow.csv")
        see(sheet)
    }

    /// A form that a web app's own page sends goes once, whatever happens to it, and Reload leads back to where it was.
    @MainActor func testFormsOfAWebAppAreSentOnce() async throws {
        let way = try await Way(to: servers[0])
        way.pages = [
            "/@signalk/freeboard-sk/": ("text/html", "<meta name=viewport content='width=device-width'><body style='margin: 80px'><a href='settings.html'>Settings</a>"),
            "/@signalk/freeboard-sk/settings.html": ("text/html", """
                <meta name="viewport" content="width=device-width">
                <body style="margin: 80px; font-size: 24px">
                <button onclick="location.hash = 'units'; show()">Units</button><p id="at"></p>
                <form method="post">
                <button formaction="/lost">Lose</button> <button formaction="/late">Wait</button> <button formaction="/sent">Send</button>
                <button formaction="settings.html">Save</button>
                </form>
                <script>function show() { at.textContent = 'At ' + location.hash }; show()</script>
                """),
            "POST /lost": ("", ""),
            "POST /late": ("never", ""),
            "POST /sent": ("text/html", "<meta name=viewport content='width=device-width'><p>It was sent"),
            "POST /@signalk/freeboard-sk/settings.html": ("text/html", "<meta name=viewport content='width=device-width'><p>It was saved")
        ]
        launch()
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        see(app.staticTexts["Freeboard-SK"]).tap()
        let page = app.webViews.firstMatch
        see(page.links["Settings"]).tap()
        see(page.buttons["Units"]).tap()
        see(page.staticTexts["At #units"])

        page.buttons["Lose"].tap()
        see(app.buttons["Try again"]).tap()
        see(page.staticTexts["At #units"])
        XCTAssertEqual(way.count("POST /lost"), 1)

        page.buttons["Wait"].tap()
        try await Task.sleep(for: .seconds(2))
        reload()
        try await Task.sleep(for: .seconds(3))
        see(page.staticTexts["At #units"])
        XCTAssertEqual(way.count("POST /late"), 1)

        page.buttons["Send"].tap()
        see(page.staticTexts["It was sent"])
        reload()
        see(page.staticTexts["At #units"])
        XCTAssertEqual(way.count("POST /sent"), 1)

        // An answer at the form's own address leads back to the form too, though not to the same part of it.
        page.buttons["Save"].tap()
        see(page.staticTexts["It was saved"])
        reload()
        see(page.buttons["Units"])
        XCTAssertEqual(way.count("POST /@signalk/freeboard-sk/settings.html"), 1)
    }

    @MainActor func testWebAppFillsTheScreen() async throws {
        let way = try await Way(to: servers[0])
        way.pages = [
            "/@signalk/freeboard-sk/": ("text/html", """
                <meta name="viewport" content="width=device-width">
                <body style="margin: 80px; font-size: 24px">
                <div id="chart" style="background: white">
                <button onclick="(chart.requestFullscreen?.() ?? Promise.reject()).catch(() => got.textContent = 'Not offered')">Fill</button><br><br>
                <button onclick="document.exitFullscreen()">Leave</button>
                <p id="got">Small</p>
                </div>
                <script>document.onfullscreenchange = () => got.textContent = document.fullscreenElement ? 'Filled' : 'Small'</script>
                """)
        ]
        launch()
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        see(app.staticTexts["Freeboard-SK"]).tap()
        let page = app.webViews.firstMatch

        see(page.buttons["Fill"]).tap()
        see(page.staticTexts["Filled"])
        picture("1 Filled", after: 2)
        page.buttons["Leave"].tap()
        see(page.staticTexts["Small"])
        see(app.navigationBars.buttons["More"])

        // An alarm shows in a line that a full screen would cover.
        page.buttons["Fill"].tap()
        see(page.staticTexts["Filled"])
        try await raise("mob", "emergency", "")
        let line = labeled("Aurora: Man overboard")
        let isSeen = line.waitForExistence(timeout: 10 * patience) && line.isHittable
        let isSmall = page.staticTexts["Small"].waitForExistence(timeout: 10 * patience)
        picture("2 An alarm", after: 1)
        // While it stands there, nothing covers it for longer than a moment.
        page.buttons["Fill"].tap()
        try await Task.sleep(for: .seconds(4))
        let isKept = page.staticTexts["Small"].exists && line.isHittable
        try await raise("mob", "normal", "")
        XCTAssertTrue(isSeen && isSmall && isKept, "The alarm is covered: \(isSeen) \(isSmall) \(isKept)")
        XCTAssertTrue(line.waitForNonExistence(timeout: 10 * patience))
        page.buttons["Fill"].tap()
        see(page.staticTexts["Filled"])

        // WebKit fills a window of its own, which the Night colors don't reach.
        try await report(["environment.mode": "night", "navigation.state": "sailing"])
        let isSmallAtNight = page.staticTexts["Small"].waitForExistence(timeout: 10 * patience)
        page.buttons["Fill"].tap()
        let isLeftOut = page.staticTexts["Not offered"].waitForExistence(timeout: 10 * patience)
        try await report(["environment.mode": "day", "navigation.state": "moored"])
        XCTAssertTrue(isSmallAtNight && isLeftOut, "It fills the screen at Night: \(isSmallAtNight) \(isLeftOut)")
        app.terminate()
        launch(["appearance": "night"], isFresh: false)
        go(to: "Home")
        see(app.staticTexts["Freeboard-SK"]).tap()
        see(page.buttons["Fill"]).tap()
        see(page.staticTexts["Not offered"])
    }

    /// The page of someone whose sign-in has ended goes, also from full screen, and one without it takes its place.
    @MainActor func testWebAppClosesFromFullScreen() async throws {
        let way = try await Way(to: servers[0])
        way.pages = [
            "/@signalk/freeboard-sk/": ("text/html", """
                <meta name="viewport" content="width=device-width">
                <body style="margin: 80px; font-size: 24px">
                <button onclick="document.body.requestFullscreen()">Fill</button>
                <p id="got">Small</p>
                <script>document.onfullscreenchange = () => got.textContent = document.fullscreenElement ? 'Filled' : 'Left'</script>
                """)
        ]
        launch()
        connect(to: way.address)
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        see(app.staticTexts["Freeboard-SK"]).tap()
        see(app.webViews.buttons["Fill"]).tap()
        see(app.webViews.staticTexts["Filled"])

        way.isOpen = false
        way.pages["/skServer/loginStatus"] = (
            "application/json", #"{"status":"notLoggedIn","readOnlyAccess":true,"authenticationRequired":true}"#)
        way.isOpen = true
        see(app.webViews.staticTexts["Small"])
        picture("1 As nobody", after: 2)
        XCTAssertFalse(app.webViews.staticTexts["Left"].exists || app.webViews.staticTexts["Filled"].exists, "The old page is still there")
    }

    /// From the system's sheet to the folder it opens on.
    @MainActor private func saveToFiles(_ name: String) {
        let save = see(app.cells.matching(NSPredicate(format: "label == 'Save to Files'")).firstMatch)
        picture("1 Saving \(name)", after: 1)
        save.tap()
        let done = see(app.navigationBars.buttons["Save"])
        let cancel = see(app.buttons["DOCPicker.dismissButton"])
        // It ignores a touch while it is still arriving.
        for _ in 0..<5 where done.exists {
            done.tap()
            if done.waitForNonExistence(timeout: 5 * patience) { break }
        }
        // A spinner has taken the place of "Save". That can come back for a moment, and a touch fails as the screen goes.
        XCTAssertTrue(cancel.waitForNonExistence(timeout: 15 * patience), "Still saving")
    }

    @MainActor func testTwoBoats() {
        launch()
        connect(to: servers[0])
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        see(app.staticTexts["Freeboard-SK"])
        // Through Home's title, which is about the boat that is open.
        see(app.buttons["Switch boats"]).tap()
        see(app.buttons["Boats"]).tap()
        see(app.buttons["Add a boat"]).tap()
        // It can be closed from any step.
        openAddress()
        picture("1 Second address", after: 1)
        see(app.navigationBars["Enter an address"].buttons["Cancel"]).tap()
        XCTAssertTrue(app.textFields["Address"].waitForNonExistence(timeout: 5 * patience), "Still there")
        see(app.buttons["Add a boat"]).tap()
        connect(to: servers[1])
        see(app.buttons["Request access"])
        see(app.buttons["Close"])
        picture("1a Second boat", after: 1)
        signInOnTop()
        see(app.textFields["User name"])
        picture("1b Second sign-in", after: 1)
        signIn()
        see(app.navigationBars["Wren"])
        go(to: "Home")
        picture("2 Home with two boats", after: 1)
        see(app.buttons["Switch boats"]).tap()
        see(app.buttons["Boats"])
        picture("3 Switching")
        app.buttons["Aurora"].firstMatch.tap()
        see(app.navigationBars["Aurora"])
        app.terminate()

        // Opening the app again shows that it kept its boats. Doing so in every look is for the pictures.
        for look in isForPictures ? ["light", "dark", "night"] : ["night"] {
            launch(["appearance": look], isFresh: false)
            go(to: "Home")
            see(app.staticTexts["Freeboard-SK"])
            picture("\(look) Home", after: 2)
            app.staticTexts["Freeboard-SK"].tap()
            see(app.webViews.firstMatch)
            picture("\(look) Web app", after: 5)
            app.navigationBars.buttons.firstMatch.tap()
            go(to: "Data")
            see(app.staticTexts["Navigation"]).tap()
            see(app.staticTexts["Speed over ground"])
            picture("\(look) Level")
            go(to: "Settings")
            see(app.buttons["Boats"]).tap()
            see(labeled("Wren,"))
            picture("\(look) Boats", after: 1)
            app.terminate()
        }
    }

    @MainActor func testAlertOnALockedPhone() {
        launch(["appearance": "dark"])
        connect(to: servers[0])
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        see(app.staticTexts["Freeboard-SK"])
        go(to: "Settings")
        turnOnAlerts()
        app.buttons["Send a test"].tap()
        picture("1 Alerts")
        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
        let alert = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Test alarm'")).firstMatch
        XCTAssertTrue(appears(alert, within: 25))
        picture("2 Lock screen")
    }

    @MainActor func testAlarmsOnAnotherBoat() async throws {
        for path in ["mob", "navigation.anchor"] { try await raise(path, "normal", "") }
        launch()
        connect(to: servers[0])
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        see(app.staticTexts["Freeboard-SK"])
        go(to: "Settings")
        see(app.buttons["Boats"]).tap()
        see(app.buttons["More for Aurora"]).tap()
        picture("1 What a server's row can do", after: 1)
        see(app.buttons["Rename"]).tap()
        see(app.buttons["Cancel"]).tap()
        see(app.buttons["Add a boat"]).tap()
        connect(to: servers[1])
        see(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Connect to '")).firstMatch)
        signInOnTop()
        signIn()
        see(app.navigationBars["Wren"])
        go(to: "Home")

        try await raise("mob", "emergency", "")
        try await raise("navigation.anchor", "alarm", "Anchor dragging")
        see(labeled("Aurora: Man overboard, and 1 more"))
        picture("2 Two alarms", after: 1)
        app.buttons["Close"].tap()
        let anchor = see(app.buttons["Aurora: Anchor dragging"])
        picture("3 The next one", after: 1)
        app.buttons["Close"].tap()
        XCTAssertTrue(anchor.waitForNonExistence(timeout: 5 * patience), "Closing did nothing")
        // One that starts again is new.
        try await raise("navigation.anchor", "normal", "")
        try await raise("navigation.anchor", "alarm", "Anchor dragging")
        see(app.buttons["Aurora: Anchor dragging"]).tap()
        see(app.buttons["Acknowledge"])
        see(app.staticTexts["Anchor dragging"].firstMatch)
        // Closing changed nothing on the boat.
        goBack()
        see(app.staticTexts["Man overboard"].firstMatch)
        for path in ["mob", "navigation.anchor"] { try await raise(path, "normal", "") }
    }

    /// What a test raised, which ends with it even when a check fails first.
    @MainActor private var raised: Set<String> = []

    /// Has the boat raise something, or end it, as an add-on would.
    @MainActor private func raise(_ path: String, _ state: String, _ message: String, on boat: Int = 0) async throws {
        let server = Boat(address: servers[boat])
        if state != "normal", raised.insert("\(boat) \(path)").inserted {
            addTeardownBlock { try await server.raise(path, "normal", "") }
        }
        try await server.raise(path, state, message)
    }

    /// Has the boat report values, and what it knows about them.
    @MainActor private func report(_ values: [String: Any], meta: [String: Any] = [:], on boat: Int = 0) async throws {
        try await Boat(address: servers[boat]).report(values, meta: meta)
    }

    @MainActor func testAlarmFromTheBoat() async throws {
        try await raise("mob", "normal", "")
        try await raise("navigation.anchor", "normal", "")
        launch()
        connect(to: servers[0])
        see(app.buttons["Sign in with a password"]).tap()
        see(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH 'Your password goes to'")).firstMatch)
        signIn()
        see(app.staticTexts["Freeboard-SK"])
        go(to: "Settings")
        turnOnAlerts()

        go(to: "Home")
        see(app.staticTexts["Freeboard-SK"]).tap()
        see(app.webViews.firstMatch)
        try await raise("mob", "emergency", "")
        let line = see(labeled("Aurora: Man overboard"))
        try await Task.sleep(for: .seconds(8))
        picture("1 Alarm over a web app")
        line.tap()
        see(app.buttons["Acknowledge"])
        see(app.staticTexts["Man overboard"].firstMatch)
        picture("2 About no value")

        // Someone has seen it, so opening the app again doesn't announce it.
        app.terminate()
        launch(isFresh: false)
        let banner = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Man overboard'")).firstMatch
        var isAnnounced = banner.exists
        go(to: "Notifications")
        // An announcement comes when the app hears of the alarm, which is also when it is in the list.
        let row = app.collectionViews.buttons.matching(NSPredicate(format: "label CONTAINS 'Man overboard'")).firstMatch
        let isListed = wait(within: 15) {
            isAnnounced = isAnnounced || banner.exists
            return row.exists
        }
        XCTAssertTrue(isListed, "The app doesn’t list the alarm")
        XCTAssertFalse(isAnnounced || banner.waitForExistence(timeout: 5 * patience), "Announced again")
        go(to: "Home")
        see(app.staticTexts["Freeboard-SK"])

        XCUIDevice.shared.perform(NSSelectorFromString("pressLockButton"))
        try await Task.sleep(for: .seconds(8))
        try await raise("navigation.anchor", "alarm", "Anchor dragging")
        let alert = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Anchor dragging'")).firstMatch
        let isHeard = appears(alert, within: 15)
        picture("3 From the boat while locked")
        // It calms down, and what is up says so.
        try await raise("navigation.anchor", "warn", "Anchor dragging")
        let calmer = springboard.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Anchor dragging' AND label CONTAINS 'Warning'")).firstMatch
        let isLowered = appears(calmer, within: 10)
        picture("4 Calmer")
        try await raise("mob", "normal", "")
        try await raise("navigation.anchor", "normal", "")
        XCTAssertTrue(isHeard)
        XCTAssertTrue(isLowered, "Still up as an alarm")
    }

    /// Answers from an alarm's page, from the list, and to a device that asks for access.
    @MainActor func testAnswering() async throws {
        for path in ["mob", "navigation.anchor", "environment.depth.belowTransducer"] { try await raise(path, "normal", "") }
        launch()
        connect(to: servers[0])
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        see(app.staticTexts["Freeboard-SK"])
        go(to: "Settings")
        turnOnAlerts()
        go(to: "Home")
        try await raise("environment.depth.belowTransducer", "alarm", "Shallow water")
        let banner = springboard.otherElements.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS 'Shallow water'")).firstMatch
        XCTAssertTrue(appears(banner, within: 10))
        banner.tap()
        see(app.buttons["Acknowledge"])
        picture("1 Alarm", after: 3)
        app.buttons["Silence"].tap()
        see(app.staticTexts["Alarm · silenced"])
        XCTAssertTrue(app.buttons["Silence"].waitForNonExistence(timeout: 5 * patience), "Silences twice")
        picture("1 Silenced", after: 1)
        app.buttons["Acknowledge"].tap()
        see(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'acknowledged'")).firstMatch)
        XCTAssertTrue(app.buttons["Acknowledge"].waitForNonExistence(timeout: 5 * patience), "Asks again")
        picture("2 Acknowledged", after: 1)
        see(app.buttons["Depth below transducer"]).tap()
        see(app.navigationBars["Below transducer"])
        goBack()

        try await raise("navigation.anchor", "alarm", "Anchor dragging")
        goBack()
        let anchor = see(app.cells.containing(.staticText, identifier: "Anchor dragging").firstMatch)
        anchor.swipeLeft()
        picture("3 Swiped", after: 1)
        see(app.buttons["Silence"])
        see(app.buttons["Acknowledge"]).tap()
        see(anchor.staticTexts.matching(NSPredicate(format: "label CONTAINS 'acknowledged'")).firstMatch)

        let tablet = "Galley tablet \(UUID().uuidString.prefix(4))"
        let id = UUID().uuidString.lowercased()
        var asking = URLRequest(url: URL(string: servers[0] + "/signalk/v1/access/requests")!)
        asking.httpMethod = "POST"
        asking.setValue("application/json", forHTTPHeaderField: "Content-Type")
        asking.httpBody = try JSONSerialization.data(withJSONObject: ["clientId": id, "description": tablet, "permissions": "readwrite"])
        _ = try await URLSession.shared.data(for: asking)
        picture("4 Someone asks", after: 3)
        let asks = see(app.staticTexts["\(tablet) wants access"])
        // One list, where each row says what it is.
        for heading in ["Boat", "Access requests", "Signal K"] { XCTAssertFalse(app.staticTexts[heading].exists, "\(heading) is a heading") }
        asks.tap()
        see(app.buttons["Approve"])
        see(app.staticTexts["Can see the boat’s data and change it, such as steering"])
        picture("5 Request", after: 1)
        app.buttons["Approve"].tap()
        let boat = Boat(address: servers[0])
        addTeardownBlock { try await boat.admin("DELETE", "/skServer/security/devices/\(id)") }
        see(app.navigationBars["Notifications"])
        XCTAssertTrue(app.staticTexts["\(tablet) wants access"].waitForNonExistence(timeout: 5 * patience), "Still asks")

        see(app.staticTexts["Anchor dragging"].firstMatch).tap()
        see(app.staticTexts.matching(NSPredicate(format: "label CONTAINS 'acknowledged'")).firstMatch)
        try await raise("navigation.anchor", "normal", "")
        see(app.staticTexts["This has ended"])
        try await raise("environment.depth.belowTransducer", "normal", "")
    }

    /// One that someone acknowledged and that Signal K lets anyone clear: with a swipe, a long swipe, and all of them from the menu.
    @MainActor func testClearing() async throws {
        let boat = Boat(address: servers[0])
        let api = "/signalk/v2/api/notifications"
        var ids: [String] = []
        func raise(_ message: String, _ path: String, acknowledged: Bool = true) async throws {
            let raised = try await boat.admin("POST", api, ["state": "warn", "message": message, "path": path]) as? [String: Any]
            let id = try XCTUnwrap(raised?["id"] as? String)
            ids.append(id)
            if acknowledged { try await boat.admin("POST", "\(api)/\(id)/acknowledge") }
        }
        // Whatever the test left.
        defer {
            let raised = ids
            addTeardownBlock { for id in raised { _ = try? await boat.admin("DELETE", "\(api)/\(id)") } }
        }
        try await raise("Collision danger", "navigation.collision")
        try await raise("Freezer door is open", "environment.inside.freezer")
        try await raise("Hatch is open", "environment.inside.hatch")
        try await raise("Bilge pump is running", "electrical.bilge", acknowledged: false)
        launch()
        connect(to: servers[0])
        see(app.buttons["Sign in with a password"]).tap()
        signIn()
        // Doing so in every look is for the pictures.
        for look in isForPictures ? ["light", "dark", "night"] : [] {
            launch(["appearance": look], isFresh: false)
            go(to: "Notifications")
            see(app.cells.containing(.staticText, identifier: "Collision danger").firstMatch).swipeLeft()
            see(app.buttons["Clear"])
            picture("\(look) Swiped", after: 1)
            app.navigationBars.buttons["More"].tap()
            see(app.buttons["Clear all"])
            picture("\(look) Menu", after: 1)
            app.terminate()
        }
        if isForPictures { launch(isFresh: false) }
        go(to: "Notifications")
        func row(_ words: String) -> XCUIElement { app.cells.containing(.staticText, identifier: words).firstMatch }

        // One that waits for someone has its answers behind a swipe, and none of them is Clear.
        see(row("Bilge pump is running")).swipeLeft()
        see(app.buttons["Acknowledge"])
        XCTAssertFalse(app.buttons["Clear"].exists)
        row("Bilge pump is running").swipeRight()

        let collision = see(row("Collision danger"))
        collision.swipeLeft()
        see(app.buttons["Clear"]).tap()
        XCTAssertTrue(collision.waitForNonExistence(timeout: 10 * patience), "A touch on Clear left it")

        // A long swipe needs no touch.
        let freezer = see(row("Freezer door is open"))
        freezer.coordinate(withNormalizedOffset: CGVector(dx: 0.95, dy: 0.5))
            .press(forDuration: 0.1, thenDragTo: freezer.coordinate(withNormalizedOffset: CGVector(dx: 0.02, dy: 0.5)))
        XCTAssertTrue(freezer.waitForNonExistence(timeout: 10 * patience), "A long swipe left it")

        see(app.navigationBars.buttons["More"]).tap()
        see(app.buttons["Clear all"]).tap()
        XCTAssertTrue(row("Hatch is open").waitForNonExistence(timeout: 10 * patience), "Clear all left it")
        // Only there while something can be cleared, and what waits for someone stays.
        XCTAssertTrue(app.navigationBars.buttons["More"].waitForNonExistence(timeout: 5 * patience), "The menu has nothing in it")
        see(row("Bilge pump is running")).tap()
        see(app.buttons["Acknowledge"]).tap()
        // Clear takes the place of Acknowledge, and takes no touch at first.
        see(app.buttons["Clear"])
        try await Task.sleep(for: .seconds(1.5))
        app.buttons["Clear"].tap()
        see(app.staticTexts["This has ended"])
    }

    /// Someone who isn't signed in has nothing to answer.
    @MainActor func testAlarmWithoutSigningIn() async throws {
        try await letAnyoneRead(true)
        try await raise("mob", "emergency", "", on: 1)
        launch()
        connect(to: servers[1])
        see(app.buttons["Continue without signing in"]).tap()
        see(app.staticTexts["Freeboard-SK"])
        go(to: "Notifications")
        let row = see(app.cells.containing(.staticText, identifier: "Man overboard").firstMatch)
        row.swipeLeft()
        XCTAssertFalse(app.buttons["Acknowledge"].waitForExistence(timeout: 2))
        row.tap()
        see(app.navigationBars["Man overboard"])
        XCTAssertFalse(app.buttons["Acknowledge"].exists)
        XCTAssertFalse(app.staticTexts["Nothing is reporting this"].exists)
        try await raise("mob", "normal", "", on: 1)
    }
}

/// A way to a server that can be closed, as when a boat goes out of range: connections open, and nothing comes back.
private final class Way: @unchecked Sendable {
    private let listener: NWListener
    private let server: NWEndpoint
    private let queue = DispatchQueue(label: "way")
    private var connections: [NWConnection] = []
    private var lets = true
    /// What it answers by itself, by address or method and address: the type, with any more headers, and the text. Without a
    /// type it hangs up, and with "never" it says nothing.
    var pages: [String: (String, String)] = [:]
    /// The addresses whose answers stop just before their end, until `finish` sends it.
    var held: Set<String> = []
    private var ends: [String: [() -> Void]] = [:]
    /// What it answered by itself, as method and address.
    private var answered: [String] = []
    /// The same, of those that came with a sign-in.
    private var knew: [String] = []
    func signedIn(_ request: String) -> Int { queue.sync { knew.filter { $0 == request }.count } }
    func count(_ request: String) -> Int { queue.sync { answered.filter { $0 == request }.count } }
    var address: String { "http://localhost:\(listener.port!.rawValue)" }

    var isOpen: Bool {
        get { queue.sync { lets } }
        set {
            queue.sync {
                lets = newValue
                connections.forEach { $0.cancel() }
                connections = []
            }
        }
    }

    init(to server: String) async throws {
        let url = URL(string: server)!
        self.server = .hostPort(host: .init(url.host()!), port: .init(rawValue: UInt16(url.port!))!)
        let listener = try NWListener(using: .tcp)
        self.listener = listener
        // One can come just after the test has ended.
        listener.newConnectionHandler = { [weak self] in if let self { accept($0) } else { $0.cancel() } }
        let states = AsyncStream<NWListener.State> { states in listener.stateUpdateHandler = { states.yield($0) } }
        listener.start(queue: queue)
        for await state in states {
            switch state {
            case .ready: return
            case .failed(let error), .waiting(let error): throw error
            default: continue
            }
        }
    }

    deinit { listener.cancel() }

    func finish(_ address: String) { queue.sync { ends.removeValue(forKey: address)?.forEach { $0() } } }

    /// Lets through what has been waiting too.
    func answerLate() {
        queue.sync {
            lets = true
            let waiting = connections
            waiting.forEach(lead)
        }
    }

    private func accept(_ connection: NWConnection) {
        connections.append(connection)
        connection.start(queue: queue)
        if lets { lead(connection) }
    }

    private func lead(_ connection: NWConnection) {
        guard !pages.isEmpty else { return join(connection) }
        ask(connection, after: Data())
    }

    private func ask(_ connection: NWConnection, after first: Data) {
        connection.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] more, _, _, _ in
            guard let self, let more else { return connection.cancel() }
            let data = first + more
            // The first line can come in pieces.
            if data.count < 8192, data.firstIndex(of: 10) == nil { return ask(connection, after: data) }
            let words = String(decoding: data, as: UTF8.self).split(separator: " ", maxSplits: 2)
            guard words.count > 1, let (type, text) = pages["\(words[0]) \(words[1])"] ?? pages[String(words[1])] else {
                // Changes to the server's packages never go through to it: they would run npm on this computer.
                if words.count > 1, ["/skServer/appstore/install-with-deps", "/skServer/appstore/install/", "/skServer/appstore/remove"].contains(where: { words[1].hasPrefix($0) }) {
                    return connection.cancel()
                }
                // With one request on each connection, none gets past.
                let head = String(decoding: data, as: UTF8.self).replacingOccurrences(of: "Connection: keep-alive", with: "Connection: close")
                return join(connection, after: Data(head.utf8))
            }
            answered.append("\(words[0]) \(words[1])")
            if words[2].contains("JAUTHENTICATION=") { knew.append("\(words[0]) \(words[1])") }
            if type.isEmpty { return connection.cancel() }
            if type == "never" { return }
            let answer = "HTTP/1.1 200 OK\r\nContent-Type: \(type)\r\nContent-Length: \(text.utf8.count)\r\nConnection: close\r\n\r\n\(text)"
            let end = Data(answer.utf8.suffix(1))
            connection.send(content: Data(answer.utf8.dropLast()), completion: .idempotent)
            let finish = { connection.send(content: end, contentContext: .finalMessage, isComplete: true, completion: .idempotent) }
            if held.contains(String(words[1])) { ends[String(words[1]), default: []].append(finish) } else { finish() }
        }
    }

    private func join(_ connection: NWConnection, after first: Data? = nil) {
        let onward = NWConnection(to: server, using: .tcp)
        connections.append(onward)
        onward.start(queue: queue)
        if let first { onward.send(content: first, completion: .idempotent) }
        pass(from: connection, to: onward)
        pass(from: onward, to: connection)
    }

    private func pass(from: NWConnection, to: NWConnection) {
        from.receive(minimumIncompleteLength: 1, maximumLength: 65536) { [weak self] data, _, isDone, error in
            if let data { to.send(content: data, completion: .idempotent) }
            if isDone || error != nil {
                to.send(content: nil, contentContext: .finalMessage, isComplete: true, completion: .idempotent)
            } else {
                self?.pass(from: from, to: to)
            }
        }
    }
}
