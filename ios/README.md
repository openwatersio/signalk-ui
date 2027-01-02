# Signal K for iOS

The iPhone and iPad app, in SwiftUI. The [plan](../docs/native/PLAN.md) says what gets built and when, and the [design system](../docs/native/design-system.md) says how the web UI's design becomes native.

- `SignalK/` is the app. Files added to it join the build on their own.
- `Core/` is a Swift package with no interface. `SignalKCore` holds the rules the web UI and both apps share. `SignalKServer` finds, trusts, signs in to and listens to servers, and needs Apple's networking, so on Linux only what it saves is built and tested.
- `SignalKUITests/` drives the app against real servers.
- `contract/` and `upstream.lock.json` are the shared tokens and cases from the web commit this app matches. `node scripts/native.mjs pin ios <commit>` changes them; don't edit them by hand. The core tests also read `test/contract/saved` at the root, which has no copy here. After moving the pin, merge with a merge commit: a squash or rebase replaces the commit it names.
- `Core/Sources/SignalKCore/StarterSetSource.swift` holds a copy of `contract/starter-set.md`, which has our names, short lines and categories for plugins. A core test fails when the two differ: copy the file's text into it again.
- `parity.md` says how each page compares with the web UI.

You need Xcode 27 or later. Open `SignalK.xcodeproj` and run it, or from this folder:

```bash
xcodebuild -project SignalK.xcodeproj -scheme SignalK -destination 'generic/platform=iOS Simulator' build
```

The core's tests need only Swift, and also run on Linux:

```bash
swift test --package-path Core
```

The rest needs two real servers, on boats named Aurora and Wren. Start both from the root of the repository, the second once the first is up:

```bash
PORT=3710 SIGNALK_DEV_NAME=Aurora SIGNALK_DEV_DIR=/tmp/aurora npm run server
```

```bash
PORT=3720 SIGNALK_DEV_NAME=Wren SIGNALK_DEV_DIR=/tmp/wren npm run server
```

Then name both to the tests, which skip what they can't reach:

```bash
SIGNALK_TEST_SERVERS=http://localhost:3710,http://localhost:3720 swift test --package-path Core
```

```bash
TEST_RUNNER_SIGNALK_TEST_SERVERS=http://localhost:3710,http://localhost:3720 xcodebuild test -project SignalK.xcodeproj -scheme SignalK -destination 'platform=iOS Simulator,name=iPhone 18 Pro'
```

To run one test, add `--filter SessionTests/signsInAndReadsTheBoat` to the `swift test` above, with its servers, or `-only-testing:SignalKUITests/AppTests/testTwoBoats` to `xcodebuild test`.

CI uploads the pictures the app tests take as `ios-pictures`, with a folder for each test, and keeps them for a week. The ID of a run is the number in its address. A run that skipped the tests, because the same files had passed, links to the run that has them.

```bash
gh run download <run ID> --name ios-pictures --dir "$(mktemp -d /tmp/pictures.XXXX)"
```

CI doesn't wait for a screen to settle before its picture, so some show a page still loading or something still moving, and it takes the main screens in night colors only. For a picture to put in a pull request, have the test wait for what the screen shows with `see(…)`, and then call `picture("1 Its name")`.

When an app test fails, look at what happened before changing anything. Add `-resultBundlePath /tmp/SignalK.xcresult` to the command. A failed CI run has the same file as `ios-test-results`. These save its screenshots, recordings and system log:

```bash
xcrun xcresulttool export attachments --path /tmp/SignalK.xcresult --output-path /tmp/attachments
```

```bash
xcrun xcresulttool export diagnostics --path /tmp/SignalK.xcresult --output-path /tmp/diagnostics
```

One test needs the first server behind a self-signed certificate too, and is skipped without it. Start that, and put `SIGNALK_TEST_SECURE_SERVER=https://localhost:3713` in front of the `swift test` above:

```bash
node ../scripts/secure-proxy.mjs 3713 3710
```

The servers show the web UI as it was last built, which some app tests open. Run `npm ci` and `npm run build` in the folder above first. On a slow Mac, put `TEST_RUNNER_SIGNALK_TEST_PATIENCE=4` in front of the `xcodebuild` command to make the app tests wait four times longer.

The app tests keep a picture of each screen in their results. To look at them, put `TEST_RUNNER_SIGNALK_TEST_PICTURES=1` in front too: the tests then give each screen time to settle, and go through the main screens in light, dark and night colors.
