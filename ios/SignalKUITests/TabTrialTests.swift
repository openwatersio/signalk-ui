import XCTest

/// A trial of putting the tabs of an iPhone's own bar in order. Not for main.
final class TabTrialTests: XCTestCase {
    @MainActor private func open(_ way: String) -> XCUIApplication {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["-tabTrial", way]
        app.launch()
        XCTAssertTrue(app.staticTexts["order"].waitForExistence(timeout: 60))
        Thread.sleep(forTimeInterval: 3)
        return app
    }

    @MainActor private func say(_ app: XCUIApplication, _ when: String) {
        for id in ["order", "bar", "showing", "log"] { print("TRIAL \(name) \(when) | \(app.staticTexts[id].exists ? app.staticTexts[id].label : "no \(id)")") }
        let tabs = app.tabBars.buttons.allElementsBoundByIndex.map { "\($0.label) \(Int($0.frame.minX))" }
        print("TRIAL \(name) \(when) | on the screen: \(tabs)")
        let picture = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        picture.name = when
        picture.lifetime = .keepAlways
        add(picture)
    }

    @MainActor private func drag(_ app: XCUIApplication, _ from: String, _ to: String) {
        let middle = CGVector(dx: 0.5, dy: 0.5)
        app.tabBars.buttons[from].firstMatch.coordinate(withNormalizedOffset: middle).press(
            forDuration: 1.2, thenDragTo: app.tabBars.buttons[to].firstMatch.coordinate(withNormalizedOffset: middle), withVelocity: 60, thenHoldForDuration: 1.5)
        Thread.sleep(forTimeInterval: 2)
    }

    @MainActor private func order(_ app: XCUIApplication) -> String { app.staticTexts["order"].label }

    @MainActor func testSwiftUIDrag() {
        let app = open("swiftui")
        say(app, "before")
        drag(app, "Electrical", "Home")
        say(app, "after")
        XCTAssertTrue(order(app).hasPrefix("Order: Electrical Home Sailing"), order(app))
    }

    @MainActor func testOurDrag() {
        let app = open("ours")
        say(app, "before")
        drag(app, "Electrical", "Home")
        say(app, "after")
        XCTAssertTrue(order(app).hasPrefix("Order: Electrical Home Sailing"), order(app))
        // Back the other way, and then an ordinary touch.
        drag(app, "Electrical", "Sailing")
        say(app, "after a second")
        XCTAssertTrue(order(app).hasPrefix("Order: Home Sailing Electrical"), order(app))
        app.tabBars.buttons["Sailing"].firstMatch.tap()
        XCTAssertTrue(app.navigationBars["Sailing"].waitForExistence(timeout: 10))
        say(app, "after a touch")
    }

    @MainActor func testSystemEdit() {
        let app = open("system")
        say(app, "before")
        app.tabBars.buttons["More"].firstMatch.tap()
        Thread.sleep(forTimeInterval: 2)
        say(app, "More")
        let edit = app.buttons["Edit"].firstMatch
        XCTAssertTrue(edit.waitForExistence(timeout: 10), "More has no Edit")
        guard edit.exists else { return print("TRIAL tree \(app.debugDescription)") }
        edit.tap()
        Thread.sleep(forTimeInterval: 2)
        say(app, "editing")
        print("TRIAL tree \(app.debugDescription)")
        // Tanks, from the sheet, over Sailing in the bar.
        let middle = CGVector(dx: 0.5, dy: 0.5)
        let tanks = app.descendants(matching: .any).matching(NSPredicate(format: "label == 'Tanks'")).allElementsBoundByIndex.last!
        let sailing = app.tabBars.buttons["Sailing"].firstMatch
        let end = sailing.exists ? sailing.coordinate(withNormalizedOffset: middle) : app.coordinate(withNormalizedOffset: CGVector(dx: 0.3, dy: 0.95))
        tanks.coordinate(withNormalizedOffset: middle).press(forDuration: 0.5, thenDragTo: end, withVelocity: 100, thenHoldForDuration: 1)
        Thread.sleep(forTimeInterval: 2)
        say(app, "dragged")
        if app.buttons["Done"].firstMatch.exists { app.buttons["Done"].firstMatch.tap() }
        Thread.sleep(forTimeInterval: 2)
        app.tabBars.buttons["Home"].firstMatch.tap()
        Thread.sleep(forTimeInterval: 2)
        say(app, "done")
        XCTAssertTrue(app.tabBars.buttons["Tanks"].exists, "Tanks is not in the bar")
        if app.buttons["Redraw"].exists { app.buttons["Redraw"].tap() }
        Thread.sleep(forTimeInterval: 2)
        say(app, "redrawn")
    }
}
